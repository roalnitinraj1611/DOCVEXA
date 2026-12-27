# Privacy Policy — DOCVEXA

**Effective Date:** December 27, 2026  
**Application:** DOCVEXA (`com.docvexa.app`)  
**Developer Contact:** Replace with your public support email before publishing.

---

## 1. Offline-First & Zero Data Collection

DOCVEXA is an offline-first document reader and PDF manager. **The app does not request the Android `INTERNET` permission** and cannot send your files, reading history, notes, bookmarks, or personal data to any server.

- **No accounts or logins** are required.
- **No analytics, crash trackers, or advertising SDKs** are included.
- **No cloud uploads or AI processing** occur anywhere in the app.

## 2. How Documents Are Accessed

DOCVEXA uses the standard **Android Storage Access Framework (SAF)** so you explicitly choose which folders or files the app may open. Access permissions remain persisted strictly on your device and can be revoked at any time inside **Settings → Connected SAF Folders** or Android system settings.

## 3. Local Storage & Backups

Bookmarks, reading statistics, folder references, and preferences are stored locally inside Room Database and DataStore on your device. Cloud backup and device-transfer extraction of app databases and temporary export caches are disabled (`android:allowBackup="false"` and explicit `data_extraction_rules.xml`).

## 4. Document Processing & Exports

PDF edits (merge, split, compress, rotate, watermark, page numbers, grayscale, 2-up handout, signature stamping, annotation flattening, and text extraction) run locally on your device using Android `PdfRenderer`, `PdfDocument`, and Apache-2.0 `PdfBox-Android`. Original files are never silently overwritten. Temporary exports are shared only when you explicitly pick a destination via the Android share sheet.

## 5. Optional Biometric Lock

If enabled in Settings, DOCVEXA uses Android's built-in `BiometricPrompt` API. Fingerprint, face, and PIN credentials are verified exclusively by the Android OS — DOCVEXA never reads or stores biometric data.

## 6. Children's Privacy

Because DOCVEXA collects no data and displays no ads, it does not knowingly collect personal information from anyone, including children under 13.

## 7. Deleting Your Data

You can clear reading history or remove connected folders directly in Settings, or clear app storage / uninstall the app from Android settings to remove all local app data.

## 8. Changes to This Policy

Any future updates will be reflected in this document alongside the updated effective date.

> **Play Console Note:** Host this Privacy Policy on a public HTTPS webpage (e.g., GitHub Pages or your website) and paste that URL into **Google Play Console → Policy → App content → Privacy policy**.
