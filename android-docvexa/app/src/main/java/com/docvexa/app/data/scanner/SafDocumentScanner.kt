package com.docvexa.app.data.scanner

import android.content.Context
import android.content.Intent
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.provider.DocumentsContract
import android.webkit.MimeTypeMap
import androidx.documentfile.provider.DocumentFile
import com.docvexa.app.data.local.DocvexaDao
import com.docvexa.app.data.local.DocumentEntity
import com.docvexa.app.data.local.FolderEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class ScanSummary(
    val discovered: Int,
    val added: Int,
    val skippedDuplicates: Int
)

class SafDocumentScanner(
    private val context: Context,
    private val dao: DocvexaDao
) {
    private val supportedExtensions = setOf(
        "pdf", "epub", "doc", "docx", "xls", "xlsx", "csv",
        "ppt", "pptx", "txt", "md", "png", "jpg", "jpeg", "webp"
    )

    private val skippedFolderNames = setOf(
        ".thumbnails", ".trashed", ".cache", "cache", "tmp", "lost.dir"
    )

    fun persistFolderPermission(treeUri: Uri) {
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        runCatching {
            context.contentResolver.takePersistableUriPermission(treeUri, flags)
        }.onFailure {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    treeUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            }
        }
    }

    fun persistReadPermission(uri: Uri) {
        runCatching {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        }
    }

    private suspend fun findExistingDuplicate(
        uriStr: String,
        finalName: String,
        finalExt: String,
        sizeBytes: Long
    ): DocumentEntity? {
        dao.getDocumentByUri(uriStr)?.let { return it }
        if (sizeBytes > 0L) {
            dao.getDocumentBySignature(finalName, sizeBytes)?.let { return it }
        } else {
            dao.getDocumentByNameAndExt(finalName, finalExt)?.let { return it }
        }
        return null
    }

    private fun signatureKey(finalName: String, finalExt: String, sizeBytes: Long): String {
        return if (sizeBytes > 0L) {
            "${finalName.trim().lowercase()}__$sizeBytes"
        } else {
            "${finalName.trim().lowercase()}__${finalExt.lowercase()}"
        }
    }

    /**
     * Imports one or more documents selected directly via OpenDocument / OpenMultipleDocuments
     * or an ACTION_VIEW intent. Works even for files inside restricted Downloads/Documents folders
     * where Android 11+ blocks OpenDocumentTree folder selection.
     */
    suspend fun importDocuments(uris: List<Uri>): ScanSummary = withContext(Dispatchers.IO) {
        var discovered = 0
        var added = 0
        var skipped = 0
        val seenKeys = mutableSetOf<String>()

        for (uri in uris) {
            persistReadPermission(uri)
            val meta = querySingleMeta(uri)
            val rawName = meta.name?.trim().orEmpty().ifBlank { "document_${System.currentTimeMillis()}" }
            val mime = meta.mimeType.ifBlank { context.contentResolver.getType(uri).orEmpty() }
            val ext = resolveExtension(rawName, mime)
            if (ext !in supportedExtensions && !mime.startsWith("image/") && mime != "application/pdf") {
                continue
            }
            discovered++

            val uriStr = uri.toString()
            val finalExt = ext.ifBlank { if (mime == "application/pdf") "pdf" else "bin" }
            val finalName = if (rawName.contains('.')) rawName else "$rawName.$finalExt"
            val cleanSize = meta.sizeBytes.coerceAtLeast(0L)
            val sigKey = signatureKey(finalName, finalExt, cleanSize)

            if (!seenKeys.add(sigKey) || findExistingDuplicate(uriStr, finalName, finalExt, cleanSize) != null) {
                skipped++
                continue
            }

            val category = detectCategory(finalExt, mime)
            val pages = if (category == "pdf") readPdfPageCount(uri) else 1
            val entity = DocumentEntity(
                uri = uriStr,
                title = finalName.substringBeforeLast('.').ifBlank { finalName },
                fileName = finalName,
                extension = finalExt,
                mimeType = mime.ifBlank { defaultMimeFor(finalExt) },
                category = category,
                sizeBytes = cleanSize,
                pageCount = pages.coerceAtLeast(1),
                folderUri = null,
                modifiedAt = meta.modifiedAt.takeIf { it > 0L } ?: System.currentTimeMillis()
            )
            if (dao.insertDocument(entity) != -1L) added++ else skipped++
        }

        ScanSummary(discovered, added, skipped)
    }

    /**
     * Imports (or looks up if already present) a single URI from ACTION_VIEW
     * and returns its local Room document ID so the reader can open immediately.
     */
    suspend fun importAndGetDocumentId(uri: Uri): Long? = withContext(Dispatchers.IO) {
        val uriStr = uri.toString()
        dao.getDocumentByUri(uriStr)?.let { return@withContext it.id }

        persistReadPermission(uri)
        val meta = querySingleMeta(uri)
        val rawName = meta.name?.trim().orEmpty().ifBlank { "document_${System.currentTimeMillis()}" }
        val mime = meta.mimeType.ifBlank { context.contentResolver.getType(uri).orEmpty() }
        val ext = resolveExtension(rawName, mime)
        val finalExt = ext.ifBlank { if (mime == "application/pdf") "pdf" else "bin" }
        if (finalExt !in supportedExtensions && !mime.startsWith("image/") && mime != "application/pdf") {
            return@withContext null
        }

        val finalName = if (rawName.contains('.')) rawName else "$rawName.$finalExt"
        val cleanSize = meta.sizeBytes.coerceAtLeast(0L)
        findExistingDuplicate(uriStr, finalName, finalExt, cleanSize)?.let { return@withContext it.id }

        val category = detectCategory(finalExt, mime)
        val pages = if (category == "pdf") readPdfPageCount(uri) else 1
        val entity = DocumentEntity(
            uri = uriStr,
            title = finalName.substringBeforeLast('.').ifBlank { finalName },
            fileName = finalName,
            extension = finalExt,
            mimeType = mime.ifBlank { defaultMimeFor(finalExt) },
            category = category,
            sizeBytes = cleanSize,
            pageCount = pages.coerceAtLeast(1),
            folderUri = null,
            modifiedAt = meta.modifiedAt.takeIf { it > 0L } ?: System.currentTimeMillis()
        )
        val inserted = dao.insertDocument(entity)
        if (inserted != -1L) inserted else findExistingDuplicate(uriStr, finalName, finalExt, cleanSize)?.id
    }

    suspend fun scanFolder(
        treeUri: Uri,
        onProgress: (current: Int, fileName: String) -> Unit = { _, _ -> }
    ): ScanSummary = withContext(Dispatchers.IO) {
        val rootDocId = runCatching { DocumentsContract.getTreeDocumentId(treeUri) }.getOrNull()
        val root = DocumentFile.fromTreeUri(context, treeUri)
        val folderName = root?.name ?: "Selected Folder"

        var discovered = 0
        var added = 0
        var skipped = 0
        val seenKeys = mutableSetOf<String>()

        suspend fun indexEntry(
            childUri: Uri,
            rawName: String,
            mime: String,
            sizeBytes: Long,
            lastModified: Long
        ) {
            val trimmed = rawName.trim()
            if (trimmed.isEmpty() || trimmed.startsWith(".")) return
            val ext = resolveExtension(trimmed, mime)
            if (ext !in supportedExtensions && mime != "application/pdf" && !mime.startsWith("image/")) return

            discovered++
            onProgress(discovered, trimmed)

            val uriStr = childUri.toString()
            val finalExt = ext.ifBlank { if (mime == "application/pdf") "pdf" else "bin" }
            val finalName = if (trimmed.contains('.')) trimmed else "$trimmed.$finalExt"
            val cleanSize = sizeBytes.coerceAtLeast(0L)
            val sigKey = signatureKey(finalName, finalExt, cleanSize)

            if (!seenKeys.add(sigKey) || findExistingDuplicate(uriStr, finalName, finalExt, cleanSize) != null) {
                skipped++
                return
            }

            val category = detectCategory(finalExt, mime)
            val pages = if (category == "pdf") readPdfPageCount(childUri) else 1
            val entity = DocumentEntity(
                uri = uriStr,
                title = finalName.substringBeforeLast('.').ifBlank { finalName },
                fileName = finalName,
                extension = finalExt,
                mimeType = mime.ifBlank { defaultMimeFor(finalExt) },
                category = category,
                sizeBytes = cleanSize,
                pageCount = pages.coerceAtLeast(1),
                folderUri = treeUri.toString(),
                modifiedAt = lastModified.takeIf { it > 0L } ?: System.currentTimeMillis()
            )
            if (dao.insertDocument(entity) != -1L) added++ else skipped++
        }

        // Fast path: direct DocumentsContract query (1 IPC call per directory)
        suspend fun walkFast(parentDocId: String, depth: Int) {
            if (depth > 8) return
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
            val projection = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED
            )
            val subDirs = mutableListOf<String>()
            val queried = runCatching {
                context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                    val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                    val modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                    while (cursor.moveToNext()) {
                        val docId = if (idIdx >= 0) cursor.getString(idIdx) else continue
                        val name = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else ""
                        val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx).orEmpty() else ""
                        val size = if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) cursor.getLong(sizeIdx) else 0L
                        val mod = if (modIdx >= 0 && !cursor.isNull(modIdx)) cursor.getLong(modIdx) else 0L

                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                            val lower = name.lowercase()
                            if (name.startsWith(".") || lower in skippedFolderNames) continue
                            subDirs.add(docId)
                        } else {
                            val childUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                            indexEntry(childUri, name, mime, size, mod)
                        }
                    }
                    true
                } ?: false
            }.getOrDefault(false)

            if (queried) {
                for (sub in subDirs) walkFast(sub, depth + 1)
            }
        }

        // Fallback path using DocumentFile if direct query returned nothing
        suspend fun walkFallback(dir: DocumentFile, depth: Int) {
            if (depth > 8) return
            val children = runCatching { dir.listFiles() }.getOrDefault(emptyArray())
            for (child in children) {
                val name = child.name.orEmpty()
                if (child.isDirectory) {
                    if (name.startsWith(".") || name.lowercase() in skippedFolderNames) continue
                    walkFallback(child, depth + 1)
                } else {
                    indexEntry(
                        childUri = child.uri,
                        rawName = name,
                        mime = child.type.orEmpty(),
                        sizeBytes = child.length(),
                        lastModified = child.lastModified()
                    )
                }
            }
        }

        if (rootDocId != null) {
            walkFast(rootDocId, 0)
        }
        if (discovered == 0 && root != null) {
            walkFallback(root, 0)
        }

        dao.upsertFolder(
            FolderEntity(
                treeUri = treeUri.toString(),
                displayName = folderName,
                discoveredCount = discovered,
                lastScannedAt = System.currentTimeMillis()
            )
        )
        ScanSummary(discovered, added, skipped)
    }

    private data class SingleMeta(
        val name: String? = null,
        val mimeType: String = "",
        val sizeBytes: Long = 0L,
        val modifiedAt: Long = 0L
    )

    private fun querySingleMeta(uri: Uri): SingleMeta {
        return runCatching {
            val projection = arrayOf(
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED
            )
            context.contentResolver.query(uri, projection, null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val sizeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                    val modIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
                    SingleMeta(
                        name = if (nameIdx >= 0 && !c.isNull(nameIdx)) c.getString(nameIdx) else null,
                        mimeType = if (mimeIdx >= 0 && !c.isNull(mimeIdx)) c.getString(mimeIdx) else "",
                        sizeBytes = if (sizeIdx >= 0 && !c.isNull(sizeIdx)) c.getLong(sizeIdx) else 0L,
                        modifiedAt = if (modIdx >= 0 && !c.isNull(modIdx)) c.getLong(modIdx) else 0L
                    )
                } else SingleMeta()
            } ?: SingleMeta()
        }.getOrDefault(SingleMeta())
    }

    private fun resolveExtension(fileName: String, mimeType: String): String {
        val fromName = fileName.substringAfterLast('.', "").lowercase().trim()
        if (fromName.isNotEmpty() && fromName != fileName.lowercase().trim()) {
            return fromName
        }
        val cleanMime = mimeType.lowercase().trim()
        return when (cleanMime) {
            "application/pdf" -> "pdf"
            "application/epub+zip" -> "epub"
            "text/plain" -> "txt"
            "text/csv" -> "csv"
            "text/markdown" -> "md"
            else -> MimeTypeMap.getSingleton().getExtensionFromMimeType(cleanMime)?.lowercase().orEmpty()
        }
    }

    private fun defaultMimeFor(ext: String): String = when (ext) {
        "pdf" -> "application/pdf"
        "epub" -> "application/epub+zip"
        "txt" -> "text/plain"
        "md" -> "text/markdown"
        "csv" -> "text/csv"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }

    private fun readPdfPageCount(uri: Uri): Int {
        return runCatching {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                PdfRenderer(pfd).use { renderer -> renderer.pageCount }
            } ?: 1
        }.getOrDefault(1)
    }

    private fun detectCategory(ext: String, mimeType: String): String = when {
        ext == "pdf" || mimeType == "application/pdf" -> "pdf"
        ext == "epub" || mimeType == "application/epub+zip" -> "epub"
        ext in setOf("doc", "docx") -> "word"
        ext in setOf("xls", "xlsx", "csv") -> "excel"
        ext in setOf("ppt", "pptx") -> "ppt"
        ext in setOf("png", "jpg", "jpeg", "webp") || mimeType.startsWith("image/") -> "image"
        ext in setOf("txt", "md") || mimeType.startsWith("text/") -> "text"
        else -> "other"
    }
}
