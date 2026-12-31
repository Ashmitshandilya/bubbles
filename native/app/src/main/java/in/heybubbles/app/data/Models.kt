package `in`.heybubbles.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

/** A number an urgent reply offers to call (India: 112, and Tele-MANAS for a crisis). The server sends none for other countries. */
@Serializable data class CallLine(val name: String = "", val number: String = "")

@Serializable data class Safety(val level: String = "GREEN", val call: List<CallLine> = emptyList())

/** One person to call: the number is digits only, or empty when there is nothing to dial ("your local emergency number"). */
@Serializable data class HarborResource(val name: String = "", val number: String = "", val note: String = "")

/** A choice under a Safe Harbor reply. Its label is also the message sent when it is tapped (the server reads the choice from it). */
@Serializable data class HarborAction(val id: String = "", val label: String = "")

/** What sits next to a Safe Harbor reply (backend safe_harbor.payload). Read it through [shown]: the raw tier can be anything. */
@Serializable data class Harbor(
    val tier: JsonElement? = null,
    val mode: String = "disclosure",
    val step: String? = null,
    val resources: List<HarborResource> = emptyList(),
    val actions: List<HarborAction> = emptyList(),
) {
    /** 3 only for the number 3; anything else (a missing, odd or unknown tier) is shown as tier 2. */
    val tierLevel: Int get() = if ((tier as? JsonPrimitive)?.let { !it.isString && it.intOrNull == 3 } == true) 3 else 2

    /** The same payload made safe to draw: clean numbers, no empty rows, at most 5 choices, and 112 when no resource came at all. */
    fun shown(): Harbor = copy(
        tier = JsonPrimitive(tierLevel),
        resources = resources.filter { it.name.isNotBlank() }.map { it.copy(name = it.name.trim(), number = dialNumber(it.number), note = it.note.trim()) }
            .take(8).ifEmpty { listOf(EMERGENCY_112) },
        actions = actions.filter { it.id.isNotBlank() && it.label.isNotBlank() }.map { it.copy(label = it.label.trim()) }.take(5),
    )
}

private val EMERGENCY_112 = HarborResource("Emergency services", "112", "Police, fire and ambulance. Free, open day and night.")
private val DIALABLE = Regex("""^\+?\d{2,6}$""")
private val DIAL_NOISE = Regex("""[\s\-().]""")

/** Digits only (2 to 6, an optional leading +) or "". Anything else is not a number to dial. */
fun dialNumber(raw: String?): String {
    val compact = (raw ?: "").trim().replace(DIAL_NOISE, "")
    return if (DIALABLE.matches(compact)) compact else ""
}

@Serializable data class ChatReply(
    val response: String = "",
    val kind: String = "reply",
    val safety: Safety = Safety(),
    @SerialName("message_id") val messageId: String? = null,
    @SerialName("conversation_id") val conversationId: String? = null,
    @SerialName("consent_ask") val consentAsk: Boolean = false,
    val harbor: Harbor? = null,
    /** Up to three quick replies for this message (empty on safety replies). Shown as quiet text buttons under the newest reply. */
    val suggestions: List<String> = emptyList(),
    /** What Bubbles picked up from the message; the ones still "pending" are asked about once (Save or Skip). */
    @SerialName("health_events") val healthEvents: List<ChatEvent> = emptyList(),
)

@Serializable data class ChatEvent(
    val id: String? = null,
    @SerialName("event_type") val eventType: String = "",
    val status: String = "pending",
    @SerialName("extracted_data") val data: kotlinx.serialization.json.JsonObject = kotlinx.serialization.json.JsonObject(emptyMap()),
    val summary: String? = null,
) {
    /** A short plain label such as "headache" or "ankle injury". */
    val label: String get() = (data["name"] as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() } ?: eventType.replace('_', ' ')

    /** What a saved chip says: the server's summary, else the plain fields, as on the website. */
    val saidAs: String get() = summary?.takeIf { it.isNotBlank() } ?: data.entries
        .filter { (k, _) -> !k.startsWith("_") && k !in setOf("assertion", "temporal", "status", "provenance", "date") }
        .mapNotNull { (k, v) -> (v as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() && it != "null" }?.let { "${k.replace('_', ' ')}: $it" } }
        .joinToString(" · ").ifEmpty { label }

    /** The kinds chat saves by itself (backend event_policy.AUTO_TYPES). Only these offer Undo. */
    val canUndo: Boolean get() = id != null && eventType in UNDOABLE
}

private val UNDOABLE = setOf("sleep", "hydration", "activity", "exercise", "weight", "mood", "stress", "food", "lifestyle", "wellness_checkin", "vital_sign")

@Serializable data class StoredMessage(
    val id: String,
    val role: String,
    val content: String,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("safety_level") val safetyLevel: String? = null,
    val safety: Safety? = null,
    val harbor: Harbor? = null,
    @SerialName("health_events") val healthEvents: List<ChatEvent> = emptyList(),
)

@Serializable data class ConversationRef(val id: String = "")

@Serializable data class LatestChat(
    val messages: List<StoredMessage> = emptyList(),
    @SerialName("has_more") val hasMore: Boolean = false,
    val conversation: ConversationRef? = null,
)

@Serializable data class DailyCompanion(
    val headline: String = "",
    @SerialName("safety_note") val safetyNote: String = "",
    val disclaimer: String = "",
    val focus: List<JsonElement> = emptyList(),
    @SerialName("data_gaps") val dataGaps: List<JsonElement> = emptyList(),
)

@Serializable data class DailyResponse(val companion: DailyCompanion = DailyCompanion())

@Serializable data class Association(
    val id: String = "",
    val text: String = "",
    val strength: String = "",
    val limitations: List<String> = emptyList(),
)

@Serializable data class AssociationsResponse(
    val insights: List<Association> = emptyList(),
    val gaps: List<JsonElement> = emptyList(),
    val notices: List<JsonElement> = emptyList(),
)

@Serializable data class Purpose(
    val id: String,
    val title: String = "",
    val description: String = "",
    @SerialName("text_hash") val textHash: String? = null,
    val available: Boolean = true,
    val granted: Boolean = false,
)

@Serializable data class ConsentsResponse(val purposes: List<Purpose> = emptyList())

@Serializable data class WeeklyItem(
    val id: String = "",
    val title: String = "",
    val description: String = "",
    @SerialName("confidence_label") val confidenceLabel: String = "",
)
@Serializable data class WeeklyBody(val insights: List<WeeklyItem> = emptyList())
@Serializable data class WeeklyResponse(val insights: WeeklyBody = WeeklyBody())

class VisitPrep(val questions: List<String>, val bring: List<String>)

class ReminderSettings(
    val push: Boolean,
    val pushAvailable: Boolean,
    val water: Boolean,
    val med: Boolean,
    val winddown: Boolean,
    val quiet: String?,
)

/** The parts of the menu the server decides. [sections] is null until it knows. */
data class Menu(val sections: Set<String>? = null, val quitShown: Boolean = false, val quitName: String = "Quit", val hidden: Set<String> = emptySet(), val cycleVisible: Boolean = true)
