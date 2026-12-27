# DOCVEXA — Native Android Project (Kotlin + Jetpack Compose)

Offline-first, standalone Android Document Reader & Manager built with **Kotlin, Jetpack Compose, Material 3, Room, DataStore, WorkManager, Storage Access Framework (SAF), BiometricPrompt, and native Android `PdfRenderer` / `PdfDocument`**.

- **Internet permission:** None (100% Offline-First)
- **Cloud / Login / AI / Paid SDKs:** None
- **Package Name:** `com.docvexa.app` (editable in `app/build.gradle.kts`)
- **Theme:** Midnight Black (`#0B0E0D`), Emerald (`#10B981`), Charcoal (`#121715`), Champagne Gold (`#C9A96E`) + Global Dark / Light mode switch.

---

## Architecture Overview

```text
android-docvexa/app/src/main/java/com/docvexa/app/
├── DocvexaApp.kt                     # App singleton wiring Room, DataStore, SAF & PdfEngine
├── MainActivity.kt                   # FragmentActivity with Onboarding, Biometric Lock & WorkManager
├── security/
│   └── BiometricLockManager.kt       # Real AndroidX BiometricPrompt + Device Credential fallback
├── work/
│   └── LibraryRescanWorker.kt        # Battery-safe 6-hour WorkManager SAF rescan job
├── data/
│   ├── local/
│   │   ├── Entities.kt               # Document, Folder, Bookmark, Annotation, Session, Collection
│   │   ├── DocvexaDao.kt             # Reactive Flow queries & safe updates
│   │   └── DocvexaDatabase.kt        # Room database singleton
│   ├── preferences/
│   │   └── SettingsDataStore.kt      # Theme, sort, paper tone, goal, onboarding, lock, grid toggle
│   ├── scanner/
│   │   └── SafDocumentScanner.kt     # Persisted SAF tree walker & duplicate URI detector
│   ├── pdf/
│   │   └── PdfEngine.kt              # PdfRenderer + PdfDocument + PdfBox-Android (12 offline tools)
│   └── repository/
│       └── DocvexaRepository.kt      # Clean Architecture repository layer
└── ui/
    ├── theme/Theme.kt                # Material 3 Dark/Light theme tokens
    ├── viewmodel/DocvexaViewModel.kt # StateFlow MVVM controller
    ├── navigation/DocvexaNav.kt      # Bottom Nav (Home, Library, Tools, Stats, Settings) + Reader
    └── screens/
        ├── OnboardingScreen.kt       # Clear offline privacy & SAF permission intro
        ├── LockScreen.kt             # Biometric / PIN unlock gate
        ├── HomeScreen.kt             # Live DB summary, Continue Reading, Recent items
        ├── LibraryScreen.kt          # Grid/List, Sort, Search, Category tabs, Rename/Share/Info
        ├── PdfReaderScreen.kt        # PDF + Canvas Pen/Highlighter + Export + TXT/MD/CSV/Image viewer
        ├── ToolsScreen.kt            # 12 real PDF tools (incl. Sign PDF & PDF to Text) + share
        ├── StatsScreen.kt            # Native Canvas 7-day bar chart + session history
        └── SettingsScreen.kt         # Theme, Biometric lock, Auto-rescan, Goal slider, Folders
```

---

## Included Real Offline Features

1. **Onboarding & Privacy Explanation** — First-launch guide explaining offline-first design and SAF folder access.
2. **Automatic SAF Folder Scanner + Background Rescan** — Persists folder URI permissions across restarts, skips duplicates, and schedules periodic 6-hour battery-safe rescans via WorkManager.
3. **Advanced PDF Reader + Annotations** — Native `PdfRenderer` with **Vertical scroll (`LazyColumn`) & Horizontal swipe (`HorizontalPager`)**, **PDF Read Aloud (`PdfBox-Android` + `TextToSpeech`)**, tap-to-hide immersive mode, **2dp progress bar**, **Keep Screen On**, **Portrait/Landscape rotation lock**, bookmarks, **non-destructive Pen & Highlighter overlay**, and explicit **Export Annotated Copy** flattening.
4. **Native Text / CSV / Markdown / Image Reader** — Opens `.txt`, `.md`, `.csv`, `.png`, `.jpg`, `.webp` directly with font-size / zoom controls and **offline Android `TextToSpeech` Read Aloud**.
5. **12 Offline PDF Studio Tools** — Merge PDFs, Split PDF, Extract Page Range (`1, 3-5`), Compress PDF, Rotate (+90°), Stamp Watermark, Images to PDF (**with Magic B&W scan filter**), Page Numbers, Grayscale (Ink Saver), 2-Up Handout Print, **Sign PDF** (hand-drawn signature pad), and **PDF to Text (.txt)** via Apache-2.0 `PdfBox-Android`.
6. **Biometric App Lock** — Optional fingerprint / face / device PIN protection on launch.
7. **Reading Statistics** — Real Room-backed session tracking with a custom Compose `Canvas` 7-day bar chart and adjustable daily focus goal.

---

## How to Build APK (Android Studio)

1. Open **Android Studio** (Ladybug / Meerkat or newer).
2. Choose **Open** → select this `android-docvexa/` folder.
3. Wait for Gradle sync (JDK 17, `compileSdk 35`, `minSdk 26`).
4. Build APK or Bundle:
   - **Android Studio UI:** `Build → Build Bundle(s) / APK(s) → Build APK(s)`
   - **Command Line:**
     ```bash
     ./gradlew assembleDebug
     ./gradlew bundleRelease
     ```

## Clear Format Compatibility Notes

- **PDF / TXT / MD / CSV / Images:** Built-in native offline rendering implemented.
- **EPUB / DOCX / PPTX:** Schema and library entries supported; plug in **Readium Kotlin Toolkit** (for EPUB) and a license-checked Office parser (for DOCX/XLSX/PPTX) if you need full native binary rendering on Android.
