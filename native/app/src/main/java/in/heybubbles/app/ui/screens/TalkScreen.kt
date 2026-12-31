package `in`.heybubbles.app.ui.screens

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.view.WindowManager
import android.widget.Toast
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.TextButton
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.CallLine
import `in`.heybubbles.app.data.ChatEvent
import `in`.heybubbles.app.data.Harbor
import `in`.heybubbles.app.data.ReplyText
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.Voice
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.quitLink
import `in`.heybubbles.app.ui.ChatBubbleIcon
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Mascot
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import java.util.UUID

data class Msg(
    val id: String, val fromUser: Boolean, val text: String, val urgent: Boolean = false, val consentAsk: Boolean = false, val failed: Boolean = false,
    /** A Safe Harbor reply (someone close to the person hurts or frightens them): drawn as plain text with its own help button and choices. */
    val harbor: Harbor? = null,
    /** Quick replies offered under this message (only the newest reply shows them). */
    val suggestions: List<String> = emptyList(),
    /** Things Bubbles picked up that still wait for the person's Save or Skip. */
    val asking: List<ChatEvent> = emptyList(),
    /** Numbers an urgent reply offers to call, as buttons under it. */
    val call: List<CallLine> = emptyList(),
    /** What was saved from the person's words, shown as chips; chat's own plain saves can be undone. */
    val saved: List<ChatEvent> = emptyList(),
    val removed: Int = 0,
    val savedError: String? = null,
    val caution: Boolean = false,
)

/** The screen hides itself from screenshots and the recent-apps preview while a Safe Harbor reply is in the conversation. */
fun keepsSecret(msgs: List<Msg>): Boolean = msgs.any { it.harbor != null }

data class TalkState(
    val loading: Boolean = true,
    val msgs: List<Msg> = emptyList(),
    val sending: Boolean = false,
    val notice: String? = null,
)

class TalkViewModel(private val api: Api, private val mode: String = "talk") : ViewModel() {
    /** Told the event types that were saved or taken back, so the screen can read those trackers again. */
    var onRecordChanged: (Set<String>) -> Unit = {}
    private val _state = MutableStateFlow(TalkState())
    val state: StateFlow<TalkState> = _state
    private var conversationId: String? = null
    private var lastUserText: String? = null
    /** A question handed over from another screen, held until the latest chat is open so it lands in that chat. */
    private var queued: String? = null

    init { load() }

    fun ask(text: String) { if (_state.value.loading || _state.value.sending) queued = text else send(text) }

    fun load() = viewModelScope.launch {
        if (mode == "orbit") { _state.update { it.copy(loading = false, notice = null, msgs = emptyList()) }; return@launch }   // a Heart-to-heart starts as a blank thread of its own
        try {
            val latest = api.latestChat()
            conversationId = latest.conversation?.id?.ifBlank { null }
            _state.update { it.copy(loading = false, notice = null, msgs = latest.messages.map { m ->
                Msg(m.id, m.role == "user", m.content, urgent = m.safetyLevel == "RED", call = m.safety?.call.orEmpty(), harbor = if (m.role == "user") null else m.harbor?.shown(),
                    saved = m.healthEvents.filter { it.status == "confirmed" && it.id != null }, caution = m.safetyLevel == "AMBER")
            }) }
            queued?.let { queued = null; send(it) }
        } catch (e: Exception) {
            _state.update { it.copy(loading = false, notice = e.friendly()) }
        }
    }

    fun send(text: String, again: Boolean = false) {
        val clean = text.trim()
        if (clean.isEmpty() || _state.value.sending) return
        lastUserText = clean
        if (!again) _state.update { it.copy(msgs = it.msgs + Msg(UUID.randomUUID().toString(), true, clean)) }
        _state.update { it.copy(sending = true, notice = null) }
        viewModelScope.launch {
            try {
                val r = api.chat(clean, UUID.randomUUID().toString(), conversationId, mode.takeIf { it == "orbit" })
                conversationId = r.conversationId ?: conversationId
                val urgent = r.safety.level == "RED" || r.kind == "emergency"
                val saved = r.healthEvents.filter { it.status == "confirmed" && it.id != null }
                if (saved.isNotEmpty()) onRecordChanged(saved.map { it.eventType }.toSet())
                _state.update { it.copy(sending = false, msgs = it.msgs + Msg(r.messageId ?: UUID.randomUUID().toString(), false, r.response, urgent, r.consentAsk, harbor = r.harbor?.shown(), suggestions = r.suggestions.filter { it.isNotBlank() && it != "Open in Heart-to-heart" }.take(3), asking = r.healthEvents.filter { it.status == "pending" && it.id != null }, saved = saved, caution = r.safety.level == "AMBER", call = r.safety.call)) }
            } catch (e: Exception) {
                _state.update { it.copy(sending = false, notice = e.friendly()) }
            }
        }
    }

    /** Save or Skip for the things asked about under a reply; the card goes away either way. */
    fun answerEvents(messageId: String, yes: Boolean) {
        val asked = _state.value.msgs.firstOrNull { it.id == messageId }?.asking.orEmpty()
        _state.update { s -> s.copy(msgs = s.msgs.map { if (it.id == messageId) it.copy(asking = emptyList()) else it }) }
        viewModelScope.launch {
            try {
                api.confirmEvents(asked.mapNotNull { it.id }, yes)
                if (yes && asked.isNotEmpty()) {
                    _state.update { s -> s.copy(msgs = s.msgs.map { if (it.id == messageId) it.copy(saved = it.saved + asked) else it }) }
                    onRecordChanged(asked.map { it.eventType }.toSet())
                }
            } catch (e: Exception) { _state.update { it.copy(notice = e.friendly()) } }
        }
    }

    /** Takes back one saved chip: the server removes its tracker row, record row and memory. */
    fun undo(messageId: String, event: ChatEvent) {
        val id = event.id ?: return
        fun change(to: (Msg) -> Msg) = _state.update { s -> s.copy(msgs = s.msgs.map { if (it.id == messageId) to(it) else it }) }
        change { it.copy(savedError = null) }
        viewModelScope.launch {
            try {
                api.undoSaved(id)
                change { m -> m.copy(saved = m.saved.filter { it.id != id }, removed = m.removed + 1) }
                onRecordChanged(setOf(event.eventType))
            } catch (e: Exception) { change { it.copy(savedError = e.friendly()) } }
        }
    }

    /** "Yes" to the outside-AI ask: record it with the server, then ask the same question again. */
    fun answerConsent(yes: Boolean) {
        _state.update { s -> s.copy(msgs = s.msgs.map { if (it.consentAsk) it.copy(consentAsk = false) else it }) }
        viewModelScope.launch {
            try {
                api.answerChatConsent(yes)
                if (yes) lastUserText?.let { send(it, again = true) }
            } catch (e: Exception) {
                _state.update { it.copy(notice = e.friendly()) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TalkScreen(
    api: Api, mode: String = "talk", onBack: (() -> Unit)? = null, ask: String? = null, onAsked: () -> Unit = {}, onOpenQuit: ((String) -> Unit)? = null,
    repo: Repo? = null, onOpenTracker: (String) -> Unit = {}, onOpenCycle: () -> Unit = {},
) {
    val vm = viewModel<TalkViewModel>(key = "talk$mode${`in`.heybubbles.app.ui.LocalEpoch.current}") { TalkViewModel(api, mode) }
    val scope = rememberCoroutineScope()
    vm.onRecordChanged = { types -> if (repo != null) scope.launch { slugsFor(types).forEach { repo.reload(it) } } }
    LaunchedEffect(ask) { if (ask != null) { vm.ask(ask); onAsked() } }
    if (onBack != null) androidx.activity.compose.BackHandler { onBack() }
    val s by vm.state.collectAsState()
    val list = rememberLazyListState()
    val haptic = LocalHapticFeedback.current
    var draft by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf("") }
    var helpFor by remember { mutableStateOf<Harbor?>(null) }

    // FLAG_SECURE: no screenshots and a blank recent-apps card while this screen holds a Safe Harbor reply. Cleared when the screen is left.
    val secret = keepsSecret(s.msgs)
    val view = LocalView.current
    DisposableEffect(secret) {
        val window = view.context.findActivity()?.window
        if (secret) window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { if (secret) window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }

    LaunchedEffect(s.msgs.size, s.sending) {
        val last = s.msgs.size + (if (s.sending) 1 else 0) - 1
        if (last >= 0) list.animateScrollToItem(last)
    }

    Column(Modifier.fillMaxWidth().imePadding()) {
        // While typing, the title makes room for the conversation.
        if (!WindowInsets.isImeVisible) { if (mode == "orbit") ScreenTitle("Orbit", "Heart-to-heart") else ScreenTitle("Tell", "How are you today?") }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                s.loading -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Typing() }
                s.msgs.isEmpty() && s.notice == null -> EmptyTalk { draft = it }
                else -> LazyColumn(state = list, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(s.msgs, key = { it.id }) { m ->
                        val harbor = m.harbor
                        // What was saved sits right under the person's own words, above the reply, so it is seen with the keyboard open.
                        if (m.saved.isNotEmpty() || m.removed > 0) SavedChips(m, onUndo = { vm.undo(m.id, it) })
                        if (harbor != null && !m.urgent) {
                            HarborReply(m, harbor, showChoices = !s.sending && m.id == s.msgs.last().id, onHelp = { helpFor = harbor }, onPick = { vm.send(it) })
                        } else {
                            Bubble(if (m.fromUser || onOpenQuit == null) m else m.copy(text = ReplyText.withoutButtonLines(m.text) { quitLink(it) != null }))
                            if (m.urgent && m.call.isNotEmpty()) CallButtons(m.call)
                            if (harbor != null) HelpPill { helpFor = harbor }
                            // A reply that points at the Quit page gets it as a button.
                            if (!m.fromUser && onOpenQuit != null) ReplyText.links(m.text).filter { quitLink(it.second) != null }.forEach { (label, path) ->
                                PillButton(label, kind = ButtonKind.Secondary) { onOpenQuit(path) }
                            }
                        }
                        if (m.asking.isNotEmpty()) EventAsk(m.asking, onSave = { vm.answerEvents(m.id, true) }, onSkip = { vm.answerEvents(m.id, false) })
                        if (m.consentAsk) ConsentRow(onYes = { vm.answerConsent(true) }, onNo = { vm.answerConsent(false) })
                        if (!s.sending && m.id == s.msgs.last().id && !m.fromUser && m.suggestions.isNotEmpty() && !m.consentAsk && !m.urgent) {
                            Suggestions(m.suggestions, onPick = { vm.send(it) })
                        }
                    }
                    if (s.sending) item { Row(Modifier.padding(start = 4.dp)) { Typing() } }
                }
            }
        }
        s.notice?.let {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
                Text(it, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
                PillButton("Try again", kind = ButtonKind.Secondary) { if (s.msgs.isEmpty()) vm.load() else vm.send(s.msgs.last { m -> m.fromUser }.text, again = true) }
            }
        }
        // The tray, as on the website: not in Heart-to-heart, nor under an urgent, caution or Safe Harbor reply.
        val last = s.msgs.lastOrNull { !it.fromUser }
        // Calm: no tray and no night voice.
        val calm = mode == "orbit" || last?.let { it.urgent || it.caution || it.harbor != null } == true
        if (repo != null && !calm) {
            val menu by repo.menu.collectAsState()
            Tray(api, repo, Voice(look.dark), s.msgs.size, remember(s.sending) { api.cachedToday()?.shortcuts.orEmpty() },
                cycle = menu.cycleVisible && menu.sections?.contains("cycle") == true, onOpenTracker = onOpenTracker, onOpenCycle = onOpenCycle)
        }
        Composer(draft, { draft = it }, Voice(look.dark && !calm).say, enabled = !s.sending) {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            vm.send(draft); draft = ""
        }
    }

    helpFor?.let { HelpSheet(it) { helpFor = null } }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/** Opens the phone app with the number filled in. It never dials by itself: the person presses call. */
internal fun dial(context: Context, number: String) {
    try {
        context.startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(context, "This device has no phone app. The number is $number.", Toast.LENGTH_LONG).show()
    }
}

/** A Safe Harbor reply: plain text, no bubble, no mascot, no tint. One quiet button for the people who can help, then the choices. */
@Composable
private fun HarborReply(m: Msg, harbor: Harbor, showChoices: Boolean, onHelp: () -> Unit, onPick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(2.dp).fillMaxHeight().background(MaterialTheme.colorScheme.outline))
            Text(
                drawn(m),
                Modifier.padding(start = 14.dp).semantics { contentDescription = "Bubbles said: " + ReplyText.plain(m.text) },
                style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface,
            )
        }
        HelpPill(onHelp)
        if (showChoices) harbor.actions.forEach { a ->
            PillButton(a.label, kind = ButtonKind.Secondary) { onPick(a.label) }
        }
    }
}

@Composable
private fun HelpPill(onClick: () -> Unit) {
    PillButton("People who can help", kind = ButtonKind.Secondary, onClick = onClick)
}

/** Every resource with a Call button that opens the dialler. A row with no number (a local number, a person you trust) is words only. */
@Composable
private fun HelpSheet(harbor: Harbor, onClose: () -> Unit) {
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("People who can help") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                harbor.resources.forEach { r ->
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(r.name, style = MaterialTheme.typography.titleSmall)
                        if (r.note.isNotBlank()) Text(r.note, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (r.number.isNotEmpty()) Button({ dial(context, r.number) }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Call ${r.number}") }
                    }
                }
                Text("Nothing is dialled for you. You choose whether to call.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
        confirmButton = { TextButton(onClose) { Text("Close") } },
    )
}

/** A reply with its headings and bold drawn as bold. What the person typed is shown exactly as typed. */
private fun drawn(m: Msg): AnnotatedString = buildAnnotatedString {
    if (m.fromUser) append(m.text) else ReplyText.spans(m.text).forEach { span ->
        if (span.strong) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(span.text) } else append(span.text)
    }
}

/** Tap-to-call under an urgent reply. The phone's dialer opens with the number; nothing dials by itself. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CallButtons(lines: List<CallLine>) {
    val context = LocalContext.current
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        lines.forEach { line ->
            val dial = line.number.filter { it.isDigit() || it == '+' }
            if (dial.isNotEmpty()) PillButton("Call ${line.number}", Modifier.semantics { contentDescription = "Call ${line.name}, ${line.number}" }, kind = ButtonKind.Danger) {
                try { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$dial"))) } catch (_: ActivityNotFoundException) { }
            }
        }
    }
}

@Composable
private fun Bubble(m: Msg) {
    val mine = m.fromUser
    val look = look
    val shape = if (mine) RoundedCornerShape(20.dp, 20.dp, 8.dp, 20.dp) else RoundedCornerShape(20.dp, 20.dp, 20.dp, 8.dp)
    val bg = when {
        m.urgent -> Modifier.background(MaterialTheme.colorScheme.errorContainer, shape).border(1.dp, look.urgent, shape)
        mine -> Modifier.background(look.wash(look.of(Hue.Violet)).compositeOver(look.bg), shape)
        else -> Modifier.background(look.surface, shape).border(1.dp, look.line, shape)
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
        Text(
            drawn(m),
            Modifier.widthIn(max = 320.dp).then(bg).padding(horizontal = 16.dp, vertical = 12.dp)
                .semantics { contentDescription = if (mine) "You said: " + m.text else (if (m.urgent) "Urgent, Bubbles said: " else "Bubbles said: ") + ReplyText.plain(m.text) },
            style = MaterialTheme.typography.bodyLarge, color = look.ink,
        )
    }
}

/** What chat saved from the message, one chip each; the plain saves can be taken back. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SavedChips(m: Msg, onUndo: (ChatEvent) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 2.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (m.saved.isEmpty()) Text("Removed. Nothing from this message is saved.", style = MaterialTheme.typography.bodyMedium, color = look.muted)
        else {
            Text("Saved", style = MaterialTheme.typography.labelMedium, color = look.of(Hue.Mint))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                m.saved.forEach { e ->
                    Row(Modifier.background(look.surface, CircleShape).border(1.dp, look.line, CircleShape).padding(start = 14.dp, end = if (e.canUndo) 2.dp else 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(e.saidAs, Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.bodyMedium)
                        if (e.canUndo) TextButton({ onUndo(e) }, Modifier.semantics { contentDescription = "Undo ${e.saidAs}" }) { Text("Undo") }
                    }
                }
            }
        }
        m.savedError?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
    }
}

/** The trackers that hold each kind of thing chat saves. */
private fun slugsFor(types: Set<String>): Set<String> = types.mapNotNull {
    when (it) {
        "sleep" -> "sleep"
        "hydration" -> "hydration"
        "activity", "exercise" -> "activity"
        "weight" -> "weight"
        "mood", "stress", "wellness_checkin" -> "mood"
        "food" -> "nutrition"
        "vital_sign" -> "vitals"
        "symptom" -> "symptoms"
        else -> null
    }
}.toSet()

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EventAsk(items: List<ChatEvent>, onSave: () -> Unit, onSkip: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 2.dp)) {
        Text("Save to your record: " + items.joinToString(", ") { it.label }, style = MaterialTheme.typography.bodyMedium, color = look.muted)
        FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillButton("Save", kind = ButtonKind.Secondary, onClick = onSave)
            PillButton("Skip", kind = ButtonKind.Quiet, onClick = onSkip)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ConsentRow(onYes: () -> Unit, onNo: () -> Unit) {
    FlowRow(Modifier.fillMaxWidth().padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PillButton("Yes, use outside AI", kind = ButtonKind.Secondary, onClick = onYes)
        PillButton("Not now", kind = ButtonKind.Quiet, onClick = onNo)
    }
}

@Composable
private fun Composer(value: String, onChange: (String) -> Unit, hint: String, enabled: Boolean, onSend: () -> Unit) {
    val can = enabled && value.isNotBlank()
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value, onChange, Modifier.weight(1f).heightIn(min = 52.dp),
            placeholder = { Text(hint, style = MaterialTheme.typography.bodyLarge) },
            shape = RoundedCornerShape(26.dp), maxLines = 5,
            colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = look.surface, unfocusedContainerColor = look.surface),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Default),
        )
        Box(
            Modifier.size(52.dp).background(if (can) look.accent else look.raised, CircleShape)
                .clickable(enabled = can, role = Role.Button, onClickLabel = "Send", onClick = onSend),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = if (can) look.onAccent else look.muted)
        }
    }
}

@Composable
private fun Typing() {
    val t = rememberInfiniteTransition(label = "typing")
    val dot = look.accent
    Row(
        Modifier.background(look.surface, RoundedCornerShape(22.dp)).padding(horizontal = 16.dp, vertical = 16.dp)
            .semantics { contentDescription = "Bubbles is typing" },
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        repeat(3) { i ->
            val a by t.animateFloat(0.25f, 1f, infiniteRepeatable(tween(600, delayMillis = i * 150), RepeatMode.Reverse), label = "dot$i")
            Box(Modifier.size(8.dp).background(dot.copy(alpha = a), CircleShape))
        }
    }
}

@Composable
private fun EmptyTalk(onPick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Mascot(96.dp, title = "Bubbles the unicorn", attitude = true)
        Text("Start with whatever's on your mind", Modifier.padding(top = 16.dp), style = MaterialTheme.typography.titleLarge)
        Text("Log in plain words, in English, Hinglish or Hindi.", Modifier.padding(top = 4.dp, bottom = 16.dp), style = MaterialTheme.typography.bodyMedium, color = look.muted)
        listOf("Slept 7 hours", "2 rotis, dal and curd", "Cramps since morning", "Drank 2 glasses of water").forEach {
            PillButton(it, kind = ButtonKind.Secondary) { onPick(it) }
        }
    }
}


/** Quick replies under the newest reply: quiet text buttons, not tinted pills (plan 5.6). */
@Composable
private fun Suggestions(items: List<String>, onPick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(start = 4.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) {
        items.forEach { text ->
            androidx.compose.material3.TextButton(onClick = { onPick(text) }) { Text(text, style = MaterialTheme.typography.bodyMedium) }
        }
    }
}
