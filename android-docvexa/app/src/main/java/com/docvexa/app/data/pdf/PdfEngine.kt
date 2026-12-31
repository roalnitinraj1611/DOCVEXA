package com.docvexa.app.data.pdf

import android.content.Context
import android.graphics.*
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

/**
 * Simple normalized stroke representation for non-destructive annotations
 * and explicit PDF flattening.
 */
data class PdfStroke(
    val colorArgb: Int,
    val strokeWidth: Float,
    val alpha: Int = 255,
    val points: List<Pair<Float, Float>> // normalized 0f..1f
)

/**
 * Fully offline native Android PDF engine using built-in PdfRenderer and PdfDocument.
 * Supports: Render, Merge, Split, Extract Range, Compress, Rotate, Watermark,
 * Flatten Annotations, and Images to PDF. Zero paid SDKs, zero cloud dependencies.
 */
class PdfEngine(private val context: Context) {
    private val renderMutex = Mutex()
    private var cachedUriKey: String? = null
    private var cachedPfd: android.os.ParcelFileDescriptor? = null
    private var cachedRenderer: PdfRenderer? = null

    private fun getOrOpenRendererLocked(uri: Uri): PdfRenderer? {
        val key = uri.toString()
        if (cachedUriKey == key && cachedRenderer != null) {
            return cachedRenderer
        }
        closeRendererLocked()
        val pfd = context.contentResolver.openFileDescriptor(uri, "r") ?: return null
        val renderer = runCatching { PdfRenderer(pfd) }.getOrNull()
        if (renderer == null) {
            runCatching { pfd.close() }
            return null
        }
        cachedUriKey = key
        cachedPfd = pfd
        cachedRenderer = renderer
        return renderer
    }

    private fun closeRendererLocked() {
        runCatching { cachedRenderer?.close() }
        runCatching { cachedPfd?.close() }
        cachedRenderer = null
        cachedPfd = null
        cachedUriKey = null
    }

    suspend fun closeRendererCache() = withContext(Dispatchers.IO) {
        renderMutex.withLock { closeRendererLocked() }
    }

    suspend fun getPageCount(uri: Uri): Int = withContext(Dispatchers.IO) {
        renderMutex.withLock {
            runCatching {
                getOrOpenRendererLocked(uri)?.pageCount ?: 0
            }.getOrDefault(0)
        }
    }

    /**
     * Two-pass image decoder with inSampleSize so 12MP-50MP camera photos
     * never trigger OutOfMemoryError when viewed or converted to PDF.
     */
    fun decodeSampledBitmap(uri: Uri, maxDimPx: Int = 2048): Bitmap? {
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@runCatching null
            var sample = 1
            var longest = maxOf(bounds.outWidth, bounds.outHeight)
            while (longest / sample > maxDimPx) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, opts)
            }
        }.getOrNull()
    }

    suspend fun renderPage(
        uri: Uri,
        pageIndex: Int,
        targetWidthPx: Int = 1440
    ): Bitmap? = withContext(Dispatchers.IO) {
        renderMutex.withLock {
            fun attempt(): Bitmap? {
                val renderer = getOrOpenRendererLocked(uri) ?: return null
                if (pageIndex !in 0 until renderer.pageCount) return null
                return renderer.openPage(pageIndex).use { page ->
                    val rawScale = targetWidthPx.toFloat() / page.width.coerceAtLeast(1)
                    val maxDimPx = 2200f
                    val rawW = (page.width.coerceAtLeast(1) * rawScale).coerceAtLeast(1f)
                    val rawH = (page.height.coerceAtLeast(1) * rawScale).coerceAtLeast(1f)
                    val clamp = if (maxOf(rawW, rawH) > maxDimPx) maxDimPx / maxOf(rawW, rawH) else 1f
                    val w = (rawW * clamp).toInt().coerceAtLeast(1)
                    val h = (rawH * clamp).toInt().coerceAtLeast(1)
                    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    Canvas(bitmap).drawColor(Color.WHITE)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    bitmap
                }
            }
            runCatching { attempt() }.getOrElse {
                // Retry once in case cached file descriptor went stale
                closeRendererLocked()
                runCatching { attempt() }.getOrNull()
            }
        }
    }

    suspend fun mergePdfs(uris: List<Uri>, outputName: String): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        try {
            var outPageNum = 1
            for (uri in uris) {
                context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                    PdfRenderer(pfd).use { renderer ->
                        for (i in 0 until renderer.pageCount) {
                            renderer.openPage(i).use { src ->
                                val bmp = renderForPrint(src, 2f)
                                val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), outPageNum++).create()
                                val dst = outputDoc.startPage(info)
                                drawScaled(dst.canvas, bmp, src.width, src.height)
                                outputDoc.finishPage(dst)
                                bmp.recycle()
                            }
                        }
                    }
                }
            }
            require(outPageNum > 1) { "No readable PDF pages found in the selected files." }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun extractPages(
        uri: Uri,
        pages1Based: List<Int>,
        outputName: String
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    val valid = pages1Based.filter { p -> p in 1..renderer.pageCount }
                    require(valid.isNotEmpty()) { "Selected page range is outside this PDF (1–${renderer.pageCount})." }
                    valid.forEachIndexed { idx, pNum ->
                        renderer.openPage(pNum - 1).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), idx + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun splitIntoSinglePages(uri: Uri, baseName: String): List<File> = withContext(Dispatchers.IO) {
        val outputs = mutableListOf<File>()
        val pfd = context.contentResolver.openFileDescriptor(uri, "r")
            ?: error("Unable to open selected PDF.")
        pfd.use {
            PdfRenderer(it).use { renderer ->
                for (i in 0 until renderer.pageCount) {
                    val outFile = createExportFile("${baseName}_page_${i + 1}.pdf")
                    val doc = PdfDocument()
                    try {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), 1).create()
                            val dst = doc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            doc.finishPage(dst)
                            bmp.recycle()
                        }
                        FileOutputStream(outFile).use { doc.writeTo(it) }
                        outputs.add(outFile)
                    } finally {
                        doc.close()
                    }
                }
            }
        }
        outputs
    }

    suspend fun compressPdf(
        uri: Uri,
        qualityScale: Float = 1.2f,
        outputName: String
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, qualityScale.coerceIn(0.8f, 1.8f))
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun rotatePdf(uri: Uri, degrees: Float, outputName: String): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val matrix = Matrix().apply { postRotate(degrees) }
                            val rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, matrix, true)
                            bmp.recycle()
                            val swap = (degrees.toInt() % 180) != 0
                            val pw = (if (swap) src.height else src.width).coerceAtLeast(1)
                            val ph = (if (swap) src.width else src.height).coerceAtLeast(1)
                            val info = PdfDocument.PageInfo.Builder(pw, ph, i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, rotated, pw, ph)
                            outputDoc.finishPage(dst)
                            rotated.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun watermarkPdf(
        uri: Uri,
        watermarkText: String,
        outputName: String
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(65, 16, 185, 129) // Translucent emerald stamp
            textSize = 42f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            dst.canvas.save()
                            dst.canvas.rotate(-35f, src.width / 2f, src.height / 2f)
                            dst.canvas.drawText(watermarkText, src.width / 2f, src.height / 2f, textPaint)
                            dst.canvas.restore()
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun flattenAnnotations(
        uri: Uri,
        strokesByPage: Map<Int, List<PdfStroke>>,
        outputName: String
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            val pageStrokes = strokesByPage[i].orEmpty()
                            for (stroke in pageStrokes) {
                                if (stroke.points.size < 2) continue
                                val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                                    color = stroke.colorArgb
                                    alpha = stroke.alpha
                                    style = Paint.Style.STROKE
                                    strokeCap = Paint.Cap.ROUND
                                    strokeJoin = Paint.Join.ROUND
                                    this.strokeWidth = stroke.strokeWidth
                                }
                                val path = Path()
                                stroke.points.forEachIndexed { idx, (nx, ny) ->
                                    val x = nx * src.width
                                    val y = ny * src.height
                                    if (idx == 0) path.moveTo(x, y) else path.lineTo(x, y)
                                }
                                dst.canvas.drawPath(path, paint)
                            }
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun imagesToPdf(
        imageUris: List<Uri>,
        outputName: String,
        magicBw: Boolean = false
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val doc = PdfDocument()
        val scanPaint = if (magicBw) {
            Paint(Paint.FILTER_BITMAP_FLAG).apply {
                val cm = ColorMatrix(
                    floatArrayOf(
                        0.45f, 0.88f, 0.17f, 0f, -45f,
                        0.45f, 0.88f, 0.17f, 0f, -45f,
                        0.45f, 0.88f, 0.17f, 0f, -45f,
                        0f, 0f, 0f, 1f, 0f
                    )
                )
                colorFilter = ColorMatrixColorFilter(cm)
            }
        } else null
        try {
            var written = 0
            imageUris.forEachIndexed { idx, uri ->
                val bmp = decodeSampledBitmap(uri, maxDimPx = 1800) ?: return@forEachIndexed
                val pageWidth = 595
                val pageHeight = 842
                val info = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, written + 1).create()
                val page = doc.startPage(info)
                page.canvas.drawColor(Color.WHITE)
                val bw = bmp.width.coerceAtLeast(1)
                val bh = bmp.height.coerceAtLeast(1)
                val ratio = minOf((pageWidth - 48f) / bw, (pageHeight - 48f) / bh)
                val drawW = (bw * ratio).toInt().coerceAtLeast(1)
                val drawH = (bh * ratio).toInt().coerceAtLeast(1)
                val scaled = Bitmap.createScaledBitmap(bmp, drawW, drawH, true)
                page.canvas.drawBitmap(scaled, (pageWidth - drawW) / 2f, (pageHeight - drawH) / 2f, scanPaint)
                doc.finishPage(page)
                bmp.recycle()
                if (scaled !== bmp) scaled.recycle()
                written++
            }
            require(written > 0) { "No readable images found to convert." }
            FileOutputStream(outFile).use { doc.writeTo(it) }
        } finally {
            doc.close()
        }
        outFile
    }

    /**
     * Stamps a hand-drawn signature (normalized 0f..1f strokes) into the bottom-right corner
     * of the specified page (or the last page when pageIndex1Based <= 0).
     */
    suspend fun signPdf(
        uri: Uri,
        signatureStrokes: List<List<Pair<Float, Float>>>,
        pageIndex1Based: Int = 0,
        outputName: String
    ): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        val sigPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(17, 24, 39)
            style = Paint.Style.STROKE
            strokeWidth = 2.6f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    val targetIdx = if (pageIndex1Based in 1..renderer.pageCount) {
                        pageIndex1Based - 1
                    } else {
                        (renderer.pageCount - 1).coerceAtLeast(0)
                    }
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            if (i == targetIdx && signatureStrokes.isNotEmpty()) {
                                val boxW = (src.width * 0.28f).coerceAtLeast(90f)
                                val boxH = boxW * 0.42f
                                val originX = src.width - boxW - 28f
                                val originY = src.height - boxH - 36f
                                for (stroke in signatureStrokes) {
                                    if (stroke.size < 2) continue
                                    val path = Path()
                                    stroke.forEachIndexed { idx, (nx, ny) ->
                                        val x = originX + nx * boxW
                                        val y = originY + ny * boxH
                                        if (idx == 0) path.moveTo(x, y) else path.lineTo(x, y)
                                    }
                                    dst.canvas.drawPath(path, sigPaint)
                                }
                            }
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun addPageNumbers(uri: Uri, outputName: String): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.DKGRAY
            textSize = 11f
            textAlign = Paint.Align.CENTER
        }
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    val total = renderer.pageCount
                    for (i in 0 until total) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 2f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            drawScaled(dst.canvas, bmp, src.width, src.height)
                            dst.canvas.drawText(
                                "Page ${i + 1} of $total",
                                src.width / 2f,
                                src.height - 20f,
                                paint
                            )
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun convertToGrayscale(uri: Uri, outputName: String): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        val grayMatrix = ColorMatrix().apply { setSaturation(0f) }
        val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = ColorMatrixColorFilter(grayMatrix)
        }
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { src ->
                            val bmp = renderForPrint(src, 1.5f)
                            val info = PdfDocument.PageInfo.Builder(src.width.coerceAtLeast(1), src.height.coerceAtLeast(1), i + 1).create()
                            val dst = outputDoc.startPage(info)
                            dst.canvas.drawBitmap(bmp, null, Rect(0, 0, src.width, src.height), paint)
                            outputDoc.finishPage(dst)
                            bmp.recycle()
                        }
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun createTwoUpHandout(uri: Uri, outputName: String): File = withContext(Dispatchers.IO) {
        val outFile = createExportFile("$outputName.pdf")
        val outputDoc = PdfDocument()
        val sheetW = 842 // Landscape A4
        val sheetH = 595
        val pad = 18
        val cellW = (sheetW - pad * 3) / 2
        val cellH = sheetH - pad * 2
        val borderPaint = Paint().apply {
            style = Paint.Style.STROKE
            color = Color.LTGRAY
            strokeWidth = 0.8f
        }
        try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r")
                ?: error("Unable to open selected PDF.")
            pfd.use {
                PdfRenderer(it).use { renderer ->
                    var sheetNum = 1
                    var i = 0
                    while (i < renderer.pageCount) {
                        val info = PdfDocument.PageInfo.Builder(sheetW, sheetH, sheetNum++).create()
                        val dst = outputDoc.startPage(info)
                        dst.canvas.drawColor(Color.WHITE)
                        for (slot in 0..1) {
                            val idx = i + slot
                            if (idx >= renderer.pageCount) break
                            renderer.openPage(idx).use { src ->
                                val bmp = renderForPrint(src, 1.6f)
                                val scale = minOf(
                                    cellW.toFloat() / src.width.coerceAtLeast(1),
                                    cellH.toFloat() / src.height.coerceAtLeast(1)
                                )
                                val dw = (src.width * scale).toInt().coerceAtLeast(1)
                                val dh = (src.height * scale).toInt().coerceAtLeast(1)
                                val left = pad + slot * (cellW + pad) + (cellW - dw) / 2
                                val top = pad + (cellH - dh) / 2
                                val rect = Rect(left, top, left + dw, top + dh)
                                dst.canvas.drawBitmap(bmp, null, rect, Paint(Paint.FILTER_BITMAP_FLAG))
                                dst.canvas.drawRect(rect, borderPaint)
                                bmp.recycle()
                            }
                        }
                        outputDoc.finishPage(dst)
                        i += 2
                    }
                }
            }
            FileOutputStream(outFile).use { outputDoc.writeTo(it) }
        } finally {
            outputDoc.close()
        }
        outFile
    }

    suspend fun extractTextFromPdf(
        uri: Uri,
        startPage1Based: Int = 1,
        endPage1Based: Int = 0
    ): String = withContext(Dispatchers.IO) {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            val doc = PDDocument.load(stream)
            try {
                if (doc.numberOfPages <= 0) return@withContext ""
                val safeStart = startPage1Based.coerceIn(1, doc.numberOfPages)
                val safeEnd = if (endPage1Based in safeStart..doc.numberOfPages) endPage1Based else doc.numberOfPages
                val stripper = PDFTextStripper().apply {
                    sortByPosition = true
                    startPage = safeStart
                    endPage = safeEnd
                }
                stripper.getText(doc).trim()
            } finally {
                doc.close()
            }
        } ?: ""
    }

    suspend fun exportPdfToTextFile(uri: Uri, outputName: String): File = withContext(Dispatchers.IO) {
        val text = extractTextFromPdf(uri)
        val outFile = createExportFile("$outputName.txt")
        outFile.writeText(
            text.ifBlank { "No embedded selectable text found (this PDF may be image-only / scanned)." },
            Charsets.UTF_8
        )
        outFile
    }

    private fun renderForPrint(page: PdfRenderer.Page, scale: Float): Bitmap {
        val rawW = (page.width.coerceAtLeast(1) * scale)
        val rawH = (page.height.coerceAtLeast(1) * scale)
        val maxDim = 2200f
        val longest = maxOf(rawW, rawH)
        val clampFactor = if (longest > maxDim) maxDim / longest else 1f
        val w = (rawW * clampFactor).toInt().coerceAtLeast(1)
        val h = (rawH * clampFactor).toInt().coerceAtLeast(1)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        Canvas(bmp).drawColor(Color.WHITE)
        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
        return bmp
    }

    private fun drawScaled(canvas: Canvas, bmp: Bitmap, targetW: Int, targetH: Int) {
        val dest = Rect(0, 0, targetW, targetH)
        canvas.drawBitmap(bmp, null, dest, Paint(Paint.FILTER_BITMAP_FLAG))
    }

    private fun createExportFile(fileName: String): File {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        return File(dir, fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_"))
    }
}

fun parsePageRangeInput(raw: String, maxPage: Int): List<Int> {
    val result = linkedSetOf<Int>()
    raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }.forEach { part ->
        if ("-" in part) {
            val bounds = part.split("-").mapNotNull { it.trim().toIntOrNull() }
            if (bounds.size == 2) {
                val start = minOf(bounds[0], bounds[1]).coerceAtLeast(1)
                val end = maxOf(bounds[0], bounds[1]).coerceAtMost(maxPage)
                for (p in start..end) result.add(p)
            }
        } else {
            part.toIntOrNull()?.takeIf { it in 1..maxPage }?.let { result.add(it) }
        }
    }
    return result.toList().sorted()
}
