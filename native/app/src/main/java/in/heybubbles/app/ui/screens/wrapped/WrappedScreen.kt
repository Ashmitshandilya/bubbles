package `in`.heybubbles.app.ui.screens.wrapped

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Wrapped
import `in`.heybubbles.app.data.WrappedCard
import `in`.heybubbles.app.data.WrappedScreenPage
import `in`.heybubbles.app.data.countLabel
import `in`.heybubbles.app.data.opensOnLabel
import `in`.heybubbles.app.data.parseWrapped
import `in`.heybubbles.app.data.tapDirection
import `in`.heybubbles.app.data.wrappedPages
import `in`.heybubbles.app.data.wrappedStep
import `in`.heybubbles.app.data.wrappedWindow
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.screens.calm.motionOff
import `in`.heybubbles.app.ui.screens.fitness.Load
import `in`.heybubbles.app.ui.screens.fitness.rememberLoad
import `in`.heybubbles.app.ui.theme.look

/** How long one screen stays when it plays by itself. */
private const val SCREEN_MS = 7000L

private fun seenPrefs(context: Context) = context.getSharedPreferences("bubbles.wrapped", Context.MODE_PRIVATE)

/** The year whose Wrapped is open and not yet looked at, or null. */
fun unseenWrapped(context: Context): Int? = wrappedWindow(LocalDate.now()).takeIf { it.open && !seenPrefs(context).getBoolean("seen${it.year}", false) }?.year

/** A year with Bubbles in counts: tap or swipe through it, or read it as a list when the phone's animations are off. */
@Composable
fun WrappedScreen(api: Api, onBack: () -> Unit) {
    BackHandler { onBack() }
    val loader = rememberLoad(api, "/me/wrapped")
    val wrapped = (loader.state as? Load.Ready)?.let { parseWrapped(it.data) }
    when {
        loader.state is Load.Loading -> State("Putting your year together", "One moment.", onBack) { Skeleton(Modifier.fillMaxWidth().height(120.dp)) }
        wrapped == null -> State("Wrapped did not load", "Nothing is lost. Check your connection and try again.", onBack) { PillButton("Try again", onClick = loader.reload) }
        wrapped.state == "closed" -> State("Wrapped opens on ${opensOnLabel(wrapped.opensOn)}", "Your look back at the year shows up here from then until the end of January.", onBack)
        wrapped.state == "hold" -> State("Your Wrapped can wait", "It stays open until the end of January, so there is no hurry. Whenever you want it, it will be here.", onBack)
        wrapped.state == "thin" -> State("Not enough days yet", "Wrapped needs a couple of weeks with Bubbles to say anything true. Come back after a few more days: it stays open until the end of January.", onBack)
        wrapped.state != "ready" || wrapped.cards.isEmpty() -> State("Wrapped could not be put together", "Part of your year could not be read just now, and Bubbles would rather show nothing than a number that is too small. Nothing is lost.", onBack) {
            PillButton("Try again", onClick = loader.reload)
        }
        else -> {
            val context = LocalContext.current
            LaunchedEffect(wrapped.year) { seenPrefs(context).edit().putBoolean("seen${wrapped.year}", true).apply() }
            val still = motionOff()
            var asked by rememberSaveable { mutableStateOf<Boolean?>(null) }
            if (asked ?: still) ListView(wrapped, onStory = { asked = false }, onBack) else Story(wrapped, onList = { asked = true }, onBack)
        }
    }
}

@Composable
private fun State(title: String, lede: String, onBack: () -> Unit, extra: @Composable () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        ScreenTitle("Bubbles Wrapped", title)
        Column(Modifier.padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Body(lede)
            extra()
            PillButton("Back to Today", kind = ButtonKind.Secondary, onClick = onBack)
        }
    }
}

@Composable
private fun ListView(wrapped: Wrapped, onStory: () -> Unit, onBack: () -> Unit) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(36.dp)) {
        PillButton("Close", kind = ButtonKind.Quiet, onClick = onBack)
        wrappedPages(wrapped, list = true).forEach { Page(wrapped, it, current = true, onBack) }
        PillButton("Tap through instead", kind = ButtonKind.Quiet, onClick = onStory)
    }
}

@Composable
private fun Story(wrapped: Wrapped, onList: () -> Unit, onBack: () -> Unit) {
    val pages = wrappedPages(wrapped, list = false)
    val pager = rememberPagerState { pages.size }
    val scope = rememberCoroutineScope()
    var playing by rememberSaveable { mutableStateOf(true) }
    var holding by remember { mutableStateOf(false) }
    val last = pages.size - 1

    LaunchedEffect(pager.currentPage, playing, holding) {
        if (!playing || holding || pager.currentPage >= last) return@LaunchedEffect
        delay(SCREEN_MS)
        pager.animateScrollToPage(pager.currentPage + 1)
    }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            pages.indices.forEach { i ->
                Box(Modifier.weight(1f).height(4.dp).clip(CircleShape).background(if (i <= pager.currentPage) look.accent else look.lineStrong))
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("${pager.currentPage + 1} of ${pages.size}", Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = look.muted)
            if (pager.currentPage < last) PillButton(if (playing) "Pause" else "Play", kind = ButtonKind.Quiet) { playing = !playing }
            PillButton("List", kind = ButtonKind.Quiet, onClick = onList)
            PillButton("Close", kind = ButtonKind.Quiet, onClick = onBack)
        }
        HorizontalPager(pager, Modifier.weight(1f).semantics { contentDescription = "${wrapped.title}, story" }) { index ->
            Column(
                Modifier.fillMaxSize()
                    .pointerInput(index) {
                        detectTapGestures(
                            // Holding a finger on the screen stops the clock while someone reads.
                            onPress = { holding = true; tryAwaitRelease(); holding = false },
                            onTap = { at -> scope.launch { pager.animateScrollToPage(wrappedStep(index, pages.size, tapDirection(at.x, size.width.toFloat()))) } },
                        )
                    }
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 28.dp, vertical = 32.dp),
            ) { Page(wrapped, pages[index], current = pager.settledPage == index, onBack) }
        }
    }
}

@Composable
private fun Page(wrapped: Wrapped, page: WrappedScreenPage, current: Boolean, onBack: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        when (page) {
            is WrappedScreenPage.One -> CardPage(page.card, current)
            is WrappedScreenPage.Words -> {
                Eyebrow("Bubbles Wrapped", color = look.accent)
                Text(page.title, style = MaterialTheme.typography.displaySmall, color = look.title)
                Body(page.line)
                if (page.finale) Finale(wrapped, onBack)
            }
        }
    }
}

/** The big number counts up once when its screen arrives; it never counts when animations are off. */
@Composable
private fun CardPage(card: WrappedCard, current: Boolean) {
    Eyebrow(card.kicker, color = look.accent)
    val lead = card.lead
    if (lead.number != null) {
        val shown by animateIntAsState(if (current) Math.round(lead.number).toInt() else 0, tween(if (motionOff()) 0 else 900), label = "count")
        Text(
            countLabel(shown.toDouble()), Modifier.semantics { contentDescription = countLabel(lead.number) },
            style = MaterialTheme.typography.displayLarge, color = look.title,
        )
        lead.unit?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = look.muted) }
    } else {
        Text(lead.text ?: lead.label, style = MaterialTheme.typography.displaySmall, color = look.title)
    }
    Body(card.line)
    card.items.forEach { Body("• $it") }
    card.stats.forEach { s ->
        Column {
            Small(s.label)
            Text(
                (s.number?.let(::countLabel) ?: s.text.orEmpty()) + if (s.number != null && s.unit != null) " ${s.unit}" else "",
                style = MaterialTheme.typography.titleLarge,
            )
        }
    }
    card.note?.let { Small(it) }
}

@Composable
private fun Finale(wrapped: Wrapped, onBack: () -> Unit) {
    val context = LocalContext.current
    var problem by remember { mutableStateOf<String?>(null) }
    if (wrapped.share.isNotEmpty()) {
        val card = remember(wrapped) { drawShareCard(context, wrapped.title, wrapped.share) }
        Image(card.asImageBitmap(), "Your share card: how often you were here, with no health details on it.", Modifier.size(width = 176.dp, height = 313.dp).clip(MaterialTheme.shapes.medium))
        Small("Made on this phone from a few counts of days. Nothing is uploaded, and no health details are on it.")
        PillButton("Share or save the card") { problem = if (shareCard(context, card, wrapped.year)) null else "Could not share the card. Please try again." }
        Problem(problem)
    }
    PillButton("Back to Today", kind = ButtonKind.Secondary, onClick = onBack)
}
