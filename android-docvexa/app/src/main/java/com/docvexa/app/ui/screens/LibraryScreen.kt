package com.docvexa.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.docvexa.app.data.local.DocumentEntity
import com.docvexa.app.ui.viewmodel.DocvexaViewModel

private val categories = listOf("all", "pdf", "epub", "word", "excel", "ppt", "image", "text", "favorites")
private val sortModes = listOf("recent" to "Recent", "name" to "Name", "size" to "Size", "date" to "Date")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LibraryScreen(
    viewModel: DocvexaViewModel,
    onOpenDoc: (Long) -> Unit
) {
    val context = LocalContext.current
    val docs by viewModel.documents.collectAsState()
    val settings by viewModel.settings.collectAsState()
    val scanState by viewModel.scanState.collectAsState()

    var query by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("all") }
    val sortBy = settings.defaultSort
    var infoDoc by remember { mutableStateOf<DocumentEntity?>(null) }
    var renameDoc by remember { mutableStateOf<DocumentEntity?>(null) }
    var renameDraft by remember { mutableStateOf("") }
    var confirmDeleteDoc by remember { mutableStateOf<DocumentEntity?>(null) }

    val folderPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree()
    ) { uri ->
        if (uri != null) viewModel.scanFolder(uri)
    }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) viewModel.importFiles(uris)
    }

    val filtered = remember(docs, query, selectedCategory, sortBy) {
        val base = docs.filter { doc ->
            val matchCat = when (selectedCategory) {
                "all" -> true
                "favorites" -> doc.isFavorite
                else -> doc.category == selectedCategory
            }
            val matchQuery = query.isBlank() ||
                doc.title.contains(query, ignoreCase = true) ||
                doc.extension.contains(query, ignoreCase = true)
            matchCat && matchQuery
        }
        when (sortBy) {
            "name" -> base.sortedBy { it.title.lowercase() }
            "size" -> base.sortedByDescending { it.sizeBytes }
            "date" -> base.sortedByDescending { it.modifiedAt }
            else -> base.sortedByDescending { it.lastOpenedAt ?: it.addedAt }
        }
    }

    fun shareDocument(doc: DocumentEntity) {
        runCatching {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = doc.mimeType
                putExtra(Intent.EXTRA_STREAM, Uri.parse(doc.uri))
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Share ${doc.title}"))
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                Text("Library", style = MaterialTheme.typography.headlineLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    "${filtered.size} items · Local SAF storage",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { viewModel.setGridView(!settings.libraryGridView) }) {
                    Icon(
                        if (settings.libraryGridView) Icons.Rounded.ViewList else Icons.Rounded.GridView,
                        contentDescription = "Toggle layout"
                    )
                }
                OutlinedButton(
                    onClick = {
                        runCatching { folderPicker.launch(null) }
                            .onFailure {
                                viewModel.reportScanMessage(
                                    "Folder picker is unavailable on this device. Tap 'Add' to pick PDFs directly."
                                )
                            }
                    },
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp)
                ) {
                    Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Scan", maxLines = 1, softWrap = false)
                }
                Button(
                    onClick = {
                        runCatching {
                            filePicker.launch(
                                arrayOf(
                                    "application/pdf",
                                    "application/epub+zip",
                                    "text/plain",
                                    "text/csv",
                                    "image/*"
                                )
                            )
                        }.onFailure {
                            runCatching { filePicker.launch(arrayOf("*/*")) }
                                .onFailure {
                                    viewModel.reportScanMessage("No file picker app found on this device.")
                                }
                        }
                    },
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp)
                ) {
                    Icon(Icons.Rounded.NoteAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Add", maxLines = 1, softWrap = false)
                }
            }
        }

        if (scanState.isScanning) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            Text(
                "Scanning (${scanState.count}): ${scanState.lastFile}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary
            )
        } else if (scanState.message != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    scanState.message ?: "",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = { viewModel.clearScanMessage() }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Dismiss", modifier = Modifier.size(16.dp))
                }
            }
        }

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("Search title or format...") },
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            categories.forEach { cat ->
                FilterChip(
                    selected = selectedCategory == cat,
                    onClick = { selectedCategory = cat },
                    label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                )
            }
        }

        // Sort bar
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Sort:", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            sortModes.forEach { (key, label) ->
                TextButton(
                    onClick = { viewModel.setDefaultSort(key) }
                ) {
                    Text(
                        label,
                        color = if (sortBy == key) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        if (filtered.isEmpty()) {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("No documents found", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Tap Add to pick PDFs directly (works even in Downloads), or tap Scan to index a full folder via Android Storage Access Framework.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else if (settings.libraryGridView) {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 20.dp),
                modifier = Modifier.weight(1f)
            ) {
                items(filtered, key = { it.id }) { doc ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth().clickable { onOpenDoc(doc.id) }
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(doc.extension.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        if (doc.isFavorite) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                        contentDescription = "Favorite",
                                        tint = if (doc.isFavorite) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp).clickable { viewModel.toggleFavorite(doc) }
                                    )
                                    Icon(
                                        Icons.Rounded.MoreVert,
                                        contentDescription = "Options",
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp).clickable { infoDoc = doc }
                                    )
                                }
                            }
                            Text(doc.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text("${doc.pageCount}p · ${formatBytes(doc.sizeBytes)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 20.dp)
            ) {
                items(filtered, key = { it.id }) { doc ->
                    val dismissState = rememberSwipeToDismissBoxState(
                        confirmValueChange = { value ->
                            when (value) {
                                SwipeToDismissBoxValue.StartToEnd -> {
                                    viewModel.toggleFavorite(doc)
                                    false
                                }
                                SwipeToDismissBoxValue.EndToStart -> {
                                    confirmDeleteDoc = doc
                                    false
                                }
                                else -> false
                            }
                        }
                    )
                    SwipeToDismissBox(
                        state = dismissState,
                        backgroundContent = {
                            val isFav = dismissState.targetValue == SwipeToDismissBoxValue.StartToEnd
                            val isDel = dismissState.targetValue == SwipeToDismissBoxValue.EndToStart
                            val bg = when {
                                isFav -> MaterialTheme.colorScheme.secondary.copy(alpha = 0.22f)
                                isDel -> MaterialTheme.colorScheme.error.copy(alpha = 0.22f)
                                else -> Color.Transparent
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(bg)
                                    .padding(horizontal = 20.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = if (isFav) Arrangement.Start else Arrangement.End
                            ) {
                                if (isFav) {
                                    Icon(
                                        if (doc.isFavorite) Icons.Rounded.StarOutline else Icons.Rounded.Star,
                                        contentDescription = "Favorite",
                                        tint = MaterialTheme.colorScheme.secondary
                                    )
                                } else if (isDel) {
                                    Icon(
                                        Icons.Rounded.DeleteOutline,
                                        contentDescription = "Remove",
                                        tint = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    ) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            modifier = Modifier.fillMaxWidth().clickable { onOpenDoc(doc.id) }
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(doc.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        "${doc.extension.uppercase()} · ${doc.pageCount}p · ${formatBytes(doc.sizeBytes)}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(onClick = { viewModel.toggleFavorite(doc) }) {
                                    Icon(
                                        if (doc.isFavorite) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                        contentDescription = "Favorite",
                                        tint = if (doc.isFavorite) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(onClick = { infoDoc = doc }) {
                                    Icon(Icons.Rounded.MoreVert, contentDescription = "Options")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Document info & actions dialog
    infoDoc?.let { doc ->
        AlertDialog(
            onDismissRequest = { infoDoc = null },
            title = { Text(doc.title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("File: ${doc.fileName}", style = MaterialTheme.typography.bodyMedium)
                    Text("Format: ${doc.extension.uppercase()} (${doc.category})", style = MaterialTheme.typography.bodyMedium)
                    Text("Size: ${formatBytes(doc.sizeBytes)} · Pages: ${doc.pageCount}", style = MaterialTheme.typography.bodyMedium)
                    Text("Opened: ${doc.openCount} times", style = MaterialTheme.typography.bodyMedium)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val target = doc
                    infoDoc = null
                    shareDocument(target)
                }) { Text("Share") }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = {
                        renameDoc = doc
                        renameDraft = doc.title
                        infoDoc = null
                    }) { Text("Rename") }
                    TextButton(onClick = {
                        viewModel.deleteDocument(doc)
                        infoDoc = null
                    }) { Text("Remove", color = MaterialTheme.colorScheme.error) }
                }
            }
        )
    }

    renameDoc?.let { doc ->
        AlertDialog(
            onDismissRequest = { renameDoc = null },
            title = { Text("Rename Title") },
            text = {
                OutlinedTextField(
                    value = renameDraft,
                    onValueChange = { renameDraft = it },
                    singleLine = true,
                    label = { Text("Display title") }
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.renameDocument(doc, renameDraft)
                    renameDoc = null
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { renameDoc = null }) { Text("Cancel") }
            }
        )
    }

    confirmDeleteDoc?.let { doc ->
        AlertDialog(
            onDismissRequest = { confirmDeleteDoc = null },
            title = { Text("Remove from Library?") },
            text = {
                Text("\"${doc.title}\" will be removed from DOCVEXA. Your original file on the device will not be deleted.")
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.deleteDocument(doc)
                    confirmDeleteDoc = null
                }) { Text("Remove", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { confirmDeleteDoc = null }) { Text("Cancel") }
            }
        )
    }
}
