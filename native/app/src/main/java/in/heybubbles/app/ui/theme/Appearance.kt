package `in`.heybubbles.app.ui.theme

/** The Me-screen appearance choice. Stored in SharedPreferences "bubbles_ui" under "appearance". Unknown or missing means Dark. */
object Appearance {
    const val PREF_FILE = "bubbles_ui"
    const val PREF_KEY = "appearance"
    const val DARK = "dark"
    const val LIGHT = "light"
    const val DEVICE = "device"

    fun isDark(choice: String?, systemDark: Boolean): Boolean = when (choice) {
        LIGHT -> false
        DEVICE -> systemDark
        else -> true
    }
}
