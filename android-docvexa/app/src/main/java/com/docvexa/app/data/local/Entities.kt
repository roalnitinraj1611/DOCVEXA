package com.docvexa.app.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "documents",
    indices = [Index("uri", unique = true), Index("category")]
)
data class DocumentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val uri: String,
    val title: String,
    val fileName: String,
    val extension: String,
    val mimeType: String,
    val category: String, // pdf, epub, word, excel, ppt, image, text, other
    val sizeBytes: Long,
    val pageCount: Int = 1,
    val folderUri: String? = null,
    val isFavorite: Boolean = false,
    val isPrivate: Boolean = false,
    val openCount: Int = 0,
    val currentPage: Int = 0,
    val scrollProgress: Float = 0f,
    val addedAt: Long = System.currentTimeMillis(),
    val modifiedAt: Long = System.currentTimeMillis(),
    val lastOpenedAt: Long? = null
)

@Entity(
    tableName = "folders",
    indices = [Index("treeUri", unique = true)]
)
data class FolderEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val treeUri: String,
    val displayName: String,
    val discoveredCount: Int = 0,
    val lastScannedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "bookmarks",
    foreignKeys = [
        ForeignKey(
            entity = DocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["documentId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("documentId")]
)
data class BookmarkEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val documentId: Long,
    val pageNumber: Int,
    val label: String,
    val note: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "annotations",
    foreignKeys = [
        ForeignKey(
            entity = DocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["documentId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("documentId")]
)
data class AnnotationEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val documentId: Long,
    val pageNumber: Int,
    val toolType: String, // pen, highlighter, underline, note, rect
    val colorHex: String,
    val strokeWidth: Float,
    val payloadJson: String, // normalized points or text note
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "reading_sessions",
    indices = [Index("documentId"), Index("startedAt")]
)
data class ReadingSessionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val documentId: Long,
    val documentTitle: String,
    val category: String,
    val startedAt: Long,
    val endedAt: Long,
    val durationSec: Long,
    val pagesRead: Int
)

@Entity(tableName = "collections")
data class CollectionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val name: String,
    val colorHex: String = "#10B981",
    val createdAt: Long = System.currentTimeMillis()
)
