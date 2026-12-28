package com.docvexa.app.ui.theme

import android.app.Activity
import android.graphics.drawable.ColorDrawable
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

object DocvexaPalette {
    val MidnightBlack = Color(0xFF0B0E0D)
    val CharcoalSurface = Color(0xFF121715)
    val CharcoalElevated = Color(0xFF18201D)
    val DarkOutline = Color(0xFF232D28)
    val Emerald = Color(0xFF10B981)
    val EmeraldDark = Color(0xFF047857)
    val ChampagneGold = Color(0xFFC9A96E)
    val PaperCanvas = Color(0xFFF6F5F1)
    val PaperSurface = Color(0xFFFFFFFF)
    val PaperOutline = Color(0xFFE1DFD6)
}

private val DarkColors = darkColorScheme(
    primary = DocvexaPalette.Emerald,
    onPrimary = Color(0xFF041C14),
    secondary = DocvexaPalette.ChampagneGold,
    background = DocvexaPalette.MidnightBlack,
    surface = DocvexaPalette.CharcoalSurface,
    surfaceVariant = DocvexaPalette.CharcoalElevated,
    onBackground = Color(0xFFF1F4F2),
    onSurface = Color(0xFFF1F4F2),
    onSurfaceVariant = Color(0xFF8E9C95),
    outline = DocvexaPalette.DarkOutline
)

private val LightColors = lightColorScheme(
    primary = DocvexaPalette.EmeraldDark,
    onPrimary = Color.White,
    secondary = Color(0xFF9A7532),
    background = DocvexaPalette.PaperCanvas,
    surface = DocvexaPalette.PaperSurface,
    surfaceVariant = Color(0xFFEFEDE7),
    onBackground = Color(0xFF141917),
    onSurface = Color(0xFF141917),
    onSurfaceVariant = Color(0xFF58635D),
    outline = DocvexaPalette.PaperOutline
)

private val DocvexaTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 28.sp,
        lineHeight = 34.sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp
    )
)

@Composable
fun DocvexaTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColors else LightColors
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            runCatching {
                val window = (view.context as? Activity)?.window ?: return@SideEffect
                val insetsController = WindowCompat.getInsetsController(window, view)
                insetsController.isAppearanceLightStatusBars = !darkTheme
                insetsController.isAppearanceLightNavigationBars = !darkTheme
                window.setBackgroundDrawable(ColorDrawable(colorScheme.background.toArgb()))
            }
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = DocvexaTypography,
        content = content
    )
}
