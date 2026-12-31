package com.docvexa.app.ui.viewmodel

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.docvexa.app.data.local.*
import com.docvexa.app.data.pdf.PdfEngine
import com.docvexa.app.data.pdf.PdfStroke
import com.docvexa.app.data.pdf.parsePageRangeInput
import com.docvexa.app.data.preferences.SettingsDataStore
import com.docvexa.app.data.preferences.UserSettings
import com.docvexa.app.data.repository.DocvexaRepository
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import java.io.File

data class ScanBannerState(
    val isScanning: Boolean = false,
    val count: Int = 0,
    val lastFile: String = "",
    val message: String? = null
)

class DocvexaViewModel(
    private val repository: DocvexaRepository,
    private val settingsStore: SettingsDataStore,
    val pdfEngine: PdfEngine
) : ViewModel() {

    val documents: StateFlow<List<DocumentEntity>> = repository.documents
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val folders: StateFlow<List<FolderEntity>> = repository.folders
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val sessions: StateFlow<List<ReadingSessionEntity>> = repository.sessions
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val collections: StateFlow<List<CollectionEntity>> = repository.collections
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val settings: StateFlow<UserSettings> = settingsStore.settingsFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), UserSettings())

    private val _scanState = MutableStateFlow(ScanBannerState())
    val scanState: StateFlow<ScanBannerState> = _scanState.asStateFlow()

    private val _toolStatus = MutableStateFlow<String?>(null)
    val toolStatus: StateFlow<String?> = _toolStatus.asStateFlow()

    private val _toolBusy = MutableStateFlow(false)
    val toolBusy: StateFlow<Boolean> = _toolBusy.asStateFlow()

    init {
        viewModelScope.launch {
            runCatching { repository.deduplicateExistingDocuments() }
        }
    }

    fun bookmarksFor(docId: Long): Flow<List<BookmarkEntity>> = repository.bookmarksFor(docId)
    fun annotationsFor(docId: Long): Flow<List<AnnotationEntity>> = repository.annotationsFor(docId)

    fun scanFolder(treeUri: Uri) {
        if (_scanState.value.isScanning) return
        viewModelScope.launch {
            _scanState.value = ScanBannerState(isScanning = true)
            val result = runCatching {
                repository.scanSelectedFolder(treeUri) { count, name ->
                    _scanState.value = ScanBannerState(isScanning = true, count = count, lastFile = name)
                }
            }
            result.onSuccess { summary ->
                val msg = if (summary.discovered == 0) {
                    "No PDFs/docs found in this folder. Use 'Import Files' to pick files directly."
                } else {
                    "Added ${summary.added} · Skipped ${summary.skippedDuplicates} duplicates"
                }
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    count = summary.discovered,
                    message = msg
                )
            }.onFailure { err ->
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    message = "Scan failed: ${err.localizedMessage ?: "Permission unavailable"}"
                )
            }
        }
    }

    fun importFiles(uris: List<Uri>) {
        if (uris.isEmpty() || _scanState.value.isScanning) return
        viewModelScope.launch {
            _scanState.value = ScanBannerState(isScanning = true, count = uris.size)
            val result = runCatching { repository.importDocuments(uris) }
            result.onSuccess { summary ->
                val msg = if (summary.discovered == 0) {
                    "Selected file format is not supported."
                } else {
                    "Imported ${summary.added} file(s) · Skipped ${summary.skippedDuplicates} duplicates"
                }
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    count = summary.discovered,
                    message = msg
                )
            }.onFailure { err ->
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    message = "Import failed: ${err.localizedMessage ?: "Unable to read file"}"
                )
            }
        }
    }

    fun openExternalUri(uri: Uri, onResolved: (Long) -> Unit) {
        viewModelScope.launch {
            val docId = runCatching { repository.importAndGetDocumentId(uri) }.getOrNull()
            if (docId != null) {
                onResolved(docId)
            } else {
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    message = "Unable to open this file format."
                )
            }
        }
    }

    fun clearScanMessage() {
        if (!_scanState.value.isScanning) {
            _scanState.value = ScanBannerState()
        }
    }

    fun reportScanMessage(message: String) {
        _scanState.value = ScanBannerState(isScanning = false, message = message)
    }

    fun reportToolStatus(message: String) {
        _toolStatus.value = message
    }

    fun rescanAll() {
        if (_scanState.value.isScanning) return
        viewModelScope.launch {
            _scanState.value = ScanBannerState(isScanning = true)
            val result = runCatching {
                repository.rescanAllFolders { count, name ->
                    _scanState.value = ScanBannerState(isScanning = true, count = count, lastFile = name)
                }
            }
            result.onSuccess { summary ->
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    count = summary.discovered,
                    message = "Rescan complete: ${summary.added} new files found"
                )
            }.onFailure { err ->
                _scanState.value = ScanBannerState(
                    isScanning = false,
                    message = "Rescan failed: ${err.localizedMessage ?: "Folder unavailable"}"
                )
            }
        }
    }

    fun renameDocument(doc: DocumentEntity, newTitle: String) = viewModelScope.launch {
        if (newTitle.isNotBlank()) runCatching { repository.renameDocument(doc, newTitle) }
    }
    fun toggleFavorite(doc: DocumentEntity) = viewModelScope.launch { runCatching { repository.toggleFavorite(doc) } }
    fun markOpened(docId: Long) = viewModelScope.launch { runCatching { repository.markOpened(docId) } }
    fun saveProgress(docId: Long, page: Int, total: Int) = viewModelScope.launch {
        runCatching { repository.saveProgress(docId, page, total) }
    }
    fun addBookmark(docId: Long, page: Int, label: String, note: String? = null) = viewModelScope.launch {
        runCatching { repository.addBookmark(docId, page, label, note) }
    }
    fun deleteBookmark(bm: BookmarkEntity) = viewModelScope.launch { runCatching { repository.deleteBookmark(bm) } }
    fun saveAnnotation(entity: AnnotationEntity) = viewModelScope.launch { runCatching { repository.saveAnnotation(entity) } }
    fun deleteAnnotation(entity: AnnotationEntity) = viewModelScope.launch { runCatching { repository.deleteAnnotation(entity) } }
    fun deleteDocument(doc: DocumentEntity) = viewModelScope.launch { runCatching { repository.deleteDocument(doc) } }
    fun deleteFolder(folder: FolderEntity) = viewModelScope.launch { runCatching { repository.deleteFolder(folder) } }
    fun recordSession(session: ReadingSessionEntity) = viewModelScope.launch { runCatching { repository.recordSession(session) } }
    fun clearHistory() = viewModelScope.launch { runCatching { repository.clearHistory() } }
    fun addCollection(name: String) = viewModelScope.launch {
        if (name.isNotBlank()) runCatching { repository.addCollection(name.trim(), "#10B981") }
    }

    fun setDarkTheme(dark: Boolean) = viewModelScope.launch { runCatching { settingsStore.setDarkTheme(dark) } }
    fun setReaderPaper(mode: String) = viewModelScope.launch { runCatching { settingsStore.setReaderPaper(mode) } }
    fun setDefaultSort(sort: String) = viewModelScope.launch { runCatching { settingsStore.setDefaultSort(sort) } }
    fun setDailyGoal(minutes: Int) = viewModelScope.launch { runCatching { settingsStore.setDailyGoal(minutes) } }
    fun completeOnboarding() = viewModelScope.launch { runCatching { settingsStore.completeOnboarding() } }
    fun setAppLockEnabled(enabled: Boolean) = viewModelScope.launch { runCatching { settingsStore.setAppLockEnabled(enabled) } }
    fun setAutoRescanEnabled(enabled: Boolean) = viewModelScope.launch { runCatching { settingsStore.setAutoRescanEnabled(enabled) } }
    fun setGridView(grid: Boolean) = viewModelScope.launch { runCatching { settingsStore.setLibraryGridView(grid) } }
    fun releasePdfCache() = viewModelScope.launch { runCatching { pdfEngine.closeRendererCache() } }

    fun mergePdfs(uris: List<Uri>, onDone: (File) -> Unit) = runPdfJob("Merging ${uris.size} PDFs…") {
        require(uris.size >= 2) { "Select at least 2 PDFs to merge." }
        val file = pdfEngine.mergePdfs(uris, "DOCVEXA_Merged_${System.currentTimeMillis()}")
        onDone(file)
        "Merged ${uris.size} PDFs → ${file.name}"
    }

    fun splitPdf(uri: Uri, onDone: (List<File>) -> Unit) = runPdfJob("Splitting PDF pages…") {
        val parts = pdfEngine.splitIntoSinglePages(uri, "DOCVEXA_Split_${System.currentTimeMillis()}")
        require(parts.isNotEmpty()) { "Could not read pages from this PDF." }
        onDone(parts)
        "Created ${parts.size} single-page PDF file(s)."
    }

    fun extractPages(uri: Uri, rangeInput: String, onDone: (File) -> Unit) =
        runPdfJob("Extracting pages ($rangeInput)…") {
            val actualPages = pdfEngine.getPageCount(uri)
            require(actualPages > 0) { "Could not read pages from this PDF." }
            val pages = parsePageRangeInput(rangeInput, actualPages)
            require(pages.isNotEmpty()) { "Enter valid page numbers between 1 and $actualPages (e.g. 1, 3-5)." }
            val file = pdfEngine.extractPages(uri, pages, "DOCVEXA_Extract_${System.currentTimeMillis()}")
            onDone(file)
            "Extracted ${pages.size} page(s) → ${file.name}"
        }

    fun compressPdf(uri: Uri, qualityScale: Float, onDone: (File) -> Unit) =
        runPdfJob("Compressing PDF…") {
            val file = pdfEngine.compressPdf(uri, qualityScale, "DOCVEXA_Compressed_${System.currentTimeMillis()}")
            onDone(file)
            "Saved optimized PDF → ${file.name} (${file.length() / 1024} KB)"
        }

    fun rotatePdf(uri: Uri, degrees: Float, onDone: (File) -> Unit) =
        runPdfJob("Rotating pages by ${degrees.toInt()}°…") {
            val file = pdfEngine.rotatePdf(uri, degrees, "DOCVEXA_Rotated_${System.currentTimeMillis()}")
            onDone(file)
            "Saved rotated PDF → ${file.name}"
        }

    fun watermarkPdf(uri: Uri, text: String, onDone: (File) -> Unit) =
        runPdfJob("Stamping watermark…") {
            val stamp = text.trim().ifBlank { "DOCVEXA" }
            val file = pdfEngine.watermarkPdf(uri, stamp, "DOCVEXA_Watermarked_${System.currentTimeMillis()}")
            onDone(file)
            "Watermarked PDF saved → ${file.name}"
        }

    fun imagesToPdf(uris: List<Uri>, magicBw: Boolean = false, onDone: (File) -> Unit) =
        runPdfJob(if (magicBw) "Scanning ${uris.size} image(s) in Magic B&W…" else "Creating PDF from ${uris.size} image(s)…") {
            require(uris.isNotEmpty()) { "Pick at least one image." }
            val file = pdfEngine.imagesToPdf(uris, "DOCVEXA_Images_${System.currentTimeMillis()}", magicBw)
            onDone(file)
            "Created PDF → ${file.name}"
        }

    fun signPdf(uri: Uri, strokes: List<List<Pair<Float, Float>>>, page1Based: Int = 0, onDone: (File) -> Unit) =
        runPdfJob("Stamping signature onto PDF…") {
            require(strokes.isNotEmpty()) { "Draw a signature first." }
            val file = pdfEngine.signPdf(uri, strokes, page1Based, "DOCVEXA_Signed_${System.currentTimeMillis()}")
            onDone(file)
            "Signed PDF saved → ${file.name}"
        }

    fun extractPdfToText(uri: Uri, onDone: (File) -> Unit) =
        runPdfJob("Extracting selectable text from PDF…") {
            val file = pdfEngine.exportPdfToTextFile(uri, "DOCVEXA_Text_${System.currentTimeMillis()}")
            onDone(file)
            "Extracted text saved → ${file.name} (${file.length()} bytes)"
        }

    fun addPageNumbers(uri: Uri, onDone: (File) -> Unit) =
        runPdfJob("Stamping page numbers…") {
            val file = pdfEngine.addPageNumbers(uri, "DOCVEXA_Numbered_${System.currentTimeMillis()}")
            onDone(file)
            "Added page numbers → ${file.name}"
        }

    fun grayscalePdf(uri: Uri, onDone: (File) -> Unit) =
        runPdfJob("Converting to grayscale…") {
            val file = pdfEngine.convertToGrayscale(uri, "DOCVEXA_Grayscale_${System.currentTimeMillis()}")
            onDone(file)
            "Saved ink-saver grayscale PDF → ${file.name}"
        }

    fun twoUpHandout(uri: Uri, onDone: (File) -> Unit) =
        runPdfJob("Building 2-Up handout sheets…") {
            val file = pdfEngine.createTwoUpHandout(uri, "DOCVEXA_2Up_${System.currentTimeMillis()}")
            onDone(file)
            "Created 2-Up handout PDF → ${file.name}"
        }

    fun exportAnnotatedPdf(uri: Uri, strokesByPage: Map<Int, List<PdfStroke>>, onDone: (File) -> Unit) =
        runPdfJob("Flattening annotations into copy…") {
            val file = pdfEngine.flattenAnnotations(uri, strokesByPage, "DOCVEXA_Annotated_${System.currentTimeMillis()}")
            onDone(file)
            "Exported annotated copy → ${file.name}"
        }

    private fun runPdfJob(loadingLabel: String, block: suspend () -> String) {
        viewModelScope.launch {
            _toolBusy.value = true
            _toolStatus.value = loadingLabel
            val result = runCatching { block() }
            _toolStatus.value = result.getOrElse { "Error: ${it.localizedMessage ?: "Operation failed"}" }
            _toolBusy.value = false
        }
    }

    class Factory(
        private val repository: DocvexaRepository,
        private val settings: SettingsDataStore,
        private val pdfEngine: PdfEngine
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return DocvexaViewModel(repository, settings, pdfEngine) as T
        }
    }
}
