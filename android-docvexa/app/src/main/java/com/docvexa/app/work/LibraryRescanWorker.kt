package com.docvexa.app.work

import android.content.Context
import android.net.Uri
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.docvexa.app.data.local.DocvexaDatabase
import com.docvexa.app.data.scanner.SafDocumentScanner
import java.util.concurrent.TimeUnit

/**
 * Battery-friendly offline WorkManager job that periodically rescans
 * user-selected Storage Access Framework folders for new documents.
 */
class LibraryRescanWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return runCatching {
            val dao = DocvexaDatabase.getInstance(applicationContext).dao()
            val scanner = SafDocumentScanner(applicationContext, dao)
            val folders = dao.getAllFolders()
            for (folder in folders) {
                runCatching {
                    scanner.scanFolder(Uri.parse(folder.treeUri))
                }
            }
            Result.success()
        }.getOrElse {
            Result.retry()
        }
    }

    companion object {
        private const val WORK_NAME = "docvexa_periodic_saf_rescan"

        fun schedule(context: Context) {
            runCatching {
                val constraints = Constraints.Builder()
                    .setRequiresBatteryNotLow(true)
                    .build()

                val request = PeriodicWorkRequestBuilder<LibraryRescanWorker>(6, TimeUnit.HOURS)
                    .setConstraints(constraints)
                    .build()

                WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
                )
            }
        }

        fun cancel(context: Context) {
            runCatching {
                WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            }
        }
    }
}
