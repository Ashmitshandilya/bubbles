package `in`.heybubbles.app.data

import java.time.LocalDate
import java.util.Locale
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Caring for a parent (GET /family): a carer's small, separate record for up to two adults. The rules (consent, thresholds, urgent
 * wording) live on the server; nothing here decides whether a reading is urgent.
 */
data class FamilyOption(val id: String, val label: String)

data class FamilyOptions(
    val maxPeople: Int, val ageBands: List<String>, val sexes: List<FamilyOption>, val conditions: List<FamilyOption>,
    val symptoms: List<FamilyOption>, val sugarWhen: List<String>, val skipReasons: List<String>, val summaryDays: List<Int>,
)

data class FamilyPerson(
    val id: String, val name: String, val ageBand: String, val sex: String, val sexLabel: String, val conditions: List<FamilyOption>, val note: String?,
)

/** A card the server asks us to show: "urgent" or "soon", its words as sent. */
data class Attention(val level: String, val title: String, val action: String, val reason: String?, val lines: List<String>, val what: String?, val date: String?, val time: String?) {
    val urgent get() = level == "urgent"
}

data class Reading(val id: String, val type: String, val date: String, val time: String, val text: String, val level: String?)

data class FamilyMedicine(val id: String, val name: String, val doseLabel: String?, val describe: String)

data class Dose(val scheduleId: String, val name: String, val doseLabel: String?, val time: String, val status: String)

data class AsNeeded(val scheduleId: String, val name: String, val doseLabel: String?, val takenToday: Int)

data class SymptomNote(val id: String, val date: String, val label: String, val note: String?)

data class VisitNote(val id: String, val date: String, val who: String?, val note: String?)

data class FamilyQuestion(val id: String, val text: String)

data class PersonView(
    val person: FamilyPerson, val attention: List<Attention>, val latest: Map<String, Reading>, val recent: List<Reading>,
    val symptoms: List<SymptomNote>, val visits: List<VisitNote>, val questions: List<FamilyQuestion>, val medicines: List<FamilyMedicine>,
    val doses: List<Dose>, val asNeeded: List<AsNeeded>,
)

data class FamilyOverview(val consent: Purpose?, val people: List<FamilyPerson>, val keptPeople: Int, val options: FamilyOptions)

val READING_TYPES = listOf("bp", "sugar", "weight", "pulse")
val READING_LABEL = mapOf("bp" to "Blood pressure", "sugar" to "Blood sugar", "weight" to "Weight", "pulse" to "Pulse")
val SERIES_UNIT = mapOf("bp" to "mmHg (top number)", "sugar" to "mg/dL", "weight" to "kg", "pulse" to "per minute")
val SUGAR_WHEN = mapOf("fasting" to "Fasting", "after_meal" to "After a meal", "random" to "Any other time")
val SKIP_REASONS = mapOf(
    "side_effects" to "Side effects", "ran_out" to "Ran out", "forgot" to "Forgot", "felt_unwell" to "Felt unwell",
    "advised_by_clinician" to "The doctor said so", "travelling" to "Away from home", "other" to "Another reason",
)

private fun JsonObject.filled(key: String): String? = str(key)?.takeIf { it.isNotEmpty() }
private fun familyOptions(o: JsonObject, key: String) = o.objs(key).mapNotNull { x -> x.filled("id")?.let { FamilyOption(it, x.str("label").orEmpty()) } }

private fun familyPerson(r: JsonObject?): FamilyPerson? {
    if (r == null) return null
    val id = r.filled("id") ?: return null
    val name = r.filled("name") ?: return null
    return FamilyPerson(id, name, r.str("age_band").orEmpty(), r.str("sex").orEmpty(), r.str("sex_label").orEmpty(), familyOptions(r, "conditions"), r.filled("note"))
}

fun parseAttention(r: JsonObject?): Attention? {
    if (r == null) return null
    val level = r.str("level")?.takeIf { it == "urgent" || it == "soon" } ?: return null
    val action = r.filled("action") ?: return null
    return Attention(level, r.str("title").orEmpty(), action, r.filled("reason"), r.strs("lines").filter { it.isNotEmpty() }, r.filled("what"), r.filled("date"), r.filled("time"))
}

private fun reading(r: JsonObject?): Reading? {
    if (r == null) return null
    val type = r.str("type")?.takeIf { it in READING_TYPES } ?: return null
    val date = r.filled("date") ?: return null
    return Reading(r.str("id").orEmpty(), type, date, r.str("time").orEmpty(), r.str("text").orEmpty(), r.str("level")?.takeIf { it == "urgent" || it == "soon" })
}

/** Null when the reply is not the family overview. */
fun parseFamily(o: JsonObject, json: Json): FamilyOverview? {
    if (o.str("status") != "success") return null
    val opts = o.obj("options") ?: JsonObject(emptyMap())
    return FamilyOverview(
        consent = o.obj("consent")?.let { runCatching { json.decodeFromJsonElement(Purpose.serializer(), it) }.getOrNull() },
        people = o.objs("people").mapNotNull(::familyPerson), keptPeople = o.int("kept_people") ?: 0,
        options = FamilyOptions(
            maxPeople = opts.int("max_people") ?: 2, ageBands = opts.strs("age_bands"), sexes = familyOptions(opts, "sexes"),
            conditions = familyOptions(opts, "conditions"), symptoms = familyOptions(opts, "symptoms"), sugarWhen = opts.strs("sugar_when"),
            skipReasons = opts.strs("skip_reasons"), summaryDays = opts.strs("summary_days").mapNotNull { it.toIntOrNull() },
        ),
    )
}

/** Null when the reply is not one person's page. */
fun parsePersonView(o: JsonObject): PersonView? {
    if (o.str("status") != "success") return null
    val person = familyPerson(o.obj("person")) ?: return null
    val today = o.obj("today") ?: JsonObject(emptyMap())
    val latest = o.obj("latest") ?: JsonObject(emptyMap())
    return PersonView(
        person = person,
        attention = o.objs("attention").mapNotNull(::parseAttention),
        latest = READING_TYPES.mapNotNull { t -> reading(latest.obj(t))?.let { t to it } }.toMap(),
        recent = o.objs("recent_readings").mapNotNull(::reading),
        symptoms = o.objs("recent_symptoms").map { SymptomNote(it.str("id").orEmpty(), it.str("date").orEmpty(), it.str("label").orEmpty(), it.filled("note")) },
        visits = o.objs("visits").map { VisitNote(it.str("id").orEmpty(), it.str("date").orEmpty(), it.filled("with"), it.filled("note")) },
        questions = o.objs("questions").mapNotNull { q -> q.filled("id")?.let { FamilyQuestion(it, q.str("text").orEmpty()) } },
        medicines = o.objs("medicines").map { FamilyMedicine(it.str("id").orEmpty(), it.str("name").orEmpty(), it.filled("dose_label"), it.str("describe").orEmpty()) },
        doses = today.objs("items").map { Dose(it.str("schedule_id").orEmpty(), it.str("name").orEmpty(), it.filled("dose_label"), it.str("time").orEmpty(), it.str("status").orEmpty()) },
        asNeeded = today.objs("as_needed").map { AsNeeded(it.str("schedule_id").orEmpty(), it.str("name").orEmpty(), it.filled("dose_label"), it.int("taken_today") ?: 0) },
    )
}

/** "08:00" becomes "8:00 am". Anything else is shown as sent. */
fun clock12(hhmm: String): String {
    val parts = hhmm.split(":")
    val h = parts.getOrNull(0)?.toIntOrNull() ?: return hhmm
    val m = parts.getOrNull(1)?.toIntOrNull() ?: return hhmm
    return "${if (h % 12 == 0) 12 else h % 12}:${m.toString().padStart(2, '0')} ${if (h < 12) "am" else "pm"}"
}

/** "Blood pressure 128/82 mmHg" as the number and its unit, so the number can be shown large. */
fun splitReading(text: String): Pair<String, String> {
    val body = text.replace(Regex("^(Blood pressure|Blood sugar|Weight|Pulse) "), "")
    val i = body.indexOf(' ')
    return if (i == -1) body to "" else body.substring(0, i) to body.substring(i + 1)
}

/** The reference the server uses to remove one saved entry: its day and its id. */
fun entryRef(date: String, id: String): String = "${date}_$id"

/** The last [days] days of one kind of reading, the day's last value; a day without one stays a gap. */
fun readingSeries(type: String, readings: List<Reading>, today: LocalDate, days: Int = 30): List<Double?> {
    val pattern = Regex(when (type) { "bp" -> """(\d+)/\d+"""; "sugar" -> """(\d+) mg"""; "weight" -> """Weight ([\d.]+)"""; else -> """Pulse (\d+)""" })
    val byDay = HashMap<String, Double>()
    readings.filter { it.type == type }.sortedBy { it.date + it.time }.forEach { r ->
        pattern.find(r.text)?.groupValues?.get(1)?.toDoubleOrNull()?.let { byDay[r.date] = it }
    }
    return List(days) { i -> byDay[today.minusDays((days - 1 - i).toLong()).toString()] }
}

// ---- forms ------------------------------------------------------------------------------------------------------------------------------

data class ReadingForm(
    val type: String, val date: String, val time: String = "", val systolic: String = "", val diastolic: String = "",
    val value: String = "", val unit: String = "mg/dL", val whenTaken: String = "random", val kg: String = "", val bpm: String = "",
)

private fun familyNumber(s: String): Double? = s.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() }

/** What to say before anything is sent; null when the form is complete enough. The server checks the ranges. */
fun readingProblem(f: ReadingForm): String? = when (f.type) {
    "bp" -> {
        val s = familyNumber(f.systolic)
        val d = familyNumber(f.diastolic)
        if (s == null || d == null) "Enter both numbers from the blood pressure monitor."
        else if (d >= s) "The top number should be higher than the bottom number." else null
    }
    "sugar" -> if (familyNumber(f.value) == null) "Enter the blood sugar number." else null
    "weight" -> if (familyNumber(f.kg) == null) "Enter the weight in kilograms." else null
    else -> if (familyNumber(f.bpm) == null) "Enter the pulse in beats per minute." else null
}

fun readingBody(f: ReadingForm): JsonObject = buildJsonObject {
    put("type", f.type)
    if (f.date.isNotEmpty()) put("date", f.date)
    if (f.time.isNotEmpty()) put("time", f.time)
    fun number(key: String, s: String) = put(key, familyNumber(s)?.let { n -> if (n % 1.0 == 0.0) JsonPrimitive(n.toLong()) else JsonPrimitive(n) } ?: JsonNull)
    when (f.type) {
        "bp" -> { number("systolic", f.systolic); number("diastolic", f.diastolic) }
        "sugar" -> { number("value", f.value); put("unit", f.unit); put("when", f.whenTaken) }
        "weight" -> number("kg", f.kg)
        else -> number("bpm", f.bpm)
    }
}

data class PersonForm(val name: String = "", val ageBand: String = "", val sex: String = "", val conditions: List<String> = emptyList(), val note: String = "", val attested: Boolean = false)

/** [adding] asks for the person's agreement; a change to someone already there does not. */
fun personProblem(f: PersonForm, adding: Boolean): String? = when {
    f.name.isBlank() -> "Enter a name or a role, like Mum or Papa."
    f.ageBand.isEmpty() -> "Choose an age band. Bubbles keeps notes for adults only."
    f.sex.isEmpty() -> "Choose one of the options for sex."
    adding && !f.attested -> "Please confirm that ${f.name.trim()} knows you keep these notes and is fine with it."
    else -> null
}

private fun textOrNull(s: String) = s.trim().takeIf { it.isNotEmpty() }?.let { JsonPrimitive(it) } ?: JsonNull

fun personBody(f: PersonForm, adding: Boolean): JsonObject = buildJsonObject {
    put("name", f.name.trim()); put("age_band", f.ageBand); put("sex", f.sex)
    put("conditions", JsonArray(f.conditions.map { JsonPrimitive(it) })); put("note", textOrNull(f.note))
    if (adding) put("attested", true)
}

fun symptomBody(symptom: String, note: String, today: String): JsonObject = buildJsonObject {
    put("type", "symptom"); put("symptom", symptom); put("note", textOrNull(note)); put("date", today)
}

fun visitBody(who: String, note: String, date: String): JsonObject = buildJsonObject {
    put("type", "visit"); put("with", textOrNull(who)); put("note", textOrNull(note)); put("date", date)
}

fun medicineBody(name: String, dose: String, asNeeded: Boolean, times: List<String>): JsonObject = buildJsonObject {
    put("name", name.trim()); put("dose_label", textOrNull(dose)); put("kind", if (asNeeded) "as_needed" else "regular")
    put("times", JsonArray(if (asNeeded) emptyList() else times.filter { it.isNotEmpty() }.map { JsonPrimitive(it) }))
}

// ---- the doctor summary ----------------------------------------------------------------------------------------------------------------

/** The summary as headings and lines, so the screen and the printed page say exactly the same thing. */
data class SummaryBlock(val heading: String, val lines: List<String> = emptyList(), val rows: List<List<String>> = emptyList(), val level: Int = 2)

data class FamilySummary(val title: String, val intro: List<String>, val blocks: List<SummaryBlock>)

private fun times(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

fun parseSummary(o: JsonObject, day: (String) -> String = { shortDay(it) }): FamilySummary? {
    if (o.str("status") != "success") return null
    val person = familyPerson(o.obj("person")) ?: return null
    val window = o.int("window_days") ?: 30
    val intro = buildList {
        add("Last $window days, ${day(o.str("from").orEmpty())} to ${day(o.str("to").orEmpty())}. Age ${person.ageBand.replace("-", " to ")}. ${person.sexLabel}.")
        if (person.conditions.isNotEmpty()) add("Conditions the family has been told about: ${person.conditions.joinToString(", ") { it.label }}.")
        person.note?.let(::add)
    }
    val blocks = mutableListOf(SummaryBlock("Readings"))
    o.objs("readings").filter { it.str("type") in READING_TYPES }.forEach { s ->
        val gap = s.filled("gap")
        val flagged = s.objs("flagged")
        val lines = if (gap != null) listOf(gap) else s.strs("trend") + if (flagged.isEmpty()) emptyList() else listOf(
            "Past the usual range on ${times(flagged.size, "reading", "readings")}: " + flagged.joinToString("; ") { "${day(it.str("date").orEmpty())} (${it.str("text").orEmpty()})" } + ".",
        )
        val rows = if (gap != null) emptyList() else s.objs("readings").map {
            listOf(day(it.str("date").orEmpty()), it.str("time")?.takeIf { t -> t.isNotEmpty() }?.let(::clock12).orEmpty(), it.str("text").orEmpty())
        }
        blocks += SummaryBlock(s.str("label").orEmpty(), lines, rows, level = 3)
    }
    val medicines = o.objs("medicines")
    blocks += SummaryBlock("Medicines", buildList {
        if (medicines.isEmpty()) add("No medicines were added.")
        medicines.forEach { m ->
            val reasons = m.obj("skip_reasons")?.entries?.joinToString(", ") { (k, v) -> "${k.replace('_', ' ')} ${(v as? JsonPrimitive)?.content.orEmpty()}" }.orEmpty()
            val name = m.str("name").orEmpty() + (m.filled("dose_label")?.let { ", $it" } ?: "")
            add("$name. ${m.str("schedule").orEmpty()}. Given ${m.int("given") ?: 0}, skipped ${m.int("skipped") ?: 0}${if (reasons.isEmpty()) "" else " ($reasons)"}, not recorded ${m.int("not_recorded") ?: 0}.")
        }
        o.filled("medicines_note")?.let(::add)
    })
    val symptoms = o.objs("symptoms")
    blocks += SummaryBlock("What was noticed", if (symptoms.isEmpty()) listOf("Nothing was noted in these $window days. That is not the same as nothing happening.") else symptoms.map {
        "${it.str("label").orEmpty()}: ${times(it.int("times") ?: 0, "time", "times")}, from ${day(it.str("first").orEmpty())} to ${day(it.str("last").orEmpty())}."
    })
    val visits = o.objs("visits")
    blocks += SummaryBlock("Visits", if (visits.isEmpty()) listOf("No visits were noted.") else visits.map {
        day(it.str("date").orEmpty()) + (it.filled("with")?.let { w -> ", $w" } ?: "") + (it.filled("note")?.let { n -> ". $n" } ?: "")
    })
    val questions = o.objs("questions").mapNotNull { it.filled("text") }
    blocks += SummaryBlock("Questions for the doctor", if (questions.isEmpty()) listOf("No questions were written down.") else questions.mapIndexed { i, q -> "${i + 1}. $q" })
    blocks += SummaryBlock("About this page", listOfNotNull(o.filled("note")))
    return FamilySummary("Notes for ${person.name}", intro, blocks)
}

private fun escapeHtml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

/** A black on white page for printing or saving as a PDF. Every typed word is escaped; the page has no scripts and loads nothing. */
fun summaryHtml(s: FamilySummary): String = buildString {
    fun tag(name: String, text: String) { append("<$name>").append(escapeHtml(text)).append("</$name>") }
    append("<!doctype html><html><head><meta charset=\"utf-8\">")
    append("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">")
    append("<style>body{font-family:sans-serif;color:#000;background:#fff;font-size:12pt;line-height:1.4}h1{font-size:18pt}h2{font-size:14pt;margin-top:18pt}")
    append("table{border-collapse:collapse;width:100%}td{border:1px solid #999;padding:3pt 6pt}</style></head><body>")
    tag("h1", s.title)
    s.intro.forEach { tag("p", it) }
    s.blocks.forEach { b ->
        tag("h${b.level}", b.heading)
        b.lines.forEach { tag("p", it) }
        if (b.rows.isNotEmpty()) {
            append("<table>")
            b.rows.forEach { row -> append("<tr>"); row.forEach { tag("td", it) }; append("</tr>") }
            append("</table>")
        }
    }
    append("</body></html>")
}
