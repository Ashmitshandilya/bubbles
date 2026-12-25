package `in`.heybubbles.app.data

/**
 * Server replies use a little Markdown, mostly the fixed urgent and crisis copy (`### ` headings and `**bold**`). A Compose Text
 * shows those marks as typed, so they are taken out here and the words they wrapped are marked to be drawn bold.
 */
object ReplyText {
    data class Span(val text: String, val strong: Boolean)

    private val HEADING = Regex("""^\s{0,3}#{1,6}\s+(.*)$""")
    private val BOLD = Regex("""\*\*(.+?)\*\*""")

    fun spans(reply: String): List<Span> {
        val out = mutableListOf<Span>()
        reply.split("\n").forEachIndexed { index, line ->
            if (index > 0) out += Span("\n", false)
            val heading = HEADING.find(line)
            if (heading != null) {
                out += Span(heading.groupValues[1].replace("**", ""), true)
            } else {
                var from = 0
                BOLD.findAll(line).forEach { match ->
                    if (match.range.first > from) out += Span(line.substring(from, match.range.first), false)
                    out += Span(match.groupValues[1], true)
                    from = match.range.last + 1
                }
                if (from < line.length) out += Span(line.substring(from), false)
            }
        }
        return out
    }

    /** The words alone, for a screen reader. */
    fun plain(reply: String): String = spans(reply).joinToString("") { it.text }
}
