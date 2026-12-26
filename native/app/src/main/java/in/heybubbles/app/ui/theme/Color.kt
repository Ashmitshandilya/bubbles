package `in`.heybubbles.app.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/**
 * One look, two times of day, taken from the website's Quit page (frontend/app/tokens.css): a dark teal night with a cyan accent,
 * and the same layout in pink for day.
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

val NightLook = Look(
    dark = true,
    bg = Color(0xFF050A12), surface = Color(0xFF0A1422), raised = Color(0xFF101D30), line = Color(0x248CDCFF), lineStrong = Color(0x528CDCFF),
    ink = Color(0xFFE6F3FF), muted = Color(0xFFA5B8CC),
    accent = Color(0xFF5CF3FF), onAccent = Color(0xFF021219), title = Color(0xFFE4FDFF),
    blue = Color(0xFF3D8BFF), pinkGlow = Color(0xFFFF8AD0),
    watch = Color(0xFFFFC24B), urgent = Color(0xFFFF8A95), urgentFill = Color(0xFFB4202F),
    gap = Color(0xFF6B7C90),
    violet = Color(0xFFA39AFF), pink = Color(0xFFFF8AD0), sky = Color(0xFF6EC1FF), peach = Color(0xFFFFB48F), mint = Color(0xFF86F0BE),
)

val DayLook = Look(
    dark = false,
    bg = Color(0xFFFFF5F9), surface = Color(0xFFFFFFFF), raised = Color(0xFFFFF0F6), line = Color(0x24D6246F), lineStrong = Color(0x52D6246F),
    ink = Color(0xFF2B1A3F), muted = Color(0xFF5E4E73),
    accent = Color(0xFFBE1D62), onAccent = Color(0xFFFFFFFF), title = Color(0xFFA8155A),
    blue = Color(0xFF6A45F5), pinkGlow = Color(0xFFD6418A),
    watch = Color(0xFF7A5300), urgent = Color(0xFFB81F30), urgentFill = Color(0xFFB81F30),
    gap = Color(0xFF7A6B8C),
    violet = Color(0xFF5B3FD0), pink = Color(0xFFA8155A), sky = Color(0xFF11589A), peach = Color(0xFFA8481A), mint = Color(0xFF0D6B52),
)

/** Heart-to-heart and the Orbit hero: a late-night conversation, clearly different from Talk, the same in day and night. */
val DuskLook = NightLook.copy(
    bg = Color(0xFF1B1626), surface = Color(0xFF2A2238), raised = Color(0xFF332A45), line = Color(0xFF43385A), lineStrong = Color(0xFF6A5C88),
    ink = Color(0xFFF3ECE6), muted = Color(0xFFC9BFD6), accent = Color(0xFFE9C98B), onAccent = Color(0xFF1B1626), title = Color(0xFFF3ECE6),
    blue = Color(0xFFA39AFF),
)
