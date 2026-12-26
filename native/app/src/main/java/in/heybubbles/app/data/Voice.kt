package `in`.heybubbles.app.data

/**
 * Fixed interface words that differ between day and night (docs/bubbles-4/night.md, and lib/voice.ts on the website). Facts, health
 * sentences, replies and safety wording never do, and nothing sensitive (mood included) reads differently at night.
 */
class Voice(private val night: Boolean) {
    private fun say(day: String, dark: String) = if (night) dark else day

    fun greeting(hello: String, name: String?): String = say(
        if (name == null) "$hello." else "$hello, $name.",
        if (name == null) "Let's read it." else "$name. Let's read it.",
    )

    val lanes get() = say("Today so far", "So far")
    val laneHint get() = say("Tap to log", "Tap. Done.")
    val next get() = say("Next", "On deck")
    val ask get() = say("Ask your days", "Dig in")
    val say get() = say("Tell Bubbles, or ask", "Say it straight")

    fun saved(lane: Lane, said: String): String = if (lane == Lane.Mood) "Saved $said." else say("Saved $said.", "Locked in: $said.")
}
