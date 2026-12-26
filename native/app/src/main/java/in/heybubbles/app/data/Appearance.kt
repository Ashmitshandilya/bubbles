package `in`.heybubbles.app.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

enum class Appearance(val label: String) { Auto("Match my device"), Light("Light"), Dark("Dark") }

/** Day or night, chosen on this phone only. The same three choices as the website. */
class AppearanceStore(context: Context) {
    private val prefs = context.getSharedPreferences("appearance", Context.MODE_PRIVATE)
    var choice by mutableStateOf(Appearance.entries.firstOrNull { it.name == prefs.getString("choice", null) } ?: Appearance.Auto)
        private set

    fun choose(next: Appearance) {
        choice = next
        prefs.edit().putString("choice", next.name).apply()
    }
}
