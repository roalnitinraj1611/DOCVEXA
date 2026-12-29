package com.docvexa.app.data.preferences

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import java.io.IOException

private val Context.dataStore by preferencesDataStore(name = "docvexa_settings")

data class UserSettings(
    val isDarkTheme: Boolean = true,
    val readerPaperMode: String = "light", // dark, sepia, light
    val defaultSort: String = "recent", // recent, name, date, size
    val dailyGoalMinutes: Int = 30,
    val onboardingCompleted: Boolean = false,
    val appLockEnabled: Boolean = false,
    val autoRescanEnabled: Boolean = true,
    val libraryGridView: Boolean = false
)

class SettingsDataStore(private val context: Context) {
    private object Keys {
        val DARK_THEME = booleanPreferencesKey("dark_theme")
        val READER_PAPER = stringPreferencesKey("reader_paper")
        val DEFAULT_SORT = stringPreferencesKey("default_sort")
        val DAILY_GOAL = intPreferencesKey("daily_goal_minutes")
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_completed")
        val APP_LOCK = booleanPreferencesKey("app_lock_enabled")
        val AUTO_RESCAN = booleanPreferencesKey("auto_rescan_enabled")
        val GRID_VIEW = booleanPreferencesKey("library_grid_view")
    }

    val settingsFlow: Flow<UserSettings> = context.dataStore.data
        .catch { err ->
            if (err is IOException) emit(emptyPreferences())
            else emit(emptyPreferences())
        }
        .map { prefs ->
            UserSettings(
                isDarkTheme = prefs[Keys.DARK_THEME] ?: true,
                readerPaperMode = prefs[Keys.READER_PAPER] ?: "light",
                defaultSort = prefs[Keys.DEFAULT_SORT] ?: "recent",
                dailyGoalMinutes = prefs[Keys.DAILY_GOAL] ?: 30,
                onboardingCompleted = prefs[Keys.ONBOARDING_DONE] ?: false,
                appLockEnabled = prefs[Keys.APP_LOCK] ?: false,
                autoRescanEnabled = prefs[Keys.AUTO_RESCAN] ?: true,
                libraryGridView = prefs[Keys.GRID_VIEW] ?: false
            )
        }

    suspend fun setDarkTheme(dark: Boolean) = context.dataStore.edit { it[Keys.DARK_THEME] = dark }
    suspend fun setReaderPaper(mode: String) = context.dataStore.edit { it[Keys.READER_PAPER] = mode }
    suspend fun setDefaultSort(sort: String) = context.dataStore.edit { it[Keys.DEFAULT_SORT] = sort }
    suspend fun setDailyGoal(minutes: Int) = context.dataStore.edit { it[Keys.DAILY_GOAL] = minutes.coerceIn(5, 300) }
    suspend fun completeOnboarding() = context.dataStore.edit { it[Keys.ONBOARDING_DONE] = true }
    suspend fun setAppLockEnabled(enabled: Boolean) = context.dataStore.edit { it[Keys.APP_LOCK] = enabled }
    suspend fun setAutoRescanEnabled(enabled: Boolean) = context.dataStore.edit { it[Keys.AUTO_RESCAN] = enabled }
    suspend fun setLibraryGridView(grid: Boolean) = context.dataStore.edit { it[Keys.GRID_VIEW] = grid }
}
