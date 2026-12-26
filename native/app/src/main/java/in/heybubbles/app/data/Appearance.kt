package `in`.heybubbles.app.data

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

enum class Appearance(val label: String) { Auto("Match my device"), Light("Light"), Dark("Dark") }

/** Day or night, chosen on this phone only. The same three choices as the website. */
class AppearanceStore(private val context: Context) {
    private val prefs = context.getSharedPreferences("appearance", Context.MODE_PRIVATE)
    var choice by mutableStateOf(Appearance.entries.firstOrNull { it.name == prefs.getString("choice", null) } ?: Appearance.Auto)
        private set

    init { tellSystem() }

    fun choose(next: Appearance) {
        choice = next
        prefs.edit().putString("choice", next.name).apply()
        tellSystem()
    }

    /** Android 12 and later: the system draws the opening screen, so it is told the choice too. */
    private fun tellSystem() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        context.getSystemService(UiModeManager::class.java).setApplicationNightMode(
            when (choice) {
                Appearance.Auto -> UiModeManager.MODE_NIGHT_AUTO
                Appearance.Light -> UiModeManager.MODE_NIGHT_NO
                Appearance.Dark -> UiModeManager.MODE_NIGHT_YES
            },
        )
    }
}
