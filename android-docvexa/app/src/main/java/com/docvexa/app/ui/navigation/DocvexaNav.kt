package com.docvexa.app.ui.navigation

import androidx.compose.foundation.layout.padding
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

sealed class DocvexaRoute(val route: String, val label: String, val icon: ImageVector) {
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
fun DocvexaNavHost(viewModel: DocvexaViewModel) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route
    val showBottomBar = currentRoute != DocvexaRoute.Reader.route

    Scaffold(
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                    bottomTabs.forEach { tab ->
                        val selected = currentRoute == tab.route
                        NavigationBarItem(
                            selected = selected,
                            onClick = {
                                navController.navigate(tab.route) {
                                    popUpTo(DocvexaRoute.Home.route) { saveState = true }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = { Text(tab.label) }
                        )
                    }
                }
            }
        }
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = DocvexaRoute.Home.route,
            modifier = Modifier.padding(padding)
        ) {
            composable(DocvexaRoute.Home.route) {
                HomeScreen(
                    viewModel = viewModel,
                    onOpenDoc = { id ->
                        viewModel.markOpened(id)
                        navController.navigate(DocvexaRoute.Reader.path(id))
                    },
                    onGoLibrary = { navController.navigate(DocvexaRoute.Library.route) },
                    onGoTools = { navController.navigate(DocvexaRoute.Tools.route) }
                )
            }
            composable(DocvexaRoute.Library.route) {
                LibraryScreen(
                    viewModel = viewModel,
                    onOpenDoc = { id ->
                        viewModel.markOpened(id)
                        navController.navigate(DocvexaRoute.Reader.path(id))
                    }
                )
            }
            composable(DocvexaRoute.Tools.route) {
                ToolsScreen(viewModel = viewModel)
            }
            composable(DocvexaRoute.Stats.route) {
                StatsScreen(viewModel = viewModel)
            }
            composable(DocvexaRoute.Settings.route) {
                SettingsScreen(viewModel = viewModel)
            }
            composable(
                route = DocvexaRoute.Reader.route,
                arguments = listOf(navArgument("docId") { type = NavType.LongType })
            ) { entry ->
                val docId = entry.arguments?.getLong("docId") ?: 0L
                PdfReaderScreen(
                    docId = docId,
                    viewModel = viewModel,
                    onBack = { navController.popBackStack() }
                )
            }
        }
    }
}
