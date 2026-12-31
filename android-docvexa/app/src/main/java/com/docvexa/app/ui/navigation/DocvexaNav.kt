package com.docvexa.app.ui.navigation

import android.net.Uri
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavType
import androidx.navigation.compose.*
import androidx.navigation.navArgument
import com.docvexa.app.ui.screens.*
import com.docvexa.app.ui.viewmodel.DocvexaViewModel
import kotlinx.coroutines.launch

sealed class DocvexaRoute(val route: String, val label: String, val icon: ImageVector) {
    data object Main : DocvexaRoute("main", "Home", Icons.Rounded.Home)
    data object Home : DocvexaRoute("home", "Home", Icons.Rounded.Home)
    data object Library : DocvexaRoute("library", "Library", Icons.Rounded.MenuBook)
    data object Tools : DocvexaRoute("tools", "Tools", Icons.Rounded.Build)
    data object Stats : DocvexaRoute("stats", "Stats", Icons.Rounded.BarChart)
    data object Settings : DocvexaRoute("settings", "Settings", Icons.Rounded.Settings)
    data object Reader : DocvexaRoute("reader/{docId}", "Reader", Icons.Rounded.Description) {
        fun path(docId: Long) = "reader/$docId"
    }
}

private val bottomTabs = listOf(
    DocvexaRoute.Home,
    DocvexaRoute.Library,
    DocvexaRoute.Tools,
    DocvexaRoute.Stats,
    DocvexaRoute.Settings
)

@Composable
fun DocvexaNavHost(
    viewModel: DocvexaViewModel,
    incomingUri: Uri? = null,
    onIncomingUriConsumed: () -> Unit = {}
) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route
    val showBottomBar = currentRoute != DocvexaRoute.Reader.route
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { bottomTabs.size })
    val scope = rememberCoroutineScope()

    fun openReader(docId: Long, replaceCurrent: Boolean = false) {
        viewModel.markOpened(docId)
        runCatching {
            navController.navigate(DocvexaRoute.Reader.path(docId)) {
                if (replaceCurrent) {
                    popUpTo(DocvexaRoute.Main.route) { inclusive = false }
                }
                launchSingleTop = true
            }
        }
    }

    LaunchedEffect(incomingUri) {
        val target = incomingUri ?: return@LaunchedEffect
        viewModel.openExternalUri(target) { docId ->
            openReader(docId)
        }
        onIncomingUriConsumed()
    }

    Scaffold(
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                    bottomTabs.forEachIndexed { index, tab ->
                        val selected = pagerState.currentPage == index
                        NavigationBarItem(
                            selected = selected,
                            onClick = {
                                scope.launch { runCatching { pagerState.animateScrollToPage(index) } }
                            },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = { Text(tab.label, maxLines = 1, softWrap = false) }
                        )
                    }
                }
            }
        }
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = DocvexaRoute.Main.route,
            modifier = if (showBottomBar) Modifier.padding(padding) else Modifier
        ) {
            composable(DocvexaRoute.Main.route) {
                HorizontalPager(
                    state = pagerState,
                    userScrollEnabled = false,
                    modifier = Modifier.fillMaxSize(),
                    beyondViewportPageCount = 1
                ) { page ->
                    when (bottomTabs[page]) {
                        DocvexaRoute.Home -> HomeScreen(
                            viewModel = viewModel,
                            onOpenDoc = { id -> openReader(id) },
                            onGoLibrary = { scope.launch { runCatching { pagerState.animateScrollToPage(1) } } },
                            onGoTools = { scope.launch { runCatching { pagerState.animateScrollToPage(2) } } }
                        )
                        DocvexaRoute.Library -> LibraryScreen(
                            viewModel = viewModel,
                            onOpenDoc = { id -> openReader(id) }
                        )
                        DocvexaRoute.Tools -> ToolsScreen(viewModel = viewModel)
                        DocvexaRoute.Stats -> StatsScreen(viewModel = viewModel)
                        DocvexaRoute.Settings -> SettingsScreen(viewModel = viewModel)
                        else -> Unit
                    }
                }
            }
            composable(
                route = DocvexaRoute.Reader.route,
                arguments = listOf(navArgument("docId") { type = NavType.LongType })
            ) { entry ->
                val docId = entry.arguments?.getLong("docId") ?: 0L
                PdfReaderScreen(
                    docId = docId,
                    viewModel = viewModel,
                    onBack = {
                        if (navController.previousBackStackEntry != null) {
                            runCatching { navController.popBackStack() }
                        }
                    },
                    onOpenDoc = { nextId -> openReader(nextId, replaceCurrent = true) }
                )
            }
        }
    }
}
