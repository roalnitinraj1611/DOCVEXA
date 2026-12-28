package com.docvexa.app.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        DocumentEntity::class,
        FolderEntity::class,
        BookmarkEntity::class,
        AnnotationEntity::class,
        ReadingSessionEntity::class,
        CollectionEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class DocvexaDatabase : RoomDatabase() {
    abstract fun dao(): DocvexaDao

    companion object {
        @Volatile
        private var INSTANCE: DocvexaDatabase? = null

        fun getInstance(context: Context): DocvexaDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    DocvexaDatabase::class.java,
                    "docvexa.db"
                ).fallbackToDestructiveMigration().build().also { INSTANCE = it }
            }
        }
    }
}
