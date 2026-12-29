package com.docvexa.app.data.repository

import android.net.Uri
import com.docvexa.app.data.local.*
import com.docvexa.app.data.scanner.SafDocumentScanner
import com.docvexa.app.data.scanner.ScanSummary
import kotlinx.coroutines.flow.Flow

class DocvexaRepository(
    private val dao: DocvexaDao,
    private val scanner: SafDocumentScanner
) {
    val documents: Flow<List<DocumentEntity>> = dao.observeAllDocuments()
    val folders: Flow<List<FolderEntity>> = dao.observeFolders()
    val sessions: Flow<List<ReadingSessionEntity>> = dao.observeSessions()
    val collections: Flow<List<CollectionEntity>> = dao.observeCollections()

    fun bookmarksFor(docId: Long): Flow<List<BookmarkEntity>> = dao.observeBookmarksForDoc(docId)
    fun annotationsFor(docId: Long): Flow<List<AnnotationEntity>> = dao.observeAnnotationsForDoc(docId)

    suspend fun getDocument(id: Long): DocumentEntity? = dao.getDocumentById(id)

    suspend fun scanSelectedFolder(treeUri: Uri, onProgress: (Int, String) -> Unit): ScanSummary {
        scanner.persistFolderPermission(treeUri)
        return scanner.scanFolder(treeUri, onProgress)
    }

    suspend fun importDocuments(uris: List<Uri>): ScanSummary {
        return scanner.importDocuments(uris)
    }

    suspend fun importAndGetDocumentId(uri: Uri): Long? {
        return scanner.importAndGetDocumentId(uri)
    }

    suspend fun rescanAllFolders(onProgress: (Int, String) -> Unit): ScanSummary {
        var totalDiscovered = 0
        var totalAdded = 0
        var totalSkipped = 0
        for (folder in dao.getAllFolders()) {
            runCatching {
                scanner.scanFolder(Uri.parse(folder.treeUri), onProgress)
            }.onSuccess { res ->
                totalDiscovered += res.discovered
                totalAdded += res.added
                totalSkipped += res.skippedDuplicates
            }
        }
        return ScanSummary(totalDiscovered, totalAdded, totalSkipped)
    }

    suspend fun renameDocument(doc: DocumentEntity, newTitle: String) {
        dao.updateDocument(doc.copy(title = newTitle.trim(), modifiedAt = System.currentTimeMillis()))
    }

    suspend fun toggleFavorite(doc: DocumentEntity) = dao.setFavorite(doc.id, !doc.isFavorite)
    suspend fun markOpened(docId: Long) = dao.incrementOpenCount(docId, System.currentTimeMillis())
    suspend fun saveProgress(docId: Long, page: Int, total: Int) {
        val pct = if (total > 0) ((page + 1).toFloat() / total).coerceIn(0f, 1f) else 0f
        dao.updateProgress(docId, page, total, pct, System.currentTimeMillis())
    }
    suspend fun addBookmark(docId: Long, page: Int, label: String, note: String? = null) {
        dao.insertBookmark(BookmarkEntity(documentId = docId, pageNumber = page, label = label, note = note))
    }
    suspend fun deleteBookmark(bm: BookmarkEntity) = dao.deleteBookmark(bm)
    suspend fun saveAnnotation(entity: AnnotationEntity) = dao.insertAnnotation(entity)
    suspend fun deleteAnnotation(entity: AnnotationEntity) = dao.deleteAnnotation(entity)
    suspend fun deleteDocument(doc: DocumentEntity) = dao.deleteDocument(doc)
    suspend fun deleteFolder(folder: FolderEntity) = dao.deleteFolder(folder)
    suspend fun recordSession(session: ReadingSessionEntity) = dao.insertSession(session)
    suspend fun clearHistory() = dao.clearSessions()
    suspend fun addCollection(name: String, colorHex: String) =
        dao.insertCollection(CollectionEntity(name = name, colorHex = colorHex))
    suspend fun deduplicateExistingDocuments(): Int {
        val all = dao.getAllDocuments()
        val grouped = all.groupBy { doc ->
            val cleanName = doc.fileName.trim().lowercase()
            if (doc.sizeBytes > 0L) "${cleanName}__${doc.sizeBytes}"
            else "${cleanName}__${doc.extension.lowercase()}"
        }
        var removed = 0
        for ((_, group) in grouped) {
            if (group.size <= 1) continue
            val sorted = group.sortedWith(
                compareByDescending<DocumentEntity> { it.openCount }
                    .thenByDescending { it.lastOpenedAt ?: 0L }
                    .thenBy { it.id }
            )
            for (extra in sorted.drop(1)) {
                dao.deleteDocument(extra)
                removed++
            }
        }
        return removed
    }

    suspend fun deleteCollection(col: CollectionEntity) = dao.deleteCollection(col)
}
