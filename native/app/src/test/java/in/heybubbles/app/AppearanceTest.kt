package `in`.heybubbles.app

import `in`.heybubbles.app.ui.theme.Appearance
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppearanceTest {
    @Test fun defaultsToDarkWhenUnsetOrUnknown() {
        assertTrue(Appearance.isDark(null, systemDark = false))
        assertTrue(Appearance.isDark("something", systemDark = false))
    }

    @Test fun lightIsAlwaysLight() {
        assertFalse(Appearance.isDark("light", systemDark = true))
    }

    @Test fun deviceFollowsTheSystem() {
        assertTrue(Appearance.isDark("device", systemDark = true))
        assertFalse(Appearance.isDark("device", systemDark = false))
    }
}
