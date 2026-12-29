package com.docvexa.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.docvexa.app.ui.viewmodel.DocvexaViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(viewModel: DocvexaViewModel) {
    val settings by viewModel.settings.collectAsState()
    val folders by viewModel.folders.collectAsState()
    val scanState by viewModel.scanState.collectAsState()

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { Text("Settings", style = MaterialTheme.typography.headlineLarge) }

        item {
            ToggleCard(
                title = "Dark Theme",
                subtitle = "Midnight Black, Emerald & Champagne Gold",
                checked = settings.isDarkTheme,
                onChange = { viewModel.setDarkTheme(it) }
            )
        }
        item {
            ToggleCard(
                title = "Biometric App Lock",
                subtitle = "Require fingerprint, face, or device PIN on launch",
                checked = settings.appLockEnabled,
                onChange = { viewModel.setAppLockEnabled(it) }
            )
        }
        item {
            ToggleCard(
                title = "Background Folder Rescan",
                subtitle = "Check SAF folders every 6 hours via WorkManager",
                checked = settings.autoRescanEnabled,
                onChange = { viewModel.setAutoRescanEnabled(it) }
            )
        }

        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Daily Reading Goal: ${settings.dailyGoalMinutes} min", style = MaterialTheme.typography.titleMedium)
                    Slider(
                        value = settings.dailyGoalMinutes.toFloat(),
                        onValueChange = { viewModel.setDailyGoal(it.toInt()) },
                        valueRange = 5f..180f
                    )
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Connected SAF Folders", style = MaterialTheme.typography.titleLarge)
                    TextButton(enabled = !scanState.isScanning, onClick = { viewModel.rescanAll() }) {
                        Text(if (scanState.isScanning) "Scanning…" else "Rescan All")
                    }
                }
                if (scanState.isScanning) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                } else if (scanState.message != null) {
                    Text(
                        scanState.message ?: "",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
        items(folders, key = { it.id }) { folder ->
            val dismissState = rememberSwipeToDismissBoxState(
                confirmValueChange = { value ->
                    if (value == SwipeToDismissBoxValue.EndToStart) {
                        viewModel.deleteFolder(folder)
                        true
                    } else false
                }
            )
            SwipeToDismissBox(
                state = dismissState,
                enableDismissFromStartToEnd = false,
                backgroundContent = {
                    val isDel = dismissState.targetValue == SwipeToDismissBoxValue.EndToStart
                    Row(
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (isDel) MaterialTheme.colorScheme.error.copy(alpha = 0.22f) else Color.Transparent)
                            .padding(horizontal = 20.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.End
                    ) {
                        if (isDel) {
                            Icon(
                                Icons.Rounded.DeleteOutline,
                                contentDescription = "Forget folder",
                                tint = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            ) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(Modifier.padding(14.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(folder.displayName, style = MaterialTheme.typography.titleMedium)
                            Text("${folder.discoveredCount} files discovered", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        IconButton(onClick = { viewModel.deleteFolder(folder) }) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Forget folder")
                        }
                    }
                }
            }
        }
        item {
            var confirmClearHistory by remember { mutableStateOf(false) }
            OutlinedButton(
                onClick = { confirmClearHistory = true },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Clear Reading History")
            }
            if (confirmClearHistory) {
                AlertDialog(
                    onDismissRequest = { confirmClearHistory = false },
                    title = { Text("Clear Reading History?") },
                    text = { Text("All locally recorded reading sessions and stats will be cleared.") },
                    confirmButton = {
                        TextButton(onClick = {
                            viewModel.clearHistory()
                            confirmClearHistory = false
                        }) { Text("Clear", color = MaterialTheme.colorScheme.error) }
                    },
                    dismissButton = {
                        TextButton(onClick = { confirmClearHistory = false }) { Text("Cancel") }
                    }
                )
            }
        }
        item {
            var showLicenses by remember { mutableStateOf(false) }
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("DOCVEXA — v1.0.0 (Offline Edition)", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Zero internet permission · No ads · No login · No analytics. All documents, annotations, and statistics stay strictly on your device.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    TextButton(onClick = { showLicenses = true }, contentPadding = PaddingValues(0.dp)) {
                        Text("Open-Source Licenses & Privacy Notice")
                    }
                }
            }
            if (showLicenses) {
                AlertDialog(
                    onDismissRequest = { showLicenses = false },
                    title = { Text("Privacy & Open-Source Licenses") },
                    text = {
                        Text(
                            "Privacy: DOCVEXA operates completely offline without the INTERNET permission. Files are accessed only through folders or files you explicitly pick via Android Storage Access Framework (SAF).\n\n" +
                                "Open-Source Libraries (Apache 2.0):\n" +
                                "• Jetpack Compose & Material 3 (AndroidX)\n" +
                                "• Room, DataStore, WorkManager, Biometric\n" +
                                "• PdfBox-Android by Tom Roush (com.tom-roush:pdfbox-android 2.0.27.0)\n" +
                                "• Kotlin Coroutines",
                            style = MaterialTheme.typography.bodySmall
                        )
                    },
                    confirmButton = {
                        TextButton(onClick = { showLicenses = false }) { Text("Close") }
                    }
                )
            }
        }
    }
}

@Composable
private fun ToggleCard(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            Modifier.padding(18.dp).fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(checked = checked, onCheckedChange = onChange)
        }
    }
}
