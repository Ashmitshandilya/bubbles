package `in`.heybubbles.app

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import `in`.heybubbles.app.ui.theme.Dark
import `in`.heybubbles.app.ui.theme.Light
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.pow

/** WCAG 2.1 contrast: body text needs 4.5:1 on every ground it sits on, in both themes. */
class ContrastTest {
    private fun channel(c: Float): Double {
        val v = c.toDouble()
        return if (v <= 0.03928) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
    }

    private fun luminance(c: Color): Double = 0.2126 * channel(c.red) + 0.7152 * channel(c.green) + 0.0722 * channel(c.blue)

    private fun ratio(a: Color, b: Color): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
    }

    private fun assertReadable(name: String, text: Color, ground: Color) {
        val r = ratio(text, ground)
        assertTrue("$name is ${"%.2f".format(r)}:1, needs 4.5:1", r >= 4.5)
    }

    private fun checkTheme(label: String, s: ColorScheme) {
        val grounds = mapOf("bg" to s.background, "surface" to s.surface, "raised" to s.surfaceVariant)
        for ((gName, ground) in grounds) {
            assertReadable("$label ink on $gName", s.onBackground, ground)
            assertReadable("$label muted on $gName", s.onSurfaceVariant, ground)
        }
        assertReadable("$label onAccent on accent", s.onPrimary, s.primary)
    }

    @Test fun lightThemeReadable() = checkTheme("light", Light)

    @Test fun darkThemeReadable() = checkTheme("dark", Dark)
}
