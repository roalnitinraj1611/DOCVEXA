# Google Play Console — Data Safety & App Content Answers

Use these exact answers when filling out **App content** in Google Play Console for `com.docvexa.app`.

---

## Data Safety Form

1. **Does your app collect or share any of the required user data types?**  
   → **No** (The app has zero `INTERNET` permission, zero analytics, zero ads, and zero cloud SDKs.)
2. **Is all of the user data collected by your app encrypted in transit?**  
   → Not applicable (No data leaves the device.)
3. **Do you provide a way for users to request that their data is deleted?**  
   → Not applicable (No off-device data is collected; users can clear local history in Settings or uninstall.)

## App Access

- **All functionality is available without special access** → **Yes** (No login, no paywall, no subscription required.)

## Ads

- **Does your app contain ads?** → **No**

## Permissions / Policy Declarations

- **All files access (`MANAGE_EXTERNAL_STORAGE`):** **Not used.** DOCVEXA uses Android Storage Access Framework (SAF), so you do **not** need to submit an All Files Access declaration form.
- **Photos / Videos (`READ_MEDIA_IMAGES`):** **Not used.** Images are selected on demand via the system document picker.
- **Biometric (`USE_BIOMETRIC`):** Used solely for optional local app lock via AndroidX `BiometricPrompt`.

## Target Audience & Content Rating

- **Target age group:** 13+ / All ages (productivity utility, no user-generated public feeds, no purchases, no ads).
- **Content rating questionnaire:** Utility / Productivity app with no violence, mature content, social sharing servers, or location tracking → expected rating: **Everyone / PEGI 3**.
