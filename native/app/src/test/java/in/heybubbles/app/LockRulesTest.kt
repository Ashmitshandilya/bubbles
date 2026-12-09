package `in`.heybubbles.app

import `in`.heybubbles.app.data.LockRules
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LockRulesTest {
    private val minute = 60_000L

    @Test fun offNeverLocks() {
        assertFalse(LockRules.shouldLock(lockOn = false, lastBackgroundMillis = 0L, nowMillis = 999 * minute, afterMin = 1))
    }

    @Test fun noBackgroundTimeNeverLocks() {
        assertFalse(LockRules.shouldLock(lockOn = true, lastBackgroundMillis = null, nowMillis = 999 * minute, afterMin = 1))
    }

    @Test fun fourMinutesFiftyNineSecondsDoesNotLock() {
        assertFalse(LockRules.shouldLock(true, 0L, 5 * minute - 1000L, afterMin = 5))
    }

    @Test fun exactlyFiveMinutesLocks() {
        assertTrue(LockRules.shouldLock(true, 0L, 5 * minute, afterMin = 5))
    }

    @Test fun oneMinuteSettingLocksSooner() {
        assertTrue(LockRules.shouldLock(true, 0L, 1 * minute, afterMin = 1))
        assertFalse(LockRules.shouldLock(true, 0L, 14 * minute, afterMin = 15))
    }
}
