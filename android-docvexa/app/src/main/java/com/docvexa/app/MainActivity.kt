package com.docvexa.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import com.docvexa.app.security.BiometricLockManager
import com.docvexa.app.ui.navigation.DocvexaNavHost
import com.docvexa.app.ui.screens.LockScreen
import com.docvexa.app.ui.screens.OnboardingScreen
import com.docvexa.app.ui.theme.DocvexaTheme
import com.docvexa.app.ui.viewmodel.DocvexaViewModel
import com.docvexa.app.work.LibraryRescanWorker

class MainActivity : FragmentActivity() {
    private var incomingUriState = mutableStateOf<Uri?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runCatching { enableEdgeToEdge() }
        incomingUriState.value = extractViewUri(intent)
        val app = application as DocvexaApp
        val previousCrash = DocvexaApp.readLastCrash(app)

        setContent {
            val vm: DocvexaViewModel = viewModel(
                factory = DocvexaViewModel.Factory(app.repository, app.settings, app.pdfEngine)
            )
            val settings by vm.settings.collectAsState()
            val incomingUri by incomingUriState
            var isUnlocked by rememberSaveable { mutableStateOf(false) }
            var lockError by remember { mutableStateOf<String?>(null) }
            var crashReport by remember { mutableStateOf(previousCrash) }

            LaunchedEffect(settings.autoRescanEnabled) {
                runCatching {
                    if (settings.autoRescanEnabled) LibraryRescanWorker.schedule(this@MainActivity)
                    else LibraryRescanWorker.cancel(this@MainActivity)
                }
            }

            fun promptUnlock() {
                runCatching {
                    if (!BiometricLockManager.canAuthenticate(this@MainActivity)) {
                        isUnlocked = true
                        return
                    }
                    BiometricLockManager.authenticate(
                        activity = this@MainActivity,
                        onSuccess = {
                            lockError = null
                            isUnlocked = true
                        },
                        onError = { msg -> lockError = msg }
                    )
                }.onFailure { err ->
                    lockError = err.localizedMessage ?: "Authentication unavailable"
                    isUnlocked = true
                }
            }

            DocvexaTheme(darkTheme = settings.isDarkTheme) {
                when {
                    !settings.onboardingCompleted -> {
                        OnboardingScreen(onContinue = { vm.completeOnboarding() })
                    }
                    settings.appLockEnabled && !isUnlocked -> {
                        LockScreen(errorText = lockError, onUnlockClick = ::promptUnlock)
                    }
                    else -> {
                        DocvexaNavHost(
                            viewModel = vm,
                            incomingUri = incomingUri,
                            onIncomingUriConsumed = { incomingUriState.value = null }
                        )
                    }
                }

                crashReport?.let { log ->
                    AlertDialog(
                        onDismissRequest = {
                            DocvexaApp.clearLastCrash(app)
                            crashReport = null
                        },
                        title = { Text("Previous Crash Log (Offline)") },
                        text = {
                            Text(
                                text = log,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState())
                            )
                        },
                        confirmButton = {
                            TextButton(onClick = {
                                runCatching {
                                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    cm?.setPrimaryClip(ClipData.newPlainText("DOCVEXA Crash Log", log))
                                }
                                DocvexaApp.clearLastCrash(app)
                                crashReport = null
                            }) { Text("Copy & Close") }
                        },
                        dismissButton = {
                            TextButton(onClick = {
                                DocvexaApp.clearLastCrash(app)
                                crashReport = null
                            }) { Text("Dismiss") }
                        }
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractViewUri(intent)?.let { incomingUriState.value = it }
    }

    private fun extractViewUri(intent: Intent?): Uri? {
        return runCatching {
            if (intent?.action != Intent.ACTION_VIEW) null else intent.data
        }.getOrNull()
    }
}
