package `in`.heybubbles.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import `in`.heybubbles.app.ui.components.CrisisHelp
import `in`.heybubbles.app.ui.theme.BubblesTheme
import org.junit.Rule
import org.junit.Test

/** The crisis block must show on the lock screen with no unlock needed. */
class CrisisHelpTest {
    @get:Rule val rule = createComposeRule()

    @Test fun showsHeadingAndBothCallButtons() {
        rule.setContent { BubblesTheme { CrisisHelp() } }
        rule.onNodeWithText("Get help now").assertIsDisplayed()
        rule.onNodeWithText("Call 112").assertIsDisplayed()
        rule.onNodeWithText("Call Tele-MANAS 14416").assertIsDisplayed()
    }
}
