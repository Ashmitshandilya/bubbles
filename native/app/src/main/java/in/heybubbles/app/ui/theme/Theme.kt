package `in`.heybubbles.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.unit.dp

/** The Material slots are filled from the look, so switches, fields, dialogs and sheets match the rest without asking. */
private fun scheme(look: Look) = (if (look.dark) darkColorScheme() else lightColorScheme()).copy(
    primary = look.accent, onPrimary = look.onAccent,
    primaryContainer = look.wash(look.accent).compositeOver(look.bg), onPrimaryContainer = look.accent,
    secondary = look.of(Hue.Violet), onSecondary = look.bg,
    secondaryContainer = look.wash(look.accent).compositeOver(look.bg), onSecondaryContainer = look.accent,
    tertiary = look.of(Hue.Mint), onTertiary = look.bg,
    tertiaryContainer = look.wash(look.of(Hue.Mint)).compositeOver(look.bg), onTertiaryContainer = look.ink,
    background = look.bg, onBackground = look.ink,
    surface = look.surface, onSurface = look.ink, surfaceVariant = look.raised, onSurfaceVariant = look.muted, surfaceTint = look.surface,
    surfaceBright = look.raised, surfaceDim = look.bg,
    surfaceContainerLowest = look.bg, surfaceContainerLow = look.surface, surfaceContainer = look.surface,
    surfaceContainerHigh = look.raised, surfaceContainerHighest = look.raised,
    outline = look.lineStrong, outlineVariant = look.line,
    error = look.urgent, onError = look.bg,
    errorContainer = look.wash(look.urgent).compositeOver(look.bg), onErrorContainer = look.ink,
)

/** The page's shapes: fields at 14, panels at 20, sheets at 28; buttons and chips are pills. */
private val BubblesShapes = Shapes(
    extraSmall = RoundedCornerShape(14.dp), small = RoundedCornerShape(14.dp), medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp), extraLarge = RoundedCornerShape(28.dp),
)

/** Spacing scale in dp, used everywhere instead of ad-hoc numbers. */
object Space { val xs = 4.dp; val sm = 8.dp; val md = 12.dp; val lg = 16.dp; val xl = 24.dp; val xxl = 32.dp }

private val LocalLook = staticCompositionLocalOf { DayLook }

/** The colours of the look in use: `look.accent`, `look.of(Hue.Sky)`. */
val look: Look @Composable get() = LocalLook.current

@Composable
fun BubblesTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) = LookTheme(if (dark) NightLook else DayLook, content)

/** Everything inside is drawn in [current]: the whole app, or one part that keeps a look of its own. */
@Composable
fun LookTheme(current: Look, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalLook provides current) {
        MaterialTheme(colorScheme = scheme(current), typography = BubblesTypography, shapes = BubblesShapes) {
            // Text outside a Material surface would default to black, which vanishes at night: every screen starts from the theme's ink.
            Surface(color = Color.Transparent, contentColor = current.ink, content = content)
        }
    }
}
