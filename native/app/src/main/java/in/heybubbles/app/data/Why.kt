package `in`.heybubbles.app.data

import kotlinx.serialization.json.JsonObject

/**
 * The answer behind "Why do I feel like this today?" (GET /me/why). The server words and counts everything; the app only shows it.
 */
data class WhyChange(val name: String, val today: String, val usual: String, val level: String, val at: Float?) {
    val levelWord: String get() = when (level) { "low" -> "lower than usual"; "high" -> "higher than usual"; else -> "about usual" }
}

data class Why(
    /** "ready", "thin" or "safety". A safety answer shows nothing but the safety line and the urgent line. */
    val state: String,
    val feeling: String?,
    val feelings: List<Pair<String, String>>,
    val headline: String,
    val changed: List<WhyChange>,
    /** What went with this feeling before: the sentence, and its record if there is one. */
    val before: List<Pair<String, String?>>,
    val gaps: List<String>,
    val step: String?,
    /** The tracker the step's button opens, or null. */
    val stepLog: String?,
    val care: String?,
    val safety: String?,
    val note: String,
    val urgent: String,
)

/** The trackers a step's button may open, with the button's words. */
val WHY_LOG_LABELS = mapOf("hydration" to "Log water", "sleep" to "Log sleep", "mood" to "Log mood", "symptoms" to "Log a symptom", "activity" to "Log movement")

fun whyPath(feeling: String?): String = if (feeling == null) "/me/why" else "/me/why?feeling=" + java.net.URLEncoder.encode(feeling, "UTF-8")

private fun JsonObject.text(key: String): String? = str(key)?.takeIf { it.isNotEmpty() }

/** Null when the reply is not an answer, so the card says it could not load instead of showing an empty one. */
fun parseWhy(o: JsonObject): Why? {
    val state = o.str("state")?.takeIf { it == "ready" || it == "thin" || it == "safety" } ?: return null
    val step = o.obj("step")
    val stepText = step?.text("text")
    return Why(
        state = state,
        feeling = o.obj("feeling")?.text("key"),
        feelings = o.objs("feelings").mapNotNull { f -> f.text("key")?.let { k -> f.text("label")?.let { k to it } } },
        headline = o.str("headline").orEmpty(),
        changed = o.objs("changed").map { c ->
            WhyChange(
                c.str("name").orEmpty(), c.str("today").orEmpty(), c.str("usual").orEmpty(),
                c.str("level")?.takeIf { it == "low" || it == "high" } ?: "usual",
                c.num("at")?.takeIf { it.isFinite() }?.toFloat()?.coerceIn(0f, 1f),
            )
        },
        before = o.objs("before").mapNotNull { b -> b.text("text")?.let { it to b.text("record") } },
        gaps = o.objs("gaps").mapNotNull { it.text("text") },
        step = stepText,
        stepLog = if (stepText == null) null else step.text("log"),
        care = o.text("care"),
        safety = o.obj("safety")?.text("text"),
        note = o.str("note").orEmpty(),
        urgent = o.str("urgent").orEmpty(),
    )
}
