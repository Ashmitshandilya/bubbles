package `in`.heybubbles.app.data

import java.text.NumberFormat
import java.util.Locale
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.pow
import kotlin.math.sin
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Quit support (GET /quit). The rules (consent, the alcohol questions, what a slip means, every sentence about safety) live on the server;
 * nothing here decides whether someone should see a doctor or counts a day.
 */
data class QuitOption(val id: String, val label: String)

data class Habit(val id: String, val label: String, val goals: List<QuitOption>, val forms: List<QuitOption>)

data class AuditQuestion(val id: String, val text: String, val options: List<String>)

data class QuitMilestone(val word: String, val date: String, val fact: String?)

data class QuitProgress(
    val monthOnTrack: Int, val monthUnchecked: Int, val longestRun: Int, val ring: Float, val moneySaved: Double?,
    /** "on_track", "urge", "slip", or null when today has no check-in. */
    val today: String?,
    val milestones: List<QuitMilestone>, val unitsWeek: Double?, val unitsWeekDaysLogged: Int, val unitsGoal: Double?,
)

data class CalendarDay(val date: String, val state: String?)

data class QuitPlan(
    val habit: String, val goal: String, val reasons: List<String>, val ifThen: List<Pair<String, String>>, val dailySpend: Double?,
    val unitsWeek: Double?, val goalText: String?, val forms: List<String>, val drinksDaily: Boolean,
    val progress: QuitProgress, val calendar: List<CalendarDay>, val riskWindow: String?, val timeline: String?, val notes: List<String>,
)

data class Helpline(val name: String, val number: String, val note: String)

data class QuitState(
    val consent: Purpose?, val shown: Boolean, val name: String, val habits: List<Habit>, val triggers: List<QuitOption>,
    val helped: List<QuitOption>, val statuses: List<QuitOption>, val audit: List<AuditQuestion>, val banner: String,
    val helplines: List<Helpline>, val plans: List<QuitPlan>, val suggest: List<String>, val hardWeek: String?, val today: String,
)

/** What the server says after a one-tap slip: kind words, what next, and the one question. */
data class SlipReply(val reply: String, val next: String, val ask: String)

val QUIT_HABITS = listOf("tobacco", "alcohol", "porn")
private val QUIT_STATUSES = listOf("on_track", "urge", "slip")

private fun JsonObject.text(key: String): String? = str(key)?.takeIf { it.isNotEmpty() }
private fun options(o: JsonObject, key: String) = o.objs(key).mapNotNull { x -> x.text("id")?.let { QuitOption(it, x.str("label").orEmpty()) } }

private fun parseProgress(p: JsonObject) = QuitProgress(
    monthOnTrack = p.int("month_on_track") ?: 0, monthUnchecked = p.int("month_unchecked") ?: 0, longestRun = p.int("longest_run") ?: 0,
    ring = (p.num("ring") ?: 0.0).toFloat().coerceIn(0f, 1f), moneySaved = p.num("money_saved"), today = p.str("today")?.takeIf { it in QUIT_STATUSES },
    milestones = p.objs("milestones").filter { (it.num("days") ?: 0.0) > 0 }.map { QuitMilestone(it.str("word").orEmpty(), it.str("date").orEmpty(), it.text("fact")) },
    unitsWeek = p.num("units_week"), unitsWeekDaysLogged = p.int("units_week_days_logged") ?: 0, unitsGoal = p.num("units_goal"),
)

private fun parsePlan(r: JsonObject): QuitPlan? {
    val habit = r.str("habit")?.takeIf { it in QUIT_HABITS } ?: return null
    return QuitPlan(
        habit = habit, goal = r.str("goal").orEmpty(), reasons = r.strs("reasons").filter { it.isNotEmpty() },
        ifThen = r.objs("if_then").mapNotNull { p -> p.text("when")?.let { w -> p.text("then")?.let { w to it } } },
        dailySpend = r.num("daily_spend"), unitsWeek = r.num("units_week"), goalText = r.text("goal_text"), forms = r.strs("forms"),
        drinksDaily = r.obj("audit")?.bool("daily") == true, progress = parseProgress(r.obj("progress") ?: JsonObject(emptyMap())),
        calendar = r.objs("calendar").mapNotNull { d -> d.text("date")?.let { CalendarDay(it, d.str("state")?.takeIf { s -> s in QUIT_STATUSES }) } },
        riskWindow = r.obj("risk_window")?.text("text"), timeline = r.text("timeline"), notes = r.strs("notes").filter { it.isNotEmpty() },
    )
}

/** Null when the reply is not the Quit page. */
fun parseQuit(o: JsonObject, json: kotlinx.serialization.json.Json): QuitState? {
    if (o.str("status") != "success") return null
    val menu = o.obj("menu")
    val opts = o.obj("options") ?: JsonObject(emptyMap())
    return QuitState(
        consent = o.obj("consent")?.let { runCatching { json.decodeFromJsonElement(Purpose.serializer(), it) }.getOrNull() },
        shown = menu?.bool("shown") == true, name = if (menu?.str("name") == "Habits") "Habits" else "Quit",
        habits = opts.objs("habits").mapNotNull { h -> h.str("id")?.takeIf { it in QUIT_HABITS }?.let { Habit(it, h.str("label").orEmpty(), options(h, "goals"), options(h, "forms")) } },
        triggers = options(opts, "triggers"), helped = options(opts, "helped"), statuses = options(opts, "statuses"),
        audit = opts.objs("audit").mapNotNull { q -> q.text("id")?.let { AuditQuestion(it, q.str("text").orEmpty(), q.strs("options")) } },
        banner = o.str("review_banner").orEmpty(),
        helplines = o.objs("helplines").mapNotNull { h -> h.text("name")?.let { Helpline(it, h.str("number").orEmpty(), h.str("note").orEmpty()) } },
        plans = o.objs("plans").mapNotNull(::parsePlan), suggest = o.strs("suggest").filter { it in QUIT_HABITS },
        hardWeek = o.text("hard_week"), today = o.str("today").orEmpty(),
    )
}

fun parseSlip(o: JsonObject): SlipReply? = o.obj("slip")?.let { s -> s.text("reply")?.let { SlipReply(it, s.str("next").orEmpty(), s.str("ask").orEmpty()) } }

/** The lines of a safety answer, without its Markdown marks. */
fun safetyLines(message: String?): List<String> = message.orEmpty().split('\n').map { it.trim() }.filter { it.isNotEmpty() }
    .map { it.replace(Regex("^#+\\s*"), "").removePrefix("- ").replace("**", "") }

fun ringWords(p: QuitProgress): String = if (p.monthOnTrack == 1) "1 day on track this month" else "${p.monthOnTrack} days on track this month"

/** A day with no check-in is a gap, and is said as one. Empty when nothing is missing. */
fun gapWords(p: QuitProgress): String = when {
    p.monthUnchecked <= 0 -> ""
    p.monthUnchecked == 1 -> "1 day not checked in"
    else -> "${p.monthUnchecked} days not checked in"
}

fun moneyWords(rupees: Double?): String? = rupees?.let { "₹" + NumberFormat.getIntegerInstance(Locale("en", "IN")).format(Math.round(it)) }

fun unitsWords(p: QuitProgress): String {
    val week = p.unitsWeek ?: return "No units logged this week"
    val days = if (p.unitsWeekDaysLogged == 1) "1 day" else "${p.unitsWeekDaysLogged} days"
    return p.unitsGoal?.let { "${fmtNum(week)} of ${fmtNum(it)} units ($days logged)" } ?: "${fmtNum(week)} units ($days logged)"
}

const val SURF_SECONDS = 180

/** The urge wave over three minutes: it rises for a minute, peaks, then falls. The wave's height (0 to 1) and the words. */
fun surf(elapsed: Int): Pair<Float, String> {
    val t = elapsed.coerceAtLeast(0)
    if (t >= SURF_SECONDS) return 0f to "It has passed, or it is smaller. Either way, you rode it out."
    val height = sin(PI * t / SURF_SECONDS).pow(1.2).toFloat()
    return height to when {
        t < 60 -> "It is rising. Notice where you feel it. You do not have to do anything."
        t < 120 -> "This is the peak. Urges do not last. Keep watching it."
        else -> "It is falling. Stay with it a little longer."
    }
}

/** A breathing cycle: four seconds in, six out. True while breathing in, with the seconds left. */
fun urgeBreath(elapsed: Int): Pair<Boolean, Int> {
    val t = elapsed.coerceAtLeast(0) % 10
    return if (t < 4) true to ceil(4.0 - t).toInt() else false to ceil(10.0 - t).toInt()
}

/** The sentence for a calendar day, for a screen reader. */
fun dayLabel(d: CalendarDay): String = "${d.date}: " + when (d.state) {
    "slip" -> "a slip"
    "urge" -> "had an urge"
    "on_track" -> "on track"
    else -> "not checked in"
}

/** Blank cells before the first day, so the month starts under its weekday (Sunday first). */
fun leadingBlanks(firstDate: String?): Int = firstDate?.let { runCatching { java.time.LocalDate.parse(it).dayOfWeek.value % 7 }.getOrNull() } ?: 0

data class PlanForm(
    val goal: String, val forms: List<String>, val reasons: List<String>, val ifThen: List<Pair<String, String>>,
    val dailySpend: String, val unitsWeek: String, val goalText: String, val answers: List<Int?>, val daily: Boolean,
)

fun blankForm(habit: Habit, plan: QuitPlan?): PlanForm = PlanForm(
    goal = plan?.goal ?: habit.goals.firstOrNull()?.id.orEmpty(),
    forms = plan?.forms ?: if (habit.id == "tobacco") listOf("smoking") else emptyList(),
    reasons = plan?.reasons?.takeIf { it.isNotEmpty() } ?: listOf(""),
    ifThen = plan?.ifThen.orEmpty(),
    dailySpend = plan?.dailySpend?.let(::fmtNum).orEmpty(), unitsWeek = plan?.unitsWeek?.let(::fmtNum).orEmpty(),
    goalText = plan?.goalText.orEmpty(), answers = listOf(null, null, null), daily = plan?.drinksDaily == true,
)

private fun maybeNumber(s: String): Double? = s.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() }
private fun orNull(v: Double?) = v?.let { JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull

/** The body of PUT /quit/plans/{habit}. Empty reasons and half-filled if-then plans are left out; the server still checks everything. */
fun planBody(habit: String, f: PlanForm): JsonObject = buildJsonObject {
    put("goal", f.goal)
    put("reasons", JsonArray(f.reasons.map { it.trim() }.filter { it.isNotEmpty() }.map { JsonPrimitive(it) }))
    put("if_then", JsonArray(f.ifThen.map { it.first.trim() to it.second.trim() }.filter { it.first.isNotEmpty() && it.second.isNotEmpty() }
        .map { (w, t) -> buildJsonObject { put("when", w); put("then", t) } }))
    put("daily_spend", orNull(maybeNumber(f.dailySpend)))
    if (habit == "tobacco") put("forms", JsonArray(f.forms.map { JsonPrimitive(it) }))
    if (habit == "porn") put("goal_text", f.goalText.trim().takeIf { it.isNotEmpty() }?.let { JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
    if (habit == "alcohol") {
        put("units_week", orNull(maybeNumber(f.unitsWeek)))
        if (f.answers.all { it != null }) put("audit", buildJsonObject { put("answers", JsonArray(f.answers.map { JsonPrimitive(it) })); put("daily", f.daily) })
    }
}

/** A link to the Quit page, such as "/quit?urge=tobacco": the habit whose urge helper or slip note to open. Null for any other link. */
fun quitLink(path: String): Pair<String?, String?>? {
    val m = Regex("""^/quit(?:\?(urge|slip)=([a-z]+))?$""").find(path) ?: return null
    val (kind, habit) = m.destructured
    val known = habit.takeIf { it in QUIT_HABITS }
    return (known.takeIf { kind == "urge" }) to (known.takeIf { kind == "slip" })
}
