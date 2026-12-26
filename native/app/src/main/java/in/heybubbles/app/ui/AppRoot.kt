package `in`.heybubbles.app.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.size
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.ui.draw.shadow
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.Session
import `in`.heybubbles.app.ui.components.BubblesBackground
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.screens.CareScreen
import `in`.heybubbles.app.ui.screens.CommunityScreen
import `in`.heybubbles.app.ui.screens.CycleScreen
import `in`.heybubbles.app.ui.screens.LoginScreen
import `in`.heybubbles.app.ui.screens.PatternsScreen
import `in`.heybubbles.app.ui.screens.MeScreen
import `in`.heybubbles.app.ui.screens.OnboardingScreen
import `in`.heybubbles.app.ui.screens.TalkScreen
import `in`.heybubbles.app.ui.screens.TodayScreen
import `in`.heybubbles.app.ui.screens.TrackScreen
import `in`.heybubbles.app.ui.theme.look

private enum class Tab(val label: String, val icon: ImageVector) {
    Today("Today", Icons.Rounded.Home),
    Talk("Talk", ChatBubbleIcon),
    Track("Track", TrackIcon),
    Me("Me", Icons.Rounded.Person),
}

@Composable
fun AppRoot(api: Api, session: Session, repo: Repo) {
    val signedIn by session.signedIn.collectAsState()
    val epoch = session.epoch
    androidx.compose.runtime.LaunchedEffect(signedIn) { if (!signedIn) repo.clear() }
    androidx.compose.runtime.CompositionLocalProvider(LocalEpoch provides epoch) {
        BubblesBackground {
            Crossfade(signedIn, label = "auth") { yes ->
                if (!yes) LoginScreen(api) else Gate(api, repo, session)
            }
        }
    }
}

/** Changes on every sign-out; screens use it as a view-model key so one person's data is never shown to the next. */
val LocalEpoch = androidx.compose.runtime.compositionLocalOf { 0 }

/** After sign-in: finished setup goes to the app, an unfinished one to first-run setup (the same rule as the website). */
@Composable
private fun Gate(api: Api, repo: Repo, session: Session) {
    var done by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<Boolean?>(null) }
    var failed by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var attempt by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(0) }
    androidx.compose.runtime.LaunchedEffect(attempt) {
        failed = false
        try { done = api.onboardingState().complete } catch (_: Exception) { failed = true }
    }
    when {
        done == true -> Home(api, repo, session)
        done == false -> OnboardingScreen(api, onFinished = { done = true }, onSignOut = { api.signOut() })
        failed -> Column(Modifier.fillMaxSize().statusBarsPadding().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Can't reach Bubbles. Check your connection.", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error)
            PillButton("Try again", Modifier.padding(top = 16.dp)) { attempt++ }
        }
        else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Getting your day ready…", style = MaterialTheme.typography.titleLarge) }
    }
}

@Composable
private fun Home(api: Api, repo: Repo, session: Session) {
    var tab by rememberSaveable { mutableStateOf(Tab.Today) }
    var startSlug by rememberSaveable { mutableStateOf<String?>(null) }
    var talkAsk by rememberSaveable { mutableStateOf<String?>(null) }
    var section by rememberSaveable { mutableStateOf<String?>(null) }
    var quitPath by rememberSaveable { mutableStateOf("/quit") }
    var tour by rememberSaveable { mutableStateOf(false) }
    val tourScope = androidx.compose.runtime.rememberCoroutineScope()
    androidx.compose.runtime.LaunchedEffect(Unit) { repo.loadSections() }
    val bodyMapOpen by repo.bodyMapOpen.collectAsState()
    // Entries saved while offline go out when the app opens and whenever a connection comes back.
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    androidx.compose.runtime.LaunchedEffect(Unit) { runCatching { repo.sync() } }
    androidx.compose.runtime.DisposableEffect(Unit) {
        val cm = appContext.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
        val callback = object : android.net.ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: android.net.Network) { tourScope.launch { runCatching { repo.sync() } } }
        }
        runCatching { cm?.registerDefaultNetworkCallback(callback) }
        onDispose { runCatching { cm?.unregisterNetworkCallback(callback) } }
    }
    // The tour starts once, the first time the app opens after setup; a failed check just means no tour this time.
    androidx.compose.runtime.LaunchedEffect(Unit) { runCatching { if (!api.tourSeen()) tour = true } }
    val context = androidx.compose.ui.platform.LocalContext.current
    // A phone that was connected keeps its token fresh (it can change), without asking again.
    androidx.compose.runtime.LaunchedEffect(Unit) { `in`.heybubbles.app.push.Push.refresh(context.applicationContext, api, session) }
    // A tapped reminder opens the matching place. Only the kind travels in the message, never anything about the person.
    val kind by `in`.heybubbles.app.push.Push.launchKind.collectAsState()
    androidx.compose.runtime.LaunchedEffect(kind) {
        when (kind) {
            null -> return@LaunchedEffect
            "water" -> { startSlug = "hydration"; tab = Tab.Track }
            "winddown" -> { startSlug = "sleep"; tab = Tab.Track }
            "med" -> { section = "care"; tab = Tab.Today }
            else -> tab = Tab.Today
        }
        `in`.heybubbles.app.push.Push.launchKind.value = null
    }
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            Box(Modifier.weight(1f)) {
                // Screens are kept alive when you switch (state is held in each screen's own view model), only one is shown.
                androidx.compose.animation.AnimatedContent(
                    targetState = section ?: tab.name,
                    transitionSpec = { (androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)) + androidx.compose.animation.slideInVertically(androidx.compose.animation.core.tween(260)) { it / 24 }) togetherWith androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(120)) },
                    label = "screen",
                ) { _ ->
                when {
                    section == "orbit" -> `in`.heybubbles.app.ui.screens.orbit.OrbitScreen(api, onBack = { section = null })
                    section == "cycle" -> CycleScreen(api, onBack = { section = null })
                    section == "patterns" -> PatternsScreen(api, onBack = { section = null })
                    section == "care" -> CareScreen(api, repo, onBack = { section = null })
                    section == "community" -> CommunityScreen(api, onBack = { section = null })
                    section == "body" -> `in`.heybubbles.app.ui.screens.BodyScreen(api, onBack = { section = null })
                    section == "fitness" -> `in`.heybubbles.app.ui.screens.fitness.FitnessScreen(api, onBack = { section = null })
                    section == "mind" -> `in`.heybubbles.app.ui.screens.mind.MindScreen(
                        api, onBack = { section = null },
                        onTalk = { talkAsk = it; section = null; tab = Tab.Talk },
                        onOpenMoodLog = { startSlug = "mood"; section = null; tab = Tab.Track },
                        onOpenBody = if (bodyMapOpen) ({ section = "body" }) else null,
                    )
                    section == "calm" -> `in`.heybubbles.app.ui.screens.calm.CalmScreen(api, onBack = { section = null })
                    section == "quit" -> {
                        val (urge, slip) = `in`.heybubbles.app.data.quitLink(quitPath) ?: (null to null)
                        `in`.heybubbles.app.ui.screens.quit.QuitScreen(
                            api, urge = urge, slip = slip,
                            onBack = { section = null; tourScope.launch { repo.loadSections() } },
                            onOpenChoices = { section = "choices" },
                        )
                    }
                    section == "choices" -> `in`.heybubbles.app.ui.screens.ChoicesScreen(api, onBack = { section = null }, onSignedOut = { api.signOut() })
                    section == "wrapped" -> `in`.heybubbles.app.ui.screens.wrapped.WrappedScreen(api, onBack = { section = null })
                    section == "winddown" -> `in`.heybubbles.app.ui.screens.calm.CalmScreen(api, onBack = { section = null }, start = "winddown")
                    else -> when (tab) {
                    Tab.Today -> TodayScreen(api, repo, onTalk = { tab = Tab.Talk }, onOpenTracker = { startSlug = it; tab = Tab.Track }, onOpenSection = { quitPath = "/quit"; section = it })
                    Tab.Talk -> TalkScreen(api, ask = talkAsk, onAsked = { talkAsk = null }, onOpenQuit = { quitPath = it; section = "quit" })
                    Tab.Track -> TrackScreen(api, repo, startSlug, onStartUsed = { startSlug = null })
                    Tab.Me -> MeScreen(api, session, repo, onReplayTour = { tour = true })
                    }
                }
                }
            }
            // Room for the floating bar below the content.
            Box(Modifier.navigationBarsPadding().padding(bottom = 88.dp))
        }
        FloatingBar(tab, onSelect = { section = null; tab = it }, Modifier.align(Alignment.BottomCenter))
        if (tour) `in`.heybubbles.app.ui.screens.TourOverlay { skipped ->
            tour = false
            tourScope.launch { runCatching { api.finishTour(skipped) } }
        }
    }
}

/** The floating dock: every place is named, the current one is lit, and Talk is the filled one. */
@Composable
private fun FloatingBar(selected: Tab, onSelect: (Tab) -> Unit, modifier: Modifier = Modifier) {
    val look = look
    val shape = CircleShape
    Box(
        modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()
            .shadow(if (look.dark) 0.dp else 12.dp, shape, ambientColor = look.accent.copy(alpha = 0.3f), spotColor = look.accent.copy(alpha = 0.3f))
            .background(look.surface, shape)
            .border(1.dp, look.lineStrong, shape),
    ) {
        Rule(Modifier.padding(horizontal = 40.dp))
        Row(Modifier.fillMaxWidth().padding(6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Tab.entries.forEach { t ->
                val on = t == selected
                val ink = if (on) look.accent else look.muted
                Column(
                    Modifier.weight(1f)
                        .clip(shape)
                        .background(if (on) look.wash(look.accent) else Color.Transparent)
                        .clickable(role = Role.Tab) { onSelect(t) }
                        .padding(vertical = 6.dp)
                        .semantics(mergeDescendants = true) { role = Role.Tab; this.selected = on; contentDescription = t.label },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    val primary = t == Tab.Talk
                    Box(Modifier.size(width = 44.dp, height = 28.dp).background(if (primary) look.accent else Color.Transparent, shape), contentAlignment = Alignment.Center) {
                        Icon(t.icon, contentDescription = null, Modifier.size(22.dp), tint = if (primary) look.onAccent else ink)
                    }
                    Text(t.label, style = MaterialTheme.typography.labelSmall, color = ink)
                }
            }
        }
    }
}
