package com.docvexa.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.*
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
        enableEdgeToEdge()
        incomingUriState.value = extractViewUri(intent)
        val app = application as DocvexaApp

        setContent {
            val vm: DocvexaViewModel = viewModel(
                factory = DocvexaViewModel.Factory(app.repository, app.settings, app.pdfEngine)
            )
            val settings by vm.settings.collectAsState()
            val incomingUri by incomingUriState
            var isUnlocked by remember { mutableStateOf(false) }
            var lockError by remember { mutableStateOf<String?>(null) }

            LaunchedEffect(settings.autoRescanEnabled) {
                if (settings.autoRescanEnabled) LibraryRescanWorker.schedule(this@MainActivity)
                else LibraryRescanWorker.cancel(this@MainActivity)
            }

            fun promptUnlock() {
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
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractViewUri(intent)?.let { incomingUriState.value = it }
    }

    private fun extractViewUri(intent: Intent?): Uri? {
        if (intent?.action != Intent.ACTION_VIEW) return null
        return intent.data
    }
}
