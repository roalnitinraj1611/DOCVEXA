package com.docvexa.app.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.ui.unit.dp
import com.docvexa.app.ui.viewmodel.DocvexaViewModel

@Composable
fun SettingsScreen(viewModel: DocvexaViewModel) {
    val settings by viewModel.settings.collectAsState()
    val folders by viewModel.folders.collectAsState()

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
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Connected SAF Folders", style = MaterialTheme.typography.titleLarge)
                TextButton(onClick = { viewModel.rescanAll() }) { Text("Rescan All") }
            }
        }
        items(folders, key = { it.id }) { folder ->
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
        item {
            OutlinedButton(
                onClick = { viewModel.clearHistory() },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Clear Reading History")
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
