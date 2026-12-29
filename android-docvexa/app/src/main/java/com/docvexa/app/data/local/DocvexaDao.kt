package com.docvexa.app.data.local

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface DocvexaDao {
    // Documents
    @Query("SELECT * FROM documents ORDER BY COALESCE(lastOpenedAt, addedAt) DESC")
    fun observeAllDocuments(): Flow<List<DocumentEntity>>

    @Query("SELECT * FROM documents WHERE id = :id LIMIT 1")
    suspend fun getDocumentById(id: Long): DocumentEntity?

    @Query("SELECT * FROM documents WHERE uri = :uri LIMIT 1")
    suspend fun getDocumentByUri(uri: String): DocumentEntity?

    @Query("SELECT * FROM documents WHERE LOWER(fileName) = LOWER(:fileName) AND sizeBytes = :sizeBytes AND sizeBytes > 0 LIMIT 1")
    suspend fun getDocumentBySignature(fileName: String, sizeBytes: Long): DocumentEntity?

    @Query("SELECT * FROM documents WHERE LOWER(fileName) = LOWER(:fileName) AND LOWER(extension) = LOWER(:ext) LIMIT 1")
    suspend fun getDocumentByNameAndExt(fileName: String, ext: String): DocumentEntity?

    @Query("SELECT * FROM documents")
    suspend fun getAllDocuments(): List<DocumentEntity>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertDocument(doc: DocumentEntity): Long

    @Update
    suspend fun updateDocument(doc: DocumentEntity)

    @Delete
    suspend fun deleteDocument(doc: DocumentEntity)

    @Query("UPDATE documents SET isFavorite = :favorite WHERE id = :id")
    suspend fun setFavorite(id: Long, favorite: Boolean)

    @Query("UPDATE documents SET currentPage = :page, pageCount = :total, scrollProgress = :progress, lastOpenedAt = :ts WHERE id = :id")
    suspend fun updateProgress(id: Long, page: Int, total: Int, progress: Float, ts: Long)

    @Query("UPDATE documents SET openCount = openCount + 1, lastOpenedAt = :ts WHERE id = :id")
    suspend fun incrementOpenCount(id: Long, ts: Long)

    // Folders
    @Query("SELECT * FROM folders ORDER BY lastScannedAt DESC")
    fun observeFolders(): Flow<List<FolderEntity>>

    @Query("SELECT * FROM folders")
    suspend fun getAllFolders(): List<FolderEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFolder(folder: FolderEntity)

    @Delete
    suspend fun deleteFolder(folder: FolderEntity)

    // Bookmarks
    @Query("SELECT * FROM bookmarks WHERE documentId = :docId ORDER BY pageNumber ASC")
    fun observeBookmarksForDoc(docId: Long): Flow<List<BookmarkEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBookmark(bookmark: BookmarkEntity)

    @Delete
    suspend fun deleteBookmark(bookmark: BookmarkEntity)

    // Annotations
    @Query("SELECT * FROM annotations WHERE documentId = :docId ORDER BY createdAt ASC")
    fun observeAnnotationsForDoc(docId: Long): Flow<List<AnnotationEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAnnotation(annotation: AnnotationEntity)

    @Delete
    suspend fun deleteAnnotation(annotation: AnnotationEntity)

    // Sessions
    @Query("SELECT * FROM reading_sessions ORDER BY startedAt DESC")
    fun observeSessions(): Flow<List<ReadingSessionEntity>>

    @Insert
    suspend fun insertSession(session: ReadingSessionEntity)

    @Query("DELETE FROM reading_sessions")
    suspend fun clearSessions()

    // Collections
    @Query("SELECT * FROM collections ORDER BY name ASC")
    fun observeCollections(): Flow<List<CollectionEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCollection(collection: CollectionEntity)

    @Delete
    suspend fun deleteCollection(collection: CollectionEntity)
}
