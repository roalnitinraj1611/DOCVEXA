package com.docvexa.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.docvexa.app.ui.viewmodel.DocvexaViewModel
import java.util.Calendar

@Composable
fun StatsScreen(viewModel: DocvexaViewModel) {
    val docs by viewModel.documents.collectAsState()
    val sessions by viewModel.sessions.collectAsState()
    val settings by viewModel.settings.collectAsState()

    val totalMinutes = remember(sessions) { (sessions.sumOf { it.durationSec } / 60L).toInt() }

    // Compute real last-7-days minutes array using midnight-normalized timestamps (year-boundary safe)
    val weeklyMinutes = remember(sessions) {
        val bins = IntArray(7)
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val todayStartMs = cal.timeInMillis
        val dayMs = 86_400_000L
        sessions.forEach { s ->
            cal.timeInMillis = s.startedAt
            cal.set(Calendar.HOUR_OF_DAY, 0)
            cal.set(Calendar.MINUTE, 0)
            cal.set(Calendar.SECOND, 0)
            cal.set(Calendar.MILLISECOND, 0)
            val diffDays = ((todayStartMs - cal.timeInMillis + 43_200_000L) / dayMs).toInt()
            if (diffDays in 0..6) {
                bins[6 - diffDays] += (s.durationSec / 60L).toInt()
            }
        }
        bins.toList()
    }
    val todayMinutes = weeklyMinutes.lastOrNull() ?: 0
    val goalPct = (todayMinutes.toFloat() / settings.dailyGoalMinutes.coerceAtLeast(1)).coerceIn(0f, 1f)

    val barColor = MaterialTheme.colorScheme.primary
    val trackColor = MaterialTheme.colorScheme.surfaceVariant

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text("Reading Stats", style = MaterialTheme.typography.headlineLarge)
        }
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Today: $todayMinutes min · Total: $totalMinutes min", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("$totalMinutes min", style = MaterialTheme.typography.headlineLarge)
                    LinearProgressIndicator(progress = { goalPct }, modifier = Modifier.fillMaxWidth())
                    Text(
                        "${docs.size} documents · ${sessions.size} recorded sessions · Daily goal ${todayMinutes}/${settings.dailyGoalMinutes}m",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Native Compose Canvas 7-day reading bar chart
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Last 7 Days", style = MaterialTheme.typography.titleLarge)
                    Canvas(modifier = Modifier.fillMaxWidth().height(150.dp)) {
                        val maxVal = (weeklyMinutes.maxOrNull() ?: 1).coerceAtLeast(10)
                        val slot = size.width / 7f
                        val barW = slot * 0.52f
                        weeklyMinutes.forEachIndexed { idx, value ->
                            val x = idx * slot + (slot - barW) / 2f
                            drawRoundRect(
                                color = trackColor,
                                topLeft = Offset(x, 0f),
                                size = Size(barW, size.height),
                                cornerRadius = CornerRadius(12f, 12f)
                            )
                            val h = (value.toFloat() / maxVal) * size.height
                            if (h > 0f) {
                                drawRoundRect(
                                    color = barColor,
                                    topLeft = Offset(x, size.height - h),
                                    size = Size(barW, h),
                                    cornerRadius = CornerRadius(12f, 12f)
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            Text("Recent Sessions", style = MaterialTheme.typography.titleLarge)
        }
        items(sessions.take(15), key = { it.id }) { s ->
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(Modifier.padding(14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(
                        s.documentTitle,
                        modifier = Modifier.weight(1f).padding(end = 8.dp),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text("${s.durationSec}s", color = MaterialTheme.colorScheme.primary)
                }
            }
        }
    }
}
