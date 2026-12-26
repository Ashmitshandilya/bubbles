package `in`.heybubbles.app.data

/**
 * Server replies use a little Markdown, mostly the fixed urgent and crisis copy (`### ` headings, `**bold**` and links to the app's own pages). A Compose Text
 * shows those marks as typed, so they are taken out here and the words they wrapped are marked to be drawn bold.
 */
object ReplyText {
    data class Span(val text: String, val strong: Boolean)

    private val HEADING = Regex("""^\s{0,3}#{1,6}\s+(.*)$""")
    private val BOLD = Regex("""\*\*(.+?)\*\*""")
    /** A link to a page of Bubbles, such as `[Open Quit](/quit)`. */
    private val LINK = Regex("""\[([^\]]+)]\((/[^)\s]*)\)""")

    /** The pages a reply links to, as (label, path), so the app can offer them as buttons. */
    fun links(reply: String): List<Pair<String, String>> = LINK.findAll(reply).map { it.groupValues[1] to it.groupValues[2] }.toList()

    /** A reply without the lines that are only a link the app offers as a button right under it, so the words aren't there twice. */
    fun withoutButtonLines(reply: String, isButton: (String) -> Boolean): String =
        reply.split("\n").filterNot { line -> LINK.matchEntire(line.trim())?.let { isButton(it.groupValues[2]) } == true }.joinToString("\n").trimEnd()

    fun spans(reply: String): List<Span> {
        val out = mutableListOf<Span>()
        reply.replace(LINK) { it.groupValues[1] }.split("\n").forEachIndexed { index, line ->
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
