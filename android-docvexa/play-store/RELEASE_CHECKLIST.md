# Google Play Store Release Checklist — DOCVEXA

Complete these steps on your computer with **Android Studio** to publish `com.docvexa.app`.

---

## 1. Create Your Upload Keystore (One Time)
Run inside the `android-docvexa/` folder:
```bash
keytool -genkey -v -keystore docvexa-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias docvexa-upload
```
Copy `keystore.properties.example` to `keystore.properties` and fill in your real passwords.  
**Back up `docvexa-upload.jks` safely** — never commit it to Git (already listed in `.gitignore`).

## 2. Change Package Name (Optional)
If `com.docvexa.app` is already taken on Play Console, update `applicationId` in `app/build.gradle.kts` to your unique reverse-domain ID (for example `com.yourname.docvexa`).

## 3. Build Signed Release App Bundle (`.aab`)
Open `android-docvexa/` in **Android Studio** → wait for Gradle sync → run:
```bash
./gradlew bundleRelease
```
Your Play-ready bundle is created at:
```text
android-docvexa/app/build/outputs/bundle/release/app-release.aab
```
*(Or in Android Studio UI: `Build → Generate Signed App Bundle or APK → Android App Bundle`.)*

## 4. Test Release Build on a Real Phone
Before uploading, install the release APK (`./gradlew assembleRelease`) on at least one physical Android phone and verify:
- Opening a PDF from file manager / WhatsApp
- Vertical scroll & Horizontal swipe + tap-to-hide clean reading mode
- Keep Screen On & Portrait/Landscape rotation lock
- SAF folder scan, Rename, Share, Delete safety
- PDF tools (Merge, Split, Compress, Sign PDF, Magic B&W Scan, PDF to Text)
- Read Aloud (TTS) & Biometric Lock (if enabled)
- R8/ProGuard minified release runs with zero crashes (especially PdfBox-Android text extraction!)

## 5. Upload to Google Play Console
1. Host `play-store/PRIVACY_POLICY.md` on a public HTTPS URL (e.g. GitHub Pages).
2. Create the app in **Google Play Console** (`App name: DOCVEXA`, `Default language`, `App`, `Free`).
3. Fill **App content** using `play-store/DATA_SAFETY_GUIDE.md` + paste your Privacy Policy URL.
4. Fill **Store listing** using `play-store/STORE_LISTING.md` and upload icon (`512×512`), feature graphic (`1024×500`), and phone screenshots.
5. Upload `app-release.aab` to **Internal testing** first.
6. *(New personal developer accounts created after Nov 2023 must run a **Closed test with 12 testers opted in for 14 continuous days** before applying for Production access.)*
7. Once verified, roll out to **Production**!
