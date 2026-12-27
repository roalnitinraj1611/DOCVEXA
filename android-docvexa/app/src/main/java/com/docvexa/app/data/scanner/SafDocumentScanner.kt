package com.docvexa.app.data.scanner

import android.content.Context
import android.content.Intent
import android.graphics.pdf.PdfRenderer
import android.net.Uri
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

    suspend fun scanFolder(
        treeUri: Uri,
        onProgress: (current: Int, fileName: String) -> Unit = { _, _ -> }
    ): ScanSummary = withContext(Dispatchers.IO) {
        val root = DocumentFile.fromTreeUri(context, treeUri)
            ?: return@withContext ScanSummary(0, 0, 0)

        var discovered = 0
        var added = 0
        var skipped = 0

        suspend fun walk(dir: DocumentFile) {
            val children = runCatching { dir.listFiles() }.getOrDefault(emptyArray())
            for (child in children) {
                if (child.isDirectory) {
                    walk(child)
                } else {
                    val name = child.name ?: continue
                    val ext = name.substringAfterLast('.', "").lowercase()
                    if (ext !in supportedExtensions) continue
                    discovered++
                    onProgress(discovered, name)

                    val uriStr = child.uri.toString()
                    if (dao.getDocumentByUri(uriStr) != null) {
                        skipped++
                        continue
                    }

                    val category = detectCategory(ext)
                    val pages = if (category == "pdf") readPdfPageCount(child.uri) else 1
                    val entity = DocumentEntity(
                        uri = uriStr,
                        title = name.substringBeforeLast('.').ifBlank { name },
                        fileName = name,
                        extension = ext,
                        mimeType = child.type ?: "application/octet-stream",
                        category = category,
                        sizeBytes = child.length(),
                        pageCount = pages.coerceAtLeast(1),
                        folderUri = treeUri.toString(),
                        modifiedAt = child.lastModified().takeIf { it > 0L } ?: System.currentTimeMillis()
                    )
                    if (dao.insertDocument(entity) != -1L) added++
                }
            }
        }

        walk(root)
        dao.upsertFolder(
            FolderEntity(
                treeUri = treeUri.toString(),
                displayName = root.name ?: "Selected Folder",
                discoveredCount = discovered,
                lastScannedAt = System.currentTimeMillis()
            )
        )
        ScanSummary(discovered, added, skipped)
    }

    private fun readPdfPageCount(uri: Uri): Int {
        return runCatching {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                PdfRenderer(pfd).use { renderer -> renderer.pageCount }
            } ?: 1
        }.getOrDefault(1)
    }

    private fun detectCategory(ext: String): String = when (ext) {
        "pdf" -> "pdf"
        "epub" -> "epub"
        "doc", "docx" -> "word"
        "xls", "xlsx", "csv" -> "excel"
        "ppt", "pptx" -> "ppt"
        "png", "jpg", "jpeg", "webp" -> "image"
        "txt", "md" -> "text"
        else -> "other"
    }
}
