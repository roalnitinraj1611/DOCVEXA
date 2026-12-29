package com.docvexa.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.docvexa.app.ui.viewmodel.DocvexaViewModel
import java.io.File

@Composable
fun ToolsScreen(viewModel: DocvexaViewModel) {
    val context = LocalContext.current
    val status by viewModel.toolStatus.collectAsState()
    val busy by viewModel.toolBusy.collectAsState()

    var pendingExtractUri by remember { mutableStateOf<Uri?>(null) }
    var rangeInput by remember { mutableStateOf("1-2") }
    var pendingWatermarkUri by remember { mutableStateOf<Uri?>(null) }
    var watermarkText by remember { mutableStateOf("CONFIDENTIAL") }
    var scanMagicBw by remember { mutableStateOf(false) }
    var pendingSignUri by remember { mutableStateOf<Uri?>(null) }
    val sigStrokes = remember { mutableStateListOf<List<Pair<Float, Float>>>() }
    var activeSig by remember { mutableStateOf<List<Pair<Float, Float>>>(emptyList()) }

    fun launchSafe(action: () -> Unit) {
        runCatching(action).onFailure { err ->
            viewModel.reportToolStatus("Picker unavailable: ${err.localizedMessage ?: "No file manager found"}")
        }
    }

    fun shareExport(file: File, mimeType: String = "application/pdf") {
        runCatching {
            val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, if (mimeType == "text/plain") "Share Extracted Text" else "Share PDF"))
        }.onFailure { err ->
            viewModel.reportToolStatus("Saved locally (${file.name}), share failed: ${err.localizedMessage ?: "No app found"}")
        }
    }

    fun sharePdf(file: File) = shareExport(file, "application/pdf")

    fun shareMultiplePdfs(files: List<File>) {
        if (files.size == 1) {
            sharePdf(files.first())
            return
        }
        runCatching {
            val uris = ArrayList(files.map {
                FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", it)
            })
            val intent = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = "application/pdf"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Share ${files.size} Split PDFs"))
        }.onFailure { err ->
            viewModel.reportToolStatus("Split complete (${files.size} files), share failed: ${err.localizedMessage ?: "No app found"}")
        }
    }

    val mergePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) viewModel.mergePdfs(uris, ::sharePdf)
    }
    val splitPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.splitPdf(uri, ::shareMultiplePdfs)
    }
    val extractPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) pendingExtractUri = uri
    }
    val compressPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.compressPdf(uri, 1.2f, ::sharePdf)
    }
    val rotatePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.rotatePdf(uri, 90f, ::sharePdf)
    }
    val watermarkPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) pendingWatermarkUri = uri
    }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) viewModel.imagesToPdf(uris, scanMagicBw, ::sharePdf)
    }
    val pageNumPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.addPageNumbers(uri, ::sharePdf)
    }
    val grayscalePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.grayscalePdf(uri, ::sharePdf)
    }
    val twoUpPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.twoUpHandout(uri, ::sharePdf)
    }
    val signPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            sigStrokes.clear()
            activeSig = emptyList()
            pendingSignUri = uri
        }
    }
    val textExtractPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.extractPdfToText(uri) { file -> shareExport(file, "text/plain") }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("PDF Studio", style = MaterialTheme.typography.headlineLarge)
            Spacer(Modifier.height(4.dp))
            Text(
                "12 offline tools powered by native Android PdfRenderer, PdfDocument & PdfBox-Android. Originals are never overwritten.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        if (busy) {
            item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        }
        if (status != null) {
            item {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(status ?: "", Modifier.padding(14.dp), style = MaterialTheme.typography.bodyMedium)
                }
            }
        }

        item { ToolCard("01. Merge PDFs", "Combine 2 or more PDF files into one document.", "Select PDFs", !busy) { launchSafe { mergePicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("02. Split PDF", "Break a PDF into individual single-page PDFs.", "Select PDF", !busy) { launchSafe { splitPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("03. Extract Page Range", "Pull custom pages (e.g. 1, 3-5) into a new PDF.", "Choose PDF", !busy) { launchSafe { extractPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("04. Compress PDF", "Re-render heavy pages at optimized scale.", "Optimize PDF", !busy) { launchSafe { compressPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("05. Rotate Pages (+90°)", "Fix orientation and export a fresh PDF copy.", "Rotate PDF", !busy) { launchSafe { rotatePicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("06. Stamp Watermark", "Add custom translucent emerald diagonal text.", "Stamp PDF", !busy) { launchSafe { watermarkPicker.launch(arrayOf("application/pdf")) } } }
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("07. Images to PDF (Scan Filter)", style = MaterialTheme.typography.titleLarge)
                    Text("Bundle photos into an A4 PDF with optional crisp Magic B&W scan filter.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        FilterChip(selected = !scanMagicBw, onClick = { scanMagicBw = false }, label = { Text("Original", maxLines = 1, softWrap = false) })
                        FilterChip(selected = scanMagicBw, onClick = { scanMagicBw = true }, label = { Text("Magic B&W", maxLines = 1, softWrap = false) })
                    }
                    Button(enabled = !busy, onClick = { launchSafe { imagePicker.launch(arrayOf("image/*")) } }, shape = RoundedCornerShape(14.dp)) {
                        Text("Pick Images")
                    }
                }
            }
        }
        item { ToolCard("08. Add Page Numbers", "Stamp clean 'Page 1 of N' footer numbers.", "Number PDF", !busy) { launchSafe { pageNumPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("09. Grayscale (Ink Saver)", "Convert color PDFs to crisp black & white.", "Convert PDF", !busy) { launchSafe { grayscalePicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("10. 2-Up Handout Print", "Place 2 pages side-by-side on landscape A4.", "Build Handout", !busy) { launchSafe { twoUpPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("11. Sign PDF", "Draw your signature and stamp it onto the last page.", "Sign PDF", !busy) { launchSafe { signPicker.launch(arrayOf("application/pdf")) } } }
        item { ToolCard("12. PDF to Text (.txt)", "Extract selectable text offline via PdfBox-Android.", "Extract Text", !busy) { launchSafe { textExtractPicker.launch(arrayOf("application/pdf")) } } }
    }

    pendingExtractUri?.let { uri ->
        AlertDialog(
            onDismissRequest = { pendingExtractUri = null },
            title = { Text("Extract Pages") },
            text = {
                OutlinedTextField(
                    value = rangeInput,
                    onValueChange = { rangeInput = it },
                    label = { Text("Example: 1, 3-5") },
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val target = uri
                    pendingExtractUri = null
                    viewModel.extractPages(target, rangeInput, ::sharePdf)
                }) { Text("Extract") }
            },
            dismissButton = { TextButton(onClick = { pendingExtractUri = null }) { Text("Cancel") } }
        )
    }

    pendingWatermarkUri?.let { uri ->
        AlertDialog(
            onDismissRequest = { pendingWatermarkUri = null },
            title = { Text("Watermark Text") },
            text = {
                OutlinedTextField(
                    value = watermarkText,
                    onValueChange = { watermarkText = it },
                    label = { Text("Diagonal stamp text") },
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val target = uri
                    pendingWatermarkUri = null
                    viewModel.watermarkPdf(target, watermarkText, ::sharePdf)
                }) { Text("Apply Stamp") }
            },
            dismissButton = { TextButton(onClick = { pendingWatermarkUri = null }) { Text("Cancel") } }
        )
    }

    pendingSignUri?.let { uri ->
        AlertDialog(
            onDismissRequest = { pendingSignUri = null },
            title = { Text("Draw Signature") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Sign below to stamp on the bottom-right of the last page.", style = MaterialTheme.typography.bodySmall)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.White)
                    ) {
                        Canvas(
                            modifier = Modifier
                                .fillMaxSize()
                                .pointerInput(Unit) {
                                    detectDragGestures(
                                        onDragStart = { start ->
                                            val w = size.width.toFloat().coerceAtLeast(1f)
                                            val h = size.height.toFloat().coerceAtLeast(1f)
                                            activeSig = listOf((start.x / w).coerceIn(0f, 1f) to (start.y / h).coerceIn(0f, 1f))
                                        },
                                        onDrag = { change, _ ->
                                            change.consume()
                                            val w = size.width.toFloat().coerceAtLeast(1f)
                                            val h = size.height.toFloat().coerceAtLeast(1f)
                                            val nx = (change.position.x / w).coerceIn(0f, 1f)
                                            val ny = (change.position.y / h).coerceIn(0f, 1f)
                                            activeSig = activeSig + (nx to ny)
                                        },
                                        onDragEnd = {
                                            if (activeSig.size > 1) sigStrokes.add(activeSig)
                                            activeSig = emptyList()
                                        }
                                    )
                                }
                        ) {
                            val all = sigStrokes.toList() + if (activeSig.size > 1) listOf(activeSig) else emptyList()
                            for (stroke in all) {
                                val path = Path()
                                stroke.forEachIndexed { idx, (nx, ny) ->
                                    val pt = Offset(nx * size.width, ny * size.height)
                                    if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                                }
                                drawPath(path, Color(0xFF111827), style = Stroke(width = 5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                            }
                        }
                    }
                    TextButton(onClick = { sigStrokes.clear(); activeSig = emptyList() }) { Text("Clear Pad") }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = sigStrokes.isNotEmpty(),
                    onClick = {
                        val target = uri
                        val copy = sigStrokes.toList()
                        pendingSignUri = null
                        viewModel.signPdf(target, copy, 0, ::sharePdf)
                    }
                ) { Text("Stamp Signature") }
            },
            dismissButton = { TextButton(onClick = { pendingSignUri = null }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun ToolCard(title: String, desc: String, cta: String, enabled: Boolean, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, style = MaterialTheme.typography.titleLarge)
            Text(desc, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(enabled = enabled, onClick = onClick, shape = RoundedCornerShape(14.dp)) {
                Text(cta)
            }
        }
    }
}
