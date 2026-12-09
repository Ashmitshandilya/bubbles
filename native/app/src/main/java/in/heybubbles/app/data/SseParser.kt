package `in`.heybubbles.app.data

/** One server-sent event: its name (default "message") and its data lines joined with newlines. */
data class SseEvent(val event: String, val data: String)

/**
 * Reads a server-sent event stream one line at a time. A blank line ends an event; lines starting with ":" are comments
 * (the server's keep-alive pings) and are ignored. Pure, so it is tested without a network.
 */
class SseParser {
    private var name = "message"
    private val data = StringBuilder()
    private var hasData = false

    /** Feed one line (without its line ending). Returns the event a blank line completes, otherwise null. */
    fun feed(line: String): SseEvent? {
        if (line.isEmpty()) {
            if (!hasData) { reset(); return null }
            val done = SseEvent(name, data.toString().removeSuffix("\n"))
            reset()
            return done
        }
        if (line.startsWith(":")) return null
        val colon = line.indexOf(':')
        val field = if (colon < 0) line else line.substring(0, colon)
        val value = if (colon < 0) "" else line.substring(colon + 1).removePrefix(" ")
        when (field) {
            "event" -> name = value
            "data" -> { data.append(value).append('\n'); hasData = true }
        }
        return null
    }

    private fun reset() {
        name = "message"
        data.clear()
        hasData = false
    }
}
