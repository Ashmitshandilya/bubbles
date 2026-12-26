package `in`.heybubbles.app

import android.os.ParcelFileDescriptor
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.test.platform.app.InstrumentationRegistry
import `in`.heybubbles.app.data.Appearance
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runners.MethodSorters

/** TEMPORARY: a walk through every screen on an emulator, with a picture at each stop. Removed before the pull request. */
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class WalkTest {
    @get:Rule(order = 0) val rule = createAndroidComposeRule<MainActivity>()
    @get:Rule(order = 1) val onFail = object : TestWatcher() {
        override fun failed(e: Throwable, description: Description) { shot("FAIL_${description.methodName}") }
    }

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val theme = InstrumentationRegistry.getArguments().getString("theme") ?: "Light"
    private val app get() = instrumentation.targetContext.applicationContext as BubblesApp

    private fun shell(cmd: String) = ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(cmd)).use { it.readBytes() }

    private fun shot(name: String) {
        Thread.sleep(900)
        shell("mkdir -p /data/local/tmp/shots")
        shell("screencap -p /data/local/tmp/shots/${theme}_$name.png")
    }

    private fun count(m: SemanticsMatcher) = rule.onAllNodes(m).fetchSemanticsNodes().size
    private fun has(text: String) = count(hasText(text, substring = true)) > 0
    private fun see(text: String, ms: Long = 40_000) = rule.waitUntil("see $text", ms) { has(text) }

    private fun click(m: SemanticsMatcher, what: String) {
        rule.waitUntil("find $what", 40_000) { count(m) > 0 }
        val node = rule.onAllNodes(m).onFirst()
        runCatching { node.performScrollTo() }
        node.performClick()
        rule.waitForIdle()
    }

    private fun tap(text: String) = click(hasText(text) and hasClickAction(), text)
    private fun tapPart(text: String) = click(hasText(text, substring = true) and hasClickAction(), text)
    private fun tab(label: String) = click(hasContentDescription(label) and hasClickAction(), "tab $label")

    private fun type(label: String, value: String) {
        val m = hasSetTextAction() and hasText(label, substring = true)
        rule.waitUntil("field $label", 40_000) { count(m) > 0 }
        val node = rule.onAllNodes(m).onFirst()
        runCatching { node.performScrollTo() }
        node.performTextInput(value)
    }

    private fun back() {
        rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        rule.waitForIdle()
    }

    @Before fun signedIn() {
        instrumentation.runOnMainSync {
            app.appearance.choose(Appearance.valueOf(theme))
            if (!app.session.signedIn.value) app.api.useDemo()
        }
        rule.waitUntil("home", 90_000) { count(hasContentDescription("Today")) > 0 }
        runCatching { rule.waitUntil(4_000) { has("Skip") }; tap("Skip") }
    }

    @Test fun t01_today() {
        see("Why do I feel", 60_000)
        shot("01_today")
    }

    @Test fun t02_mind() {
        tapPart("Check in, breathe, journal")
        see("How are you feeling right now?")
        shot("02_mind")
        tap("Good")
        tap("Save check-in")
        see("Check-in saved")
        shot("03_mind_saved")
        // Scroll while the screen can still settle, then drive the clock: the breathing bubble asks for every frame.
        val panic = rule.onAllNodes(hasText("Feeling panicky?", substring = true) and hasClickAction()).onFirst()
        panic.performScrollTo()
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
        panic.performClick()
        repeat(20) { rule.mainClock.advanceTimeByFrame(); Thread.sleep(100) }
        shot("04_mind_breathe")
    }

    @Test fun t03_calm() {
        tapPart("Breathe, wind down, sleep sounds")
        // The breathing bubble asks for every frame, so the test drives the clock instead of waiting for the screen to settle.
        rule.mainClock.autoAdvance = false
        tap("Start")
        repeat(30) { rule.mainClock.advanceTimeByFrame(); Thread.sleep(100) }
        shot("05_calm_breathing")
        tap("Stop")
        rule.mainClock.autoAdvance = true
        back()
        tapPart("Breathe, wind down, sleep sounds")
        tap("Sleep sounds")
        tap("Play")
        see("Stop", 60_000)
        shot("06_calm_sound")
        tap("Stop")
        tap("Wind down")
        see("Dim this screen")
        shot("07_calm_winddown")
    }

    @Test fun t04_quit() {
        tab("Me")
        tapPart("A private plan to cut down or stop")
        see("Off for now")
        shot("08_quit_off")
        tap("Turn on")
        tapPart("Start with tobacco")
        see("What do you want?")
        type("Reason 1", "My lungs")
        shot("09_quit_plan")
        tapPart("Start this plan")
        see("This month")
        shot("10_quit_month")
        tap("I have an urge right now")
        tap("Start")
        Thread.sleep(3000)
        shot("11_quit_urge")
        tap("Log this urge")
        tap("Save")
        see("Help and privacy")
        rule.onAllNodes(hasText("Help and privacy")).onFirst().performScrollTo()
        shot("12_quit_help")
    }

    @Test fun t05_family() {
        tab("Me")
        tapPart("A separate record for someone you look after")
        see("Off for now")
        tapPart("My parent knows I keep these notes")
        shot("13_family_off")
        tap("Turn on")
        tap("Add the first person")
        type("Name or role", "Mum")
        tap("65 to 74")
        tap("Female")
        tapPart("knows I keep these notes")
        tap("Add this person")
        see("Today's medicines")
        tap("Add a reading")
        type("Top number", "188")
        type("Bottom number", "122")
        tap("Save reading")
        see("Readings")
        shot("14_family_urgent")
        tap("Add a medicine")
        type("Medicine", "Amlodipine")
        tap("Save medicine")
        see("Amlodipine")
        tap("Given")
        see("· Given")
        shot("15_family_given")
        tap("Last 30 days")
        see("Print or save as PDF")
        shot("16_family_summary")
    }

    @Test fun t06_wrapped() {
        tab("Me")
        tapPart("A look back at your days with Bubbles")
        rule.waitUntil("wrapped", 60_000) { has("A look back at your days") || has("Back to Today") }
        shot("17_wrapped_intro")
        if (has("Back to Today") && !has("1 of")) return
        // The pager builds the next page early, so wait for the last page itself and not only for its button.
        fun onLast() = (2..20).any { n -> has("$n of $n") }
        repeat(14) {
            if (onLast()) return@repeat
            rule.onAllNodes(hasContentDescription("story", substring = true)).onFirst().performTouchInput { swipeLeft() }
            rule.waitForIdle()
            if (it == 0) shot("18_wrapped_card")
        }
        see("Share or save the card")
        rule.onAllNodes(hasText("Share or save the card")).onFirst().performScrollTo()
        shot("19_wrapped_share")
    }

    @Test fun t07_talk() {
        tab("Talk")
        type("Tell me anything", "I am craving a cigarette right now")
        click(hasContentDescription("Send") and hasClickAction(), "Send")
        see("Open the urge helper", 60_000)
        shot("20_talk_urge")
        tap("Open the urge helper")
        see("Urge helper")
        shot("21_talk_to_quit")
    }

    @Test fun t08_today_why() {
        see("Why do I feel", 60_000)
        rule.waitUntil("why answer", 60_000) { count(hasText("Tired") and hasClickAction()) > 0 }
        tap("Tired")
        Thread.sleep(2500)
        shot("22_why_tired")
    }

    @Test fun t09_track() {
        tab("Track")
        see("What's your day like?")
        shot("23_track")
        tapPart("WATER")
        see("Last 14 days")
        shot("24_track_water")
        tapPart("What did you drink?")
        type("Amount", "275")
        tap("Save")
        see("275 ml")
        shot("24b_track_water_saved")
    }

    @Test fun t10_me_pages() {
        for ((row, name) in listOf("Gentle nudges on this phone" to "reminders", "What it has noticed" to "understanding", "A traditional lens" to "stars", "Choose what one trusted person" to "partner", "What Bubbles may do with your data" to "choices")) {
            tab("Today"); tab("Me")
            tapPart(row)
            Thread.sleep(7000)
            shot("25_me_$name")
            back()
        }
        tab("Me")
        shot("26_me")
    }

    private fun places(vararg rows: Pair<String, String>) {
        val missing = mutableListOf<String>()
        for ((row, name) in rows) {
            tab("Today")
            see("Explore")
            if (count(hasText(row, substring = true) and hasClickAction()) == 0) { missing += name; continue }
            tapPart(row)
            Thread.sleep(7000)
            shot("27_$name")
        }
        android.util.Log.i("WalkTest", "Not offered for this demo person: $missing")
    }

    @Test fun t11_people_and_cycle() = places("Your closest people" to "orbit", "question is waiting" to "orbit_q", "Where you are in it" to "cycle", "What your logs say" to "patterns")

    @Test fun t12_care_and_lab_reader() {
        places("Food, meals, workouts" to "fitness", "Ask or share, kindly" to "community", "Get ready for a visit" to "care")
        tab("Today")
        tapPart("Get ready for a visit")
        tap("Read a report")
        see("Pick a PDF or photo")
        shot("28_lab_reader")
    }

    // Last on purpose: the 3D body is the heaviest screen for an emulator.
    @Test fun t13_body() = places("See it in 3D" to "body")
}
