package com.docvexa.app

import android.app.Application
import com.docvexa.app.data.local.DocvexaDatabase
import com.docvexa.app.data.pdf.PdfEngine
import com.docvexa.app.data.preferences.SettingsDataStore
import com.docvexa.app.data.repository.DocvexaRepository
import com.docvexa.app.data.scanner.SafDocumentScanner
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader

class DocvexaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        PDFBoxResourceLoader.init(applicationContext)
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
}
