# Keep Room entities, DAOs & generated implementations
-keep class com.docvexa.app.data.local.** { *; }
-keep class androidx.room.** { *; }
-dontwarn org.slf4j.**

# Keep WorkManager workers & reflection constructors
-keep class com.docvexa.app.work.** { *; }
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class androidx.work.** { *; }

# Keep DataStore preferences & Navigation classes
-keep class com.docvexa.app.data.preferences.** { *; }
-keep class androidx.datastore.** { *; }
-keep class androidx.navigation.** { *; }
-keep class androidx.biometric.** { *; }

# PdfBox-Android, FontBox & Harmony (offline PDF text extraction)
-keep class com.tom_roush.pdfbox.** { *; }
-keep class com.tom_roush.fontbox.** { *; }
-keep class com.tom_roush.harmony.** { *; }
-dontwarn com.tom_roush.pdfbox.**
-dontwarn com.tom_roush.fontbox.**
-dontwarn com.tom_roush.harmony.**
-dontwarn org.apache.fontbox.**
-dontwarn org.bouncycastle.**
-dontwarn java.awt.**
-dontwarn javax.imageio.**
-dontwarn java.nio.file.**

# Preserve Kotlin metadata, ViewModels, and readable line numbers for offline crash logs
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-keep class kotlin.Metadata { *; }
-keep class com.docvexa.app.ui.viewmodel.** { *; }
-keep class com.docvexa.app.DocvexaApp { *; }
-keep class com.docvexa.app.MainActivity { *; }

