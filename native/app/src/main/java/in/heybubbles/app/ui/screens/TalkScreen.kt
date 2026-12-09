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
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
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
import `in`.heybubbles.app.data.ChatEvent
import `in`.heybubbles.app.data.Harbor
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.ui.ChatBubbleIcon
import `in`.heybubbles.app.ui.components.BubbleGradient
import `in`.heybubbles.app.ui.components.Pill
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.components.Presence
import `in`.heybubbles.app.ui.theme.Bubbles
import java.util.UUID

data class Msg(
    val id: String, val fromUser: Boolean, val text: String, val urgent: Boolean = false, val consentAsk: Boolean = false, val failed: Boolean = false,
    /** A Safe Harbor reply (someone close to the person hurts or frightens them): drawn as plain text with its own help button and choices. */
    val harbor: Harbor? = null,
    /** Quick replies offered under this message (only the newest reply shows them). */
    val suggestions: List<String> = emptyList(),
    /** Things Bubbles picked up that still wait for the person's Save or Skip. */
    val asking: List<ChatEvent> = emptyList(),
    /** Extra cards from the server reply; only link, sure and save are drawn, anything else shows nothing. */
    val blocks: List<kotlinx.serialization.json.JsonElement> = emptyList(),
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
    private val _state = MutableStateFlow(TalkState())
    val state: StateFlow<TalkState> = _state
    private var conversationId: String? = null
    private var lastUserText: String? = null

    init { load() }

    fun load() = viewModelScope.launch {
        if (mode == "orbit") { _state.update { it.copy(loading = false, notice = null, msgs = emptyList()) }; return@launch }   // a Heart-to-heart starts as a blank thread of its own
        try {
            val latest = api.latestChat()
            conversationId = latest.conversation?.id?.ifBlank { null }
            _state.update { it.copy(loading = false, notice = null, msgs = latest.messages.map { m ->
                Msg(m.id, m.role == "user", m.content, urgent = m.safetyLevel == "RED", harbor = if (m.role == "user") null else m.harbor?.shown())
            }) }
        } catch (e: Exception) {
            _state.update { it.copy(loading = false, notice = e.friendly()) }
        }
    }

    fun send(text: String, again: Boolean = false) {
        val clean = text.trim()
        if (clean.isEmpty() || _state.value.sending) return
        lastUserText = clean
        if (!again) _state.update { it.copy(msgs = it.msgs + Msg(UUID.randomUUID().toString(), true, clean)) }
        // The reply bubble starts empty and fills as pieces arrive; the finished reply then takes its place.
        val streamId = UUID.randomUUID().toString()
        _state.update { it.copy(sending = true, notice = null, msgs = it.msgs + Msg(streamId, false, "")) }
        viewModelScope.launch {
            try {
                val s = api.chatStream(clean, UUID.randomUUID().toString(), conversationId, mode.takeIf { it == "orbit" }) { piece ->
                    _state.update { st -> st.copy(msgs = st.msgs.map { if (it.id == streamId) it.copy(text = it.text + piece) else it }) }
                }
                val r = s.reply
                conversationId = r.conversationId ?: conversationId
                val urgent = r.safety.level == "RED" || r.kind == "emergency"
                val streamed = _state.value.msgs.firstOrNull { it.id == streamId }?.text.orEmpty()
                val final = Msg(
                    r.messageId ?: streamId, false, if (s.replace) r.response else streamed.ifBlank { r.response }, urgent, r.consentAsk,
                    harbor = r.harbor?.shown(), suggestions = r.suggestions.filter { it.isNotBlank() && it != "Open in Heart-to-heart" }.take(3),
                    asking = r.healthEvents.filter { it.status == "pending" && it.id != null }, blocks = r.blocks,
                )
                _state.update { st -> st.copy(sending = false, msgs = st.msgs.map { if (it.id == streamId) final else it }) }
            } catch (e: Exception) {
                _state.update { it.copy(sending = false, notice = e.friendly(), msgs = it.msgs.filterNot { m -> m.id == streamId }) }
            }
        }
    }

    /** Save or Skip for the things asked about under a reply; the card goes away either way. */
    fun answerEvents(messageId: String, yes: Boolean) {
        val ids = _state.value.msgs.firstOrNull { it.id == messageId }?.asking?.mapNotNull { it.id }.orEmpty()
        _state.update { s -> s.copy(msgs = s.msgs.map { if (it.id == messageId) it.copy(asking = emptyList()) else it }) }
        viewModelScope.launch {
            try { api.confirmEvents(ids, yes) } catch (e: Exception) { _state.update { it.copy(notice = e.friendly()) } }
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

@Composable
fun TalkScreen(api: Api, mode: String = "talk", onBack: (() -> Unit)? = null) {
    val vm = viewModel<TalkViewModel>(key = "talk$mode${`in`.heybubbles.app.ui.LocalEpoch.current}") { TalkViewModel(api, mode) }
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
        if (mode == "orbit") ScreenTitle("Orbit", "Heart-to-heart") else ScreenTitle("Talk", "How are you today?")
        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                s.loading -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Typing() }
                s.msgs.isEmpty() && s.notice == null -> EmptyTalk { draft = it }
                else -> LazyColumn(state = list, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(s.msgs, key = { it.id }) { m ->
                        val harbor = m.harbor
                        if (harbor != null && !m.urgent) {
                            HarborReply(m, harbor, showChoices = !s.sending && m.id == s.msgs.last().id, onHelp = { helpFor = harbor }, onPick = { vm.send(it) })
                        } else {
                            Bubble(m)
                            if (harbor != null) HelpPill { helpFor = harbor }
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
                Pill("Try again", MaterialTheme.colorScheme.errorContainer, MaterialTheme.colorScheme.onErrorContainer) { if (s.msgs.isEmpty()) vm.load() else vm.send(s.msgs.last { m -> m.fromUser }.text, again = true) }
            }
        }
        Composer(draft, { draft = it }, enabled = !s.sending) {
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
private fun dial(context: Context, number: String) {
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
                m.text,
                Modifier.padding(start = 14.dp).semantics { contentDescription = "Bubbles said: " + m.text },
                style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface,
            )
        }
        HelpPill(onHelp)
        if (showChoices) harbor.actions.forEach { a ->
            Pill(a.label, MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.onSurface, Modifier.heightIn(min = 48.dp)) { onPick(a.label) }
        }
    }
}

@Composable
private fun HelpPill(onClick: () -> Unit) {
    Pill("People who can help", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant, Modifier.heightIn(min = 48.dp), onClick)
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

@Composable
private fun Bubble(m: Msg) {
    val mine = m.fromUser
    val shape = if (mine) RoundedCornerShape(22.dp, 22.dp, 6.dp, 22.dp) else RoundedCornerShape(22.dp, 22.dp, 22.dp, 6.dp)
    val bg = when {
        m.urgent -> Modifier.background(MaterialTheme.colorScheme.errorContainer, shape)
        mine -> Modifier.background(BubbleGradient, shape)
        else -> Modifier.background(MaterialTheme.colorScheme.surface, shape)
    }
    val ink = when {
        m.urgent -> MaterialTheme.colorScheme.onErrorContainer
        mine -> Color.White
        else -> MaterialTheme.colorScheme.onSurface
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
        Text(
            m.text,
            Modifier.widthIn(max = 320.dp).then(bg).padding(horizontal = 16.dp, vertical = 12.dp)
                .semantics { contentDescription = (if (mine) "You said: " else if (m.urgent) "Urgent, Bubbles said: " else "Bubbles said: ") + m.text },
            style = MaterialTheme.typography.bodyLarge, color = ink,
        )
    }
    m.blocks.forEach { ReplyBlock(it) }
}

/** A card from the server reply. Only link, sure and save are drawn; chart and unknown types show nothing. */
@Composable
private fun ReplyBlock(block: kotlinx.serialization.json.JsonElement) {
    val obj = block as? kotlinx.serialization.json.JsonObject ?: return
    val text = (obj["text"] as? kotlinx.serialization.json.JsonPrimitive)?.content.orEmpty()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    when ((obj["type"] as? kotlinx.serialization.json.JsonPrimitive)?.content) {
        "sure", "save" -> if (text.isNotBlank()) Text(text, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        "link" -> {
            val url = (obj["url"] as? kotlinx.serialization.json.JsonPrimitive)?.content
            if (url != null && url.startsWith("https://")) {
                androidx.compose.material3.TextButton(
                    onClick = { ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url))) },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text(text.ifBlank { "Open link" }) }
            }
        }
    }
}

@Composable
private fun EventAsk(items: List<ChatEvent>, onSave: () -> Unit, onSkip: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 2.dp)) {
        Text("Save to your record: " + items.joinToString(", ") { it.label }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill("Save", MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer, onClick = onSave)
            Pill("Skip", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant, onClick = onSkip)
        }
    }
}

@Composable
private fun ConsentRow(onYes: () -> Unit, onNo: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Pill("Yes, use outside AI", MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer, onClick = onYes)
        Pill("Not now", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant, onClick = onNo)
    }
}

@Composable
private fun Composer(value: String, onChange: (String) -> Unit, enabled: Boolean, onSend: () -> Unit) {
    val can = enabled && value.isNotBlank()
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextField(
            value, onChange, Modifier.weight(1f).heightIn(min = 52.dp),
            placeholder = { Text("Tell me anything…", style = MaterialTheme.typography.bodyLarge) },
            shape = RoundedCornerShape(26.dp), maxLines = 5,
            colors = TextFieldDefaults.colors(
                focusedContainerColor = MaterialTheme.colorScheme.surface, unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
            ),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Default),
        )
        Box(
            Modifier.size(52.dp).background(if (can) BubbleGradient else androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.surfaceVariant), CircleShape)
                .clickable(enabled = can, role = Role.Button, onClickLabel = "Send", onClick = onSend),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = if (can) Color.White else MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Typing() {
    val t = rememberInfiniteTransition(label = "typing")
    Row(
        Modifier.background(MaterialTheme.colorScheme.surface, RoundedCornerShape(22.dp)).padding(horizontal = 16.dp, vertical = 16.dp)
            .semantics { contentDescription = "Bubbles is typing" },
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        repeat(3) { i ->
            val a by t.animateFloat(0.25f, 1f, infiniteRepeatable(tween(600, delayMillis = i * 150), RepeatMode.Reverse), label = "dot$i")
            Box(Modifier.size(8.dp).background(Bubbles.Pink.copy(alpha = a), CircleShape))
        }
    }
}

@Composable
private fun EmptyTalk(onPick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Presence()
        Text("Start with whatever's on your mind", Modifier.padding(top = 16.dp), style = MaterialTheme.typography.titleLarge)
        Text("Log in plain words, in English, Hinglish or Hindi.", Modifier.padding(top = 4.dp, bottom = 16.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        listOf("Slept 7 hours", "2 rotis, dal and curd", "Cramps since morning", "Drank 2 glasses of water").forEach {
            Pill(it, MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.onSurface, Modifier.padding(vertical = 4.dp)) { onPick(it) }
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
