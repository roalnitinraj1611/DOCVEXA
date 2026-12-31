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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.docvexa.app.data.local.FolderEntity
import com.docvexa.app.ui.viewmodel.DocvexaViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(viewModel: DocvexaViewModel) {
    val settings by viewModel.settings.collectAsState()
    val folders by viewModel.folders.collectAsState()
    val scanState by viewModel.scanState.collectAsState()

    var folderToForget by remember { mutableStateOf<FolderEntity?>(null) }
    var confirmClearHistory by remember { mutableStateOf(false) }
    var showLicenses by remember { mutableStateOf(false) }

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
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column {
                        Text("Reader Paper Mode", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "Default background tone when opening PDFs & documents",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        val modes = listOf("light" to "Light", "sepia" to "Sepia", "dark" to "Dark")
                        modes.forEach { (key, label) ->
                            FilterChip(
                                selected = settings.readerPaperMode == key,
                                onClick = { viewModel.setReaderPaper(key) },
                                label = { Text(label, maxLines = 1, softWrap = false) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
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
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "Connected SAF Folders",
                        style = MaterialTheme.typography.titleLarge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(enabled = !scanState.isScanning, onClick = { viewModel.rescanAll() }) {
                        Text(if (scanState.isScanning) "Scanning…" else "Rescan All", maxLines = 1, softWrap = false)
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
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    Modifier.padding(horizontal = 14.dp, vertical = 12.dp).fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f).padding(end = 8.dp)) {
                        Text(
                            folder.displayName,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            "${folder.discoveredCount} files discovered",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = { folderToForget = folder }) {
                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Forget folder")
                    }
                }
            }
        }

        item {
            OutlinedButton(
                onClick = { confirmClearHistory = true },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            ) {
                Text("Clear Reading History")
            }
        }

        item {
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
        }
    }

    folderToForget?.let { folder ->
        AlertDialog(
            onDismissRequest = { folderToForget = null },
            title = { Text("Forget Folder?") },
            text = {
                Text("\"${folder.displayName}\" will be removed from automatic rescanning. Your files remain safely on your device.")
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.deleteFolder(folder)
                    folderToForget = null
                }) { Text("Forget", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { folderToForget = null }) { Text("Cancel") }
            }
        )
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
