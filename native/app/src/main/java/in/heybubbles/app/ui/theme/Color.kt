package `in`.heybubbles.app.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/**
 * One look, two times of day, taken from the website's Quit page (frontend/app/tokens.css): a dark teal night with a cyan accent,
 * and the same layout in soft, glowy pink for day. Every screen follows the one choice. The values live in design/tokens.json,
 * which also holds them to the website's tokens.css.
 */
@Immutable
data class Look(
    val dark: Boolean,
    val bg: Color, val surface: Color, val raised: Color, val line: Color, val lineStrong: Color,
    val ink: Color, val muted: Color,
    val accent: Color, val onAccent: Color,
    /** The colour of a page title, and of its glow at night. */
    val title: Color,
    val blue: Color, val pinkGlow: Color,
    /** Amber for "take care", red for urgent words. [urgentFill] is the red that white text sits on. */
    val watch: Color, val urgent: Color, val urgentFill: Color,
    val gap: Color,
    private val violet: Color, private val pink: Color, private val sky: Color,
    private val peach: Color, private val mint: Color,
) {
    fun of(hue: Hue): Color = when (hue) {
        Hue.Violet -> violet
        Hue.Pink -> pink
        Hue.Sky -> sky
        Hue.Peach -> peach
        Hue.Amber -> watch
        Hue.Mint -> mint
        Hue.Alert -> urgent
    }

    /** A colour as a faint wash, for selected chips, icon grounds and urgent boxes. */
    fun wash(color: Color): Color = color.copy(alpha = if (dark) 0.16f else 0.11f)
}

/** The colour families that tell trackers and areas apart, named so data does not depend on the time of day. */
enum class Hue { Violet, Pink, Sky, Peach, Amber, Mint, Alert }

// NightLook and DayLook are written from design/tokens.json into Looks.kt (scripts/tokens.mjs).
