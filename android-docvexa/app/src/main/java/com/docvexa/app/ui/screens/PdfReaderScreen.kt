package com.docvexa.app.ui.screens

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.WindowManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.docvexa.app.data.local.ReadingSessionEntity
import com.docvexa.app.data.pdf.PdfStroke
import com.docvexa.app.ui.viewmodel.DocvexaViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale
import kotlin.math.absoluteValue

private enum class DrawTool { NONE, PEN, HIGHLIGHTER, ERASER }

private val penPalette = listOf(
    Color(0xFF10B981),
    Color(0xFFC9A96E),
    Color(0xFFEF4444),
    Color(0xFF3B82F6),
    Color(0xFF111827)
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PdfReaderScreen(
    docId: Long,
    viewModel: DocvexaViewModel,
    onBack: () -> Unit,
    onOpenDoc: (Long) -> Unit = {}
) {
    val context = LocalContext.current
    val settings by viewModel.settings.collectAsState()
    val docs by viewModel.documents.collectAsState()
    val doc = docs.firstOrNull { it.id == docId }

    var pageIndex by remember(doc?.id) { mutableIntStateOf(doc?.currentPage ?: 0) }
    var bitmap by remember { mutableStateOf<Bitmap?>(null) }
    var textContent by remember { mutableStateOf<String?>(null) }
    var imageBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var scale by remember(doc?.id) { mutableFloatStateOf(1f) }
    var panOffset by remember(doc?.id) { mutableStateOf(Offset.Zero) }
    var viewportSize by remember { mutableStateOf(IntSize.Zero) }
    var showOverflowMenu by remember { mutableStateOf(false) }
    var paperMode by remember(settings.readerPaperMode) {
        mutableStateOf(settings.readerPaperMode)
    } // light, sepia, dark
    var drawTool by remember { mutableStateOf(DrawTool.NONE) }
    var selectedColor by remember { mutableStateOf(penPalette.first()) }
    var textSizeSp by remember { mutableFloatStateOf(15f) }
    var showJumpDialog by remember { mutableStateOf(false) }
    var jumpInput by remember { mutableStateOf("") }
    var chromeVisible by remember { mutableStateOf(true) }
    var horizontalMode by remember { mutableStateOf(false) } // false = Vertical scroll, true = Horizontal swipe
    var keepScreenOn by remember { mutableStateOf(false) }
    var orientationMode by remember { mutableStateOf(0) } // 0=Auto, 1=Portrait, 2=Landscape
    var speaking by remember { mutableStateOf(false) }

    fun clampOffset(raw: Offset, targetScale: Float, size: IntSize): Offset {
        if (targetScale <= 1.02f || size.width <= 0 || size.height <= 0) return Offset.Zero
        val maxX = ((targetScale - 1f) * size.width) / 2f
        val maxY = ((targetScale - 1f) * size.height) / 2f
        return Offset(raw.x.coerceIn(-maxX, maxX), raw.y.coerceIn(-maxY, maxY))
    }

    val activity = context as? Activity
    var tts by remember(context) { mutableStateOf<TextToSpeech?>(null) }
    var renderError by remember(doc?.id) { mutableStateOf<String?>(null) }

    fun ensureTts(onReady: (TextToSpeech) -> Unit) {
        val existing = tts
        if (existing != null) {
            onReady(existing)
            return
        }
        runCatching {
            var created: TextToSpeech? = null
            created = TextToSpeech(context) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    runCatching { created?.language = Locale.getDefault() }
                    created?.let { ready ->
                        ContextCompat.getMainExecutor(context).execute {
                            tts = ready
                            onReady(ready)
                        }
                    }
                }
            }
        }
    }

    DisposableEffect(keepScreenOn, activity) {
        runCatching {
            if (keepScreenOn) activity?.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        onDispose {
            runCatching {
                activity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    DisposableEffect(orientationMode, activity) {
        runCatching {
            activity?.requestedOrientation = when (orientationMode) {
                1 -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                2 -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
        onDispose {
            runCatching {
                activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
    }

    DisposableEffect(tts) {
        val mainExecutor = ContextCompat.getMainExecutor(context)
        runCatching {
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) { mainExecutor.execute { speaking = false } }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) { mainExecutor.execute { speaking = false } }
                override fun onError(utteranceId: String?, errorCode: Int) { mainExecutor.execute { speaking = false } }
            })
        }
        onDispose {
            runCatching {
                tts?.stop()
                tts?.shutdown()
            }
        }
    }

    // Cached rendered bitmaps per page for smooth Vertical/Horizontal scrolling
    val pageBitmaps = remember(doc?.id) { mutableStateMapOf<Int, Bitmap>() }
    DisposableEffect(doc?.id) {
        onDispose {
            pageBitmaps.clear()
            viewModel.releasePdfCache()
        }
    }
    val totalPages = (doc?.pageCount ?: 1).coerceAtLeast(1)
    val pagerState = rememberPagerState(initialPage = pageIndex.coerceIn(0, totalPages - 1), pageCount = { totalPages })
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = pageIndex.coerceIn(0, totalPages - 1))
    val scope = rememberCoroutineScope()

    // Separate non-destructive annotation strokes per page (in-memory + exportable via flatten)
    val strokesMap = remember(doc?.id) { mutableStateMapOf<Int, MutableList<PdfStroke>>() }
    var activePoints by remember(doc?.id) { mutableStateOf<List<Pair<Float, Float>>>(emptyList()) }

    val sessionStart = remember(doc?.id) { System.currentTimeMillis() }

    LaunchedEffect(pagerState, horizontalMode, doc?.id) {
        if (horizontalMode && doc?.category == "pdf") {
            snapshotFlow { pagerState.currentPage }
                .distinctUntilChanged()
                .collect { p -> pageIndex = p }
        }
    }

    LaunchedEffect(listState, horizontalMode, doc?.id) {
        if (!horizontalMode && doc?.category == "pdf") {
            snapshotFlow { listState.firstVisibleItemIndex }
                .distinctUntilChanged()
                .collect { p -> pageIndex = p }
        }
    }

    LaunchedEffect(doc?.uri, pageIndex) {
        if (doc == null) return@LaunchedEffect
        val uri = runCatching { Uri.parse(doc.uri) }.getOrNull()
        if (uri == null) {
            renderError = "Invalid file reference."
            return@LaunchedEffect
        }
        if (speaking) {
            runCatching { tts?.stop() }
            speaking = false
        }
        if (horizontalMode && scale != 1f) {
            scale = 1f
            panOffset = Offset.Zero
        }
        if (activePoints.isNotEmpty()) activePoints = emptyList()
        when (doc.category) {
            "pdf" -> {
                // Tight 2-page buffer around the active page to avoid OutOfMemoryError on 3-4GB devices
                val staleKeys = pageBitmaps.keys.filter { (it - pageIndex).absoluteValue > 2 }
                staleKeys.forEach { pageBitmaps.remove(it) }
                viewModel.saveProgress(doc.id, pageIndex, doc.pageCount)
            }
            "text", "excel" -> {
                if (doc.extension in setOf("txt", "md", "csv")) {
                    textContent = withContext(Dispatchers.IO) {
                        runCatching {
                            context.contentResolver.openInputStream(uri)?.use { stream ->
                                val maxBytes = 512 * 1024
                                val buf = ByteArray(maxBytes)
                                var total = 0
                                while (total < maxBytes) {
                                    val r = stream.read(buf, total, maxBytes - total)
                                    if (r <= 0) break
                                    total += r
                                }
                                val text = String(buf, 0, total, Charsets.UTF_8)
                                if (total == maxBytes) "$text\n\n[Preview capped at 512 KB to keep memory safe]" else text
                            }
                        }.getOrNull() ?: "Unable to read text file."
                    }
                }
            }
            "image" -> {
                imageBitmap = withContext(Dispatchers.IO) {
                    runCatching { viewModel.pdfEngine.decodeSampledBitmap(uri, maxDimPx = 1600) }.getOrNull()
                }
                if (imageBitmap == null) renderError = "Unable to open this image. It may have been moved or removed."
            }
        }
    }

    DisposableEffect(doc?.id) {
        onDispose {
            val dur = (System.currentTimeMillis() - sessionStart) / 1000L
            if (doc != null && dur >= 5L) {
                viewModel.recordSession(
                    ReadingSessionEntity(
                        documentId = doc.id,
                        documentTitle = doc.title,
                        category = doc.category,
                        startedAt = sessionStart,
                        endedAt = System.currentTimeMillis(),
                        durationSec = dur,
                        pagesRead = 1
                    )
                )
            }
        }
    }

    fun shareFile(file: File) {
        runCatching {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Export Annotated PDF"))
        }
    }

    val bg = when (paperMode) {
        "dark" -> Color(0xFF0B0E0D)
        "sepia" -> Color(0xFFF4ECD8)
        else -> Color(0xFFE9E8E3)
    }
    val fg = when (paperMode) {
        "dark" -> Color(0xFFECEFE9)
        "sepia" -> Color(0xFF3A2E20)
        else -> Color(0xFF141917)
    }
    val colorFilter = remember(paperMode) {
        when (paperMode) {
            "dark" -> ColorFilter.colorMatrix(
                ColorMatrix(
                    floatArrayOf(
                        -0.9f, 0f, 0f, 0f, 235f,
                        0f, -0.9f, 0f, 0f, 235f,
                        0f, 0f, -0.9f, 0f, 235f,
                        0f, 0f, 0f, 1f, 0f
                    )
                )
            )
            "sepia" -> ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0.75f) })
            else -> null
        }
    }

    Scaffold(
        topBar = {
            AnimatedVisibility(
                visible = chromeVisible,
                enter = slideInVertically { -it } + fadeIn(),
                exit = slideOutVertically { -it } + fadeOut()
            ) {
                TopAppBar(
                    title = {
                        Text(
                            text = doc?.title ?: "Reader",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                        }
                    },
                    actions = {
                        if (doc?.category == "pdf") {
                            IconButton(onClick = {
                                horizontalMode = !horizontalMode
                                scale = 1f
                                panOffset = Offset.Zero
                                scope.launch {
                                    val target = pageIndex.coerceIn(0, (totalPages - 1).coerceAtLeast(0))
                                    runCatching {
                                        if (horizontalMode) pagerState.scrollToPage(target)
                                        else listState.scrollToItem(target)
                                    }
                                }
                            }) {
                                Icon(
                                    imageVector = if (horizontalMode) Icons.Rounded.SwapHoriz else Icons.Rounded.SwapVert,
                                    contentDescription = if (horizontalMode) "Horizontal swipe" else "Vertical scroll",
                                    tint = MaterialTheme.colorScheme.primary
                                )
                            }
                            IconButton(onClick = {
                                drawTool = if (drawTool == DrawTool.NONE) DrawTool.PEN else DrawTool.NONE
                            }) {
                                Icon(
                                    Icons.Rounded.Edit,
                                    contentDescription = "Annotate",
                                    tint = if (drawTool != DrawTool.NONE) MaterialTheme.colorScheme.primary else LocalContentColor.current
                                )
                            }
                        }
                        Box {
                            IconButton(onClick = { showOverflowMenu = true }) {
                                Icon(Icons.Rounded.MoreVert, contentDescription = "More reading options")
                            }
                            DropdownMenu(
                                expanded = showOverflowMenu,
                                onDismissRequest = { showOverflowMenu = false }
                            ) {
                                if (doc?.category == "pdf") {
                                    DropdownMenuItem(
                                        text = { Text(if (speaking) "Stop Read Aloud" else "Read Page Aloud") },
                                        leadingIcon = {
                                            Icon(
                                                imageVector = if (speaking) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                                                contentDescription = null
                                            )
                                        },
                                        onClick = {
                                            showOverflowMenu = false
                                            if (speaking) {
                                                runCatching { tts?.stop() }
                                                speaking = false
                                            } else {
                                                scope.launch {
                                                    val pageNum = pageIndex + 1
                                                    val extracted = runCatching {
                                                        viewModel.pdfEngine.extractTextFromPdf(Uri.parse(doc.uri), pageNum, pageNum)
                                                    }.getOrDefault("")
                                                    if (extracted.isNotBlank()) {
                                                        ensureTts { engine ->
                                                            val ok = runCatching {
                                                                engine.speak(extracted.take(3500), TextToSpeech.QUEUE_FLUSH, null, "docvexa_pdf_tts")
                                                            }.isSuccess
                                                            speaking = ok
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    )
                                }
                                DropdownMenuItem(
                                    text = { Text("Paper: ${paperMode.replaceFirstChar { it.uppercase() }}") },
                                    leadingIcon = { Icon(Icons.Rounded.Brightness6, contentDescription = null) },
                                    onClick = {
                                        showOverflowMenu = false
                                        val nextMode = when (paperMode) {
                                            "light" -> "sepia"
                                            "sepia" -> "dark"
                                            else -> "light"
                                        }
                                        paperMode = nextMode
                                        viewModel.setReaderPaper(nextMode)
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text(if (keepScreenOn) "Keep Screen On: ON" else "Keep Screen On") },
                                    leadingIcon = { Icon(Icons.Rounded.LightMode, contentDescription = null) },
                                    onClick = {
                                        showOverflowMenu = false
                                        keepScreenOn = !keepScreenOn
                                    }
                                )
                                DropdownMenuItem(
                                    text = {
                                        val label = when (orientationMode) {
                                            1 -> "Rotation: Portrait"
                                            2 -> "Rotation: Landscape"
                                            else -> "Rotation: Auto"
                                        }
                                        Text(label)
                                    },
                                    leadingIcon = {
                                        Icon(
                                            imageVector = when (orientationMode) {
                                                1 -> Icons.Rounded.StayCurrentPortrait
                                                2 -> Icons.Rounded.StayCurrentLandscape
                                                else -> Icons.Rounded.ScreenRotation
                                            },
                                            contentDescription = null
                                        )
                                    },
                                    onClick = {
                                        showOverflowMenu = false
                                        orientationMode = (orientationMode + 1) % 3
                                    }
                                )
                                if (doc != null) {
                                    DropdownMenuItem(
                                        text = { Text("Add Bookmark") },
                                        leadingIcon = { Icon(Icons.Rounded.BookmarkAdd, contentDescription = null) },
                                        onClick = {
                                            showOverflowMenu = false
                                            viewModel.addBookmark(doc.id, pageIndex + 1, "Page ${pageIndex + 1}")
                                        }
                                    )
                                }
                                DropdownMenuItem(
                                    text = { Text("Clean Reading Mode") },
                                    leadingIcon = { Icon(Icons.Rounded.Fullscreen, contentDescription = null) },
                                    onClick = {
                                        showOverflowMenu = false
                                        chromeVisible = false
                                    }
                                )
                            }
                        }
                    }
                )
            }
        },
        bottomBar = {
            if (doc?.category == "pdf") {
                AnimatedVisibility(
                    visible = chromeVisible,
                    enter = slideInVertically { it } + fadeIn(),
                    exit = slideOutVertically { it } + fadeOut()
                ) {
                    Surface(color = MaterialTheme.colorScheme.surface) {
                        Column {
                            if (drawTool != DrawTool.NONE) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState())
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    FilterChip(selected = drawTool == DrawTool.PEN, onClick = { drawTool = DrawTool.PEN }, label = { Text("Pen") })
                                    FilterChip(selected = drawTool == DrawTool.HIGHLIGHTER, onClick = { drawTool = DrawTool.HIGHLIGHTER }, label = { Text("Highlight") })
                                    penPalette.take(4).forEach { c ->
                                        Surface(
                                            shape = CircleShape,
                                            color = c,
                                            modifier = Modifier
                                                .size(if (selectedColor == c) 24.dp else 18.dp)
                                                .clip(CircleShape),
                                            onClick = { selectedColor = c }
                                        ) {}
                                    }
                                    IconButton(onClick = {
                                        strokesMap[pageIndex]?.clear()
                                        strokesMap[pageIndex] = mutableListOf()
                                    }) { Icon(Icons.Rounded.DeleteSweep, contentDescription = "Clear page strokes") }
                                    TextButton(onClick = {
                                        viewModel.exportAnnotatedPdf(
                                            Uri.parse(doc.uri),
                                            strokesMap.mapValues { it.value.toList() },
                                            ::shareFile
                                        )
                                    }) { Text("Export") }
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                TextButton(
                                    enabled = pageIndex > 0,
                                    onClick = {
                                        val target = (pageIndex - 1).coerceAtLeast(0)
                                        pageIndex = target
                                        scale = 1f
                                        panOffset = Offset.Zero
                                        scope.launch {
                                            runCatching {
                                                if (horizontalMode) pagerState.animateScrollToPage(target)
                                                else listState.animateScrollToItem(target)
                                            }
                                        }
                                    }
                                ) { Text("Prev", maxLines = 1, softWrap = false) }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    TextButton(onClick = {
                                        jumpInput = (pageIndex + 1).toString()
                                        showJumpDialog = true
                                    }) { Text("${pageIndex + 1} / ${doc.pageCount}", maxLines = 1, softWrap = false) }
                                    if (scale > 1.05f) {
                                        FilledTonalButton(
                                            onClick = {
                                                scale = 1f
                                                panOffset = Offset.Zero
                                            },
                                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                                            modifier = Modifier.height(30.dp)
                                        ) {
                                            Text("${(scale * 100).toInt()}% ✕", fontSize = 11.sp, maxLines = 1, softWrap = false)
                                        }
                                    }
                                }
                                TextButton(
                                    enabled = pageIndex + 1 < doc.pageCount,
                                    onClick = {
                                        val target = (pageIndex + 1).coerceAtMost(totalPages - 1)
                                        pageIndex = target
                                        scale = 1f
                                        panOffset = Offset.Zero
                                        scope.launch {
                                            runCatching {
                                                if (horizontalMode) pagerState.animateScrollToPage(target)
                                                else listState.animateScrollToItem(target)
                                            }
                                        }
                                    }
                                ) { Text("Next", maxLines = 1, softWrap = false) }
                            }
                        }
                    }
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(bg)
                .padding(if (chromeVisible) padding else PaddingValues(0.dp))
                .clipToBounds()
                .onSizeChanged { viewportSize = it },
            contentAlignment = Alignment.Center
        ) {
            when {
                doc == null -> Text("Document not found.", color = fg)
                renderError != null -> Text(
                    renderError ?: "Unable to open this file.",
                    color = fg,
                    modifier = Modifier.padding(24.dp)
                )
                doc.category == "pdf" -> {
                    val isZoomed = scale > 1.05f
                    if (horizontalMode) {
                        HorizontalPager(
                            state = pagerState,
                            userScrollEnabled = drawTool == DrawTool.NONE && !isZoomed,
                            modifier = Modifier
                                .fillMaxSize()
                                .clipToBounds()
                        ) { pIdx ->
                            val pageOffset = (
                                (pagerState.currentPage - pIdx) + pagerState.currentPageOffsetFraction
                                ).coerceIn(-1f, 1f)
                            val absOffset = pageOffset.absoluteValue
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clipToBounds()
                                    .graphicsLayer {
                                        if (!isZoomed) {
                                            // Real-time 3D book page curl anchored on the spine edge
                                            cameraDistance = 16f * density
                                            val pivotX = if (pageOffset >= 0f) 0f else 1f
                                            transformOrigin = TransformOrigin(pivotX, 0.5f)
                                            rotationY = (-36f * pageOffset).coerceIn(-36f, 36f)
                                            val depthScale = 1f - (0.045f * absOffset)
                                            scaleX = depthScale
                                            scaleY = depthScale
                                            alpha = 1f - (0.18f * absOffset)
                                            translationX = size.width * 0.06f * -pageOffset
                                        } else {
                                            rotationY = 0f
                                            scaleX = 1f
                                            scaleY = 1f
                                            alpha = 1f
                                            translationX = 0f
                                        }
                                    }
                            ) {
                                PdfPageItem(
                                    docUri = doc.uri,
                                    pIdx = pIdx,
                                    currentPageIndex = pageIndex,
                                    fillHeight = true,
                                    fallbackBitmap = if (pIdx == pageIndex) bitmap else null,
                                    pageBitmaps = pageBitmaps,
                                    viewModel = viewModel,
                                    scale = if (pIdx == pageIndex) scale else 1f,
                                    activeZoom = if (pIdx == pageIndex) scale else 1f,
                                    panOffset = if (pIdx == pageIndex) panOffset else Offset.Zero,
                                    handleZoomAndPan = true,
                                    onScaleChange = { newScale ->
                                        scale = newScale
                                        panOffset = clampOffset(panOffset, newScale, viewportSize)
                                    },
                                    onPanChange = { delta ->
                                        panOffset = clampOffset(panOffset + delta, scale, viewportSize)
                                    },
                                    onResetZoom = {
                                        scale = 1f
                                        panOffset = Offset.Zero
                                    },
                                    onToggleChrome = { chromeVisible = !chromeVisible },
                                    colorFilter = colorFilter,
                                    drawTool = drawTool,
                                    selectedColor = selectedColor,
                                    strokesMap = strokesMap,
                                    activePoints = activePoints,
                                    onActivePointsChange = { activePoints = it }
                                )
                                // Dynamic fold shadow while turning the page
                                if (!isZoomed && absOffset > 0.01f) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(
                                                Brush.horizontalGradient(
                                                    colors = if (pageOffset >= 0f) {
                                                        listOf(
                                                            Color.Black.copy(alpha = 0.28f * absOffset),
                                                            Color.Black.copy(alpha = 0.06f * absOffset),
                                                            Color.Transparent
                                                        )
                                                    } else {
                                                        listOf(
                                                            Color.Transparent,
                                                            Color.Black.copy(alpha = 0.06f * absOffset),
                                                            Color.Black.copy(alpha = 0.28f * absOffset)
                                                        )
                                                    }
                                                )
                                            )
                                    )
                                }
                            }
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .clipToBounds()
                                .pointerInput(drawTool, scale, viewportSize) {
                                    if (drawTool == DrawTool.NONE) {
                                        awaitEachGesture {
                                            var currentScale = scale
                                            var currentOffset = panOffset
                                            do {
                                                val event = awaitPointerEvent()
                                                val pressedCount = event.changes.count { it.pressed }
                                                if (pressedCount >= 2) {
                                                    val zoomChange = event.calculateZoom()
                                                    val panChange = event.calculatePan()
                                                    if (zoomChange != 1f || panChange != Offset.Zero) {
                                                        currentScale = (currentScale * zoomChange).coerceIn(1f, 3.5f)
                                                        currentOffset = clampOffset(currentOffset + panChange, currentScale, viewportSize)
                                                        scale = currentScale
                                                        panOffset = currentOffset
                                                        event.changes.forEach { it.consume() }
                                                    }
                                                } else if (pressedCount == 1 && currentScale > 1.05f) {
                                                    val panChange = event.calculatePan()
                                                    if (panChange.x.absoluteValue > 0.5f) {
                                                        // Only pan horizontally on the outer wrapper so vertical scroll still works
                                                        currentOffset = clampOffset(
                                                            Offset(currentOffset.x + panChange.x, currentOffset.y),
                                                            currentScale,
                                                            viewportSize
                                                        )
                                                        panOffset = currentOffset
                                                    }
                                                }
                                            } while (event.changes.any { it.pressed })
                                        }
                                    }
                                }
                        ) {
                            LazyColumn(
                                state = listState,
                                userScrollEnabled = drawTool == DrawTool.NONE,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .graphicsLayer {
                                        scaleX = scale
                                        scaleY = scale
                                        translationX = if (scale > 1.02f) panOffset.x else 0f
                                        translationY = if (scale > 1.02f) panOffset.y else 0f
                                    },
                                contentPadding = PaddingValues(vertical = 4.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(totalPages) { pIdx ->
                                    PdfPageItem(
                                        docUri = doc.uri,
                                        pIdx = pIdx,
                                        currentPageIndex = pageIndex,
                                        fillHeight = false,
                                        fallbackBitmap = if (pIdx == pageIndex) bitmap else null,
                                        pageBitmaps = pageBitmaps,
                                        viewModel = viewModel,
                                        scale = 1f,
                                        activeZoom = if (pIdx == pageIndex) scale else 1f,
                                        panOffset = Offset.Zero,
                                        handleZoomAndPan = false,
                                        onScaleChange = { newScale ->
                                            scale = newScale
                                            panOffset = clampOffset(panOffset, newScale, viewportSize)
                                        },
                                        onPanChange = {},
                                        onResetZoom = {
                                            scale = 1f
                                            panOffset = Offset.Zero
                                        },
                                        onToggleChrome = { chromeVisible = !chromeVisible },
                                        colorFilter = colorFilter,
                                        drawTool = drawTool,
                                        selectedColor = selectedColor,
                                        strokesMap = strokesMap,
                                        activePoints = activePoints,
                                        onActivePointsChange = { activePoints = it }
                                    )
                                }
                            }
                        }
                    }
                }
                doc.category == "image" && imageBitmap != null -> {
                    val bmp = imageBitmap
                    if (bmp != null) {
                        val siblingImages = remember(docs) { docs.filter { it.category == "image" } }
                        val imgIdx = siblingImages.indexOfFirst { it.id == doc.id }
                        var dragSum by remember(doc.id) { mutableFloatStateOf(0f) }
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .clipToBounds()
                        ) {
                            Image(
                                bitmap = bmp.asImageBitmap(),
                                contentDescription = doc.title,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .pointerInput(doc.id, scale) {
                                        detectTapGestures(
                                            onTap = { chromeVisible = !chromeVisible },
                                            onDoubleTap = {
                                                if (scale > 1.2f) {
                                                    scale = 1f
                                                    panOffset = Offset.Zero
                                                } else {
                                                    scale = 2f
                                                }
                                            }
                                        )
                                    }
                                    .pointerInput(doc.id, scale, imgIdx, siblingImages.size) {
                                        if (scale <= 1.05f && siblingImages.size > 1) {
                                            detectHorizontalDragGestures(
                                                onDragStart = { dragSum = 0f },
                                                onHorizontalDrag = { _, delta -> dragSum += delta },
                                                onDragEnd = {
                                                    if (dragSum < -110f && imgIdx in 0 until siblingImages.lastIndex) {
                                                        onOpenDoc(siblingImages[imgIdx + 1].id)
                                                    } else if (dragSum > 110f && imgIdx > 0) {
                                                        onOpenDoc(siblingImages[imgIdx - 1].id)
                                                    }
                                                    dragSum = 0f
                                                }
                                            )
                                        }
                                    }
                                    .pointerInput(doc.id, scale, viewportSize) {
                                        awaitEachGesture {
                                            var currentScale = scale
                                            var currentOffset = panOffset
                                            do {
                                                val event = awaitPointerEvent()
                                                val pressedCount = event.changes.count { it.pressed }
                                                if (pressedCount >= 2) {
                                                    val zoomChange = event.calculateZoom()
                                                    val panChange = event.calculatePan()
                                                    if (zoomChange != 1f || panChange != Offset.Zero) {
                                                        currentScale = (currentScale * zoomChange).coerceIn(1f, 4f)
                                                        currentOffset = clampOffset(currentOffset + panChange, currentScale, viewportSize)
                                                        scale = currentScale
                                                        panOffset = currentOffset
                                                        event.changes.forEach { it.consume() }
                                                    }
                                                } else if (pressedCount == 1 && currentScale > 1.05f) {
                                                    val panChange = event.calculatePan()
                                                    if (panChange != Offset.Zero) {
                                                        currentOffset = clampOffset(currentOffset + panChange, currentScale, viewportSize)
                                                        panOffset = currentOffset
                                                        event.changes.forEach { it.consume() }
                                                    }
                                                }
                                            } while (event.changes.any { it.pressed })
                                        }
                                    }
                                    .graphicsLayer(
                                        scaleX = scale,
                                        scaleY = scale,
                                        translationX = if (scale > 1.02f) panOffset.x else 0f,
                                        translationY = if (scale > 1.02f) panOffset.y else 0f
                                    )
                            )
                        }
                    }
                }
                textContent != null -> {
                    val bodyText = textContent ?: ""
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .clickable { chromeVisible = !chromeVisible }
                            .padding(horizontal = 14.dp, vertical = 12.dp)
                    ) {
                        if (chromeVisible) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { textSizeSp = (textSizeSp - 1f).coerceAtLeast(12f) }) { Text("A-") }
                                OutlinedButton(onClick = { textSizeSp = (textSizeSp + 1f).coerceAtMost(26f) }) { Text("A+") }
                                OutlinedButton(onClick = {
                                    if (speaking) {
                                        runCatching { tts?.stop() }
                                        speaking = false
                                    } else {
                                        val sample = bodyText.take(3500)
                                        if (sample.isNotBlank()) {
                                            ensureTts { engine ->
                                                val ok = runCatching {
                                                    engine.speak(sample, TextToSpeech.QUEUE_FLUSH, null, "docvexa_tts")
                                                }.isSuccess
                                                speaking = ok
                                            }
                                        }
                                    }
                                }) { Text(if (speaking) "Stop" else "Read Aloud") }
                            }
                            Spacer(Modifier.height(12.dp))
                        }
                        Text(
                            text = bodyText,
                            color = fg,
                            fontFamily = if (doc.extension == "csv") FontFamily.Monospace else FontFamily.SansSerif,
                            fontSize = textSizeSp.sp,
                            lineHeight = (textSizeSp * 1.55f).sp
                        )
                    }
                }
                doc.category in setOf("epub", "word", "ppt") || (doc.category == "excel" && doc.extension != "csv") -> {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.padding(24.dp)
                    ) {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(doc.title, style = MaterialTheme.typography.titleLarge)
                            Text(
                                "This .${doc.extension.uppercase()} file requires an offline Office/EPUB parser module. PDF, TXT, MD, CSV, and images are supported natively.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
                else -> CircularProgressIndicator()
            }

            // Subtle tap-to-restore indicator when bars are hidden in immersive reading mode
            if (!chromeVisible && doc != null) {
                Surface(
                    onClick = { chromeVisible = true },
                    shape = RoundedCornerShape(10.dp),
                    color = Color.Black.copy(alpha = 0.62f),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(14.dp)
                ) {
                    Text(
                        text = if (doc.category == "pdf") "${pageIndex + 1} / ${doc.pageCount}" else "Controls",
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }

            // Thin persistent reading progress indicator (visible in clean full-screen mode)
            if (doc?.category == "pdf" && totalPages > 0) {
                val pct = ((pageIndex + 1).toFloat() / totalPages.toFloat()).coerceIn(0f, 1f)
                LinearProgressIndicator(
                    progress = { pct },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(2.dp)
                        .align(Alignment.BottomCenter),
                    trackColor = Color.Transparent
                )
            }
        }
    }

    if (showJumpDialog && doc != null) {
        AlertDialog(
            onDismissRequest = { showJumpDialog = false },
            title = { Text("Go to Page") },
            text = {
                OutlinedTextField(
                    value = jumpInput,
                    onValueChange = { jumpInput = it.filter(Char::isDigit) },
                    label = { Text("1 – ${doc.pageCount}") },
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val p = jumpInput.toIntOrNull()
                    if (p != null && p in 1..doc.pageCount) {
                        val target = (p - 1).coerceIn(0, (totalPages - 1).coerceAtLeast(0))
                        pageIndex = target
                        scope.launch {
                            runCatching {
                                if (horizontalMode) pagerState.scrollToPage(target)
                                else listState.scrollToItem(target)
                            }
                        }
                    }
                    showJumpDialog = false
                }) { Text("Jump") }
            },
            dismissButton = {
                TextButton(onClick = { showJumpDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun PdfPageItem(
    docUri: String,
    pIdx: Int,
    currentPageIndex: Int,
    fillHeight: Boolean,
    fallbackBitmap: Bitmap?,
    pageBitmaps: MutableMap<Int, Bitmap>,
    viewModel: DocvexaViewModel,
    scale: Float,
    activeZoom: Float = 1f,
    panOffset: Offset,
    handleZoomAndPan: Boolean,
    onScaleChange: (Float) -> Unit,
    onPanChange: (Offset) -> Unit,
    onResetZoom: () -> Unit,
    onToggleChrome: () -> Unit,
    colorFilter: ColorFilter?,
    drawTool: DrawTool,
    selectedColor: Color,
    strokesMap: MutableMap<Int, MutableList<PdfStroke>>,
    activePoints: List<Pair<Float, Float>>,
    onActivePointsChange: (List<Pair<Float, Float>>) -> Unit
) {
    var hiResBitmap by remember(docUri, pIdx) { mutableStateOf<Bitmap?>(null) }
    val rendered = hiResBitmap ?: pageBitmaps[pIdx] ?: fallbackBitmap
    val latestActivePoints by rememberUpdatedState(activePoints)
    val latestScale by rememberUpdatedState(scale)
    LaunchedEffect(docUri, pIdx) {
        if (pageBitmaps[pIdx] == null) {
            runCatching {
                viewModel.pdfEngine.renderPage(Uri.parse(docUri), pIdx, targetWidthPx = 1200)
            }.getOrNull()?.let { bmp ->
                pageBitmaps[pIdx] = bmp
            }
        }
    }
    LaunchedEffect(docUri, pIdx, activeZoom) {
        if (activeZoom <= 1.2f) {
            hiResBitmap = null
            return@LaunchedEffect
        }
        if (activeZoom > 1.35f) {
            delay(200)
            val targetW = (1200f * activeZoom.coerceAtMost(1.9f)).toInt().coerceIn(1440, 2200)
            runCatching {
                viewModel.pdfEngine.renderPage(Uri.parse(docUri), pIdx, targetWidthPx = targetW)
            }.getOrNull()?.let { crisp ->
                hiResBitmap = crisp
            }
        }
    }
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (fillHeight) Modifier.fillMaxHeight() else Modifier.aspectRatio(0.707f))
            .clipToBounds()
            .padding(horizontal = 2.dp, vertical = if (fillHeight) 2.dp else 4.dp)
            .pointerInput(drawTool, handleZoomAndPan) {
                if (drawTool == DrawTool.NONE) {
                    detectTapGestures(
                        onTap = { onToggleChrome() },
                        onDoubleTap = {
                            if (latestScale > 1.2f) onResetZoom()
                            else onScaleChange(2f)
                        }
                    )
                }
            }
            .then(
                if (handleZoomAndPan && drawTool == DrawTool.NONE) {
                    Modifier.pointerInput(drawTool, scale) {
                        // Pinch-zoom & pan only when zoomed: never consume 1-finger drags at 1x
                        // so HorizontalPager book-curl swipe always works smoothly.
                        awaitEachGesture {
                            var currentScale = scale
                            do {
                                val event = awaitPointerEvent()
                                val pressedCount = event.changes.count { it.pressed }
                                if (pressedCount >= 2) {
                                    val zoomChange = event.calculateZoom()
                                    val panChange = event.calculatePan()
                                    if (zoomChange != 1f || panChange != Offset.Zero) {
                                        currentScale = (currentScale * zoomChange).coerceIn(1f, 3.5f)
                                        onScaleChange(currentScale)
                                        if (currentScale > 1.05f) onPanChange(panChange)
                                        event.changes.forEach { it.consume() }
                                    }
                                } else if (pressedCount == 1 && currentScale > 1.05f) {
                                    val panChange = event.calculatePan()
                                    if (panChange != Offset.Zero) {
                                        onPanChange(panChange)
                                        event.changes.forEach { it.consume() }
                                    }
                                }
                            } while (event.changes.any { it.pressed })
                        }
                    }
                } else Modifier
            )
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                translationX = if (scale > 1.02f) panOffset.x else 0f
                translationY = if (scale > 1.02f) panOffset.y else 0f
            },
        contentAlignment = Alignment.Center
    ) {
        if (rendered != null) {
            Image(
                bitmap = rendered.asImageBitmap(),
                contentDescription = "Page ${pIdx + 1}",
                contentScale = ContentScale.Fit,
                colorFilter = colorFilter,
                modifier = Modifier.fillMaxSize()
            )
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(drawTool, selectedColor, pIdx) {
                        if (drawTool == DrawTool.PEN || drawTool == DrawTool.HIGHLIGHTER) {
                            detectDragGestures(
                                onDragStart = { start ->
                                    val w = size.width.toFloat().coerceAtLeast(1f)
                                    val h = size.height.toFloat().coerceAtLeast(1f)
                                    val norm = (start.x / w) to (start.y / h)
                                    onActivePointsChange(listOf(norm))
                                },
                                onDrag = { change, _ ->
                                    change.consume()
                                    val w = size.width.toFloat().coerceAtLeast(1f)
                                    val h = size.height.toFloat().coerceAtLeast(1f)
                                    val norm = (change.position.x / w) to (change.position.y / h)
                                    onActivePointsChange(latestActivePoints + norm)
                                },
                                onDragEnd = {
                                    val finished = latestActivePoints
                                    if (finished.size > 1) {
                                        val list = strokesMap.getOrPut(pIdx) { mutableListOf() }
                                        list.add(
                                            PdfStroke(
                                                colorArgb = selectedColor.toArgb(),
                                                strokeWidth = if (drawTool == DrawTool.HIGHLIGHTER) 16f else 4f,
                                                alpha = if (drawTool == DrawTool.HIGHLIGHTER) 95 else 245,
                                                points = finished
                                            )
                                        )
                                    }
                                    onActivePointsChange(emptyList())
                                }
                            )
                        }
                    }
            ) {
                val pageStrokes = strokesMap[pIdx].orEmpty()
                for (s in pageStrokes) {
                    if (s.points.size < 2) continue
                    val path = Path()
                    s.points.forEachIndexed { idx, (nx, ny) ->
                        val pt = Offset(nx * size.width, ny * size.height)
                        if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                    }
                    drawPath(
                        path = path,
                        color = Color(s.colorArgb).copy(alpha = s.alpha / 255f),
                        style = Stroke(width = s.strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)
                    )
                }
                if (pIdx == currentPageIndex && activePoints.size > 1) {
                    val path = Path()
                    activePoints.forEachIndexed { idx, (nx, ny) ->
                        val pt = Offset(nx * size.width, ny * size.height)
                        if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                    }
                    drawPath(
                        path = path,
                        color = selectedColor.copy(alpha = if (drawTool == DrawTool.HIGHLIGHTER) 0.38f else 0.95f),
                        style = Stroke(
                            width = if (drawTool == DrawTool.HIGHLIGHTER) 16f else 4f,
                            cap = StrokeCap.Round,
                            join = StrokeJoin.Round
                        )
                    )
                }
            }
        } else {
            CircularProgressIndicator()
        }
    }
}
