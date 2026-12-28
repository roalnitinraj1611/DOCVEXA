package com.docvexa.app

import android.app.Application
import android.os.Build
import com.docvexa.app.data.local.DocvexaDatabase
import com.docvexa.app.data.pdf.PdfEngine
import com.docvexa.app.data.preferences.SettingsDataStore
import com.docvexa.app.data.repository.DocvexaRepository
import com.docvexa.app.data.scanner.SafDocumentScanner
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class DocvexaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        installOfflineCrashLogger()
        runCatching {
            PDFBoxResourceLoader.init(applicationContext)
        }
    }

    private fun installOfflineCrashLogger() {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            runCatching {
                val sw = StringWriter()
                throwable.printStackTrace(PrintWriter(sw))
                val stamp = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
                val report = buildString {
                    appendLine("DOCVEXA Offline Crash Log")
                    appendLine("Time: $stamp")
                    appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL}")
                    appendLine("Android: ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})")
                    appendLine("Thread: ${thread.name}")
                    appendLine()
                    appendLine(sw.toString().take(6000))
                }
                crashLogFile(this).writeText(report, Charsets.UTF_8)
            }
            previous?.uncaughtException(thread, throwable)
        }
    }

    val database: DocvexaDatabase by lazy { DocvexaDatabase.getInstance(this) }
    val settings: SettingsDataStore by lazy { SettingsDataStore(this) }
    val pdfEngine: PdfEngine by lazy { PdfEngine(this) }
    val repository: DocvexaRepository by lazy {
        DocvexaRepository(
            dao = database.dao(),
            scanner = SafDocumentScanner(this, database.dao())
        )
    }

    companion object {
        private const val CRASH_FILE = "last_crash.txt"

        fun crashLogFile(app: Application): File = File(app.filesDir, CRASH_FILE)

        fun readLastCrash(app: Application): String? = runCatching {
            val file = crashLogFile(app)
            if (file.exists() && file.length() > 0L) file.readText(Charsets.UTF_8) else null
        }.getOrNull()

        fun clearLastCrash(app: Application) {
            runCatching { crashLogFile(app).delete() }
        }
    }
}
