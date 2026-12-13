package meridian.hardware.profiles;

import static org.junit.Assert.*;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;

/** One plan for a profile's screen settings, the same standalone (Gaming) and connected (Core). */
public final class ProfilePlanTest {
    @Test public void onlyWhatTheProfileNamesWithOneSetOfLimits() {
        Map<String, Integer> s = ProfilePlan.settings(3, false, true, 5000);
        assertEquals(Integer.valueOf(ProfilePlan.BRIGHT_MIN), s.get("screen_brightness"));
        assertEquals(Integer.valueOf(0), s.get("screen_brightness_mode"));
        assertEquals(Integer.valueOf(1), s.get("accelerometer_rotation"));
        assertEquals(Integer.valueOf(ProfilePlan.TIMEOUT_MIN), s.get("screen_off_timeout"));
        assertEquals(Integer.valueOf(255), ProfilePlan.settings(900, true, null, null).get("screen_brightness"));
        assertEquals(Integer.valueOf(1), ProfilePlan.settings(200, true, null, null).get("screen_brightness_mode"));
        assertTrue("a profile that names nothing changes nothing", ProfilePlan.settings(null, false, null, null).isEmpty());
        assertFalse(ProfilePlan.settings(null, false, false, null).containsKey("screen_brightness"));
    }

    @Test public void theHelperCommandIsTheSamePlan() {
        String cmd = ProfilePlan.shell(ProfilePlan.settings(150, false, false, 60000));
        assertEquals("settings put system screen_brightness_mode 0; settings put system screen_brightness 150; settings put system accelerometer_rotation 0; settings put system screen_off_timeout 60000; ", cmd);
        Map<String, Integer> saved = new LinkedHashMap<>();
        saved.put("screen_brightness", 90); saved.put("screen_off_timeout", 30000);
        assertEquals("settings put system screen_brightness 90; settings put system screen_off_timeout 30000; ", ProfilePlan.restoreShell(saved));
    }

    @Test public void theOwnersSettingsAreSavedOnceAGame() {
        assertTrue("the same game again (a restart mid-game): keep what was saved", ProfilePlan.keep("com.game.a", "com.game.a"));
        assertFalse("another game: put back first, then save", ProfilePlan.keep("com.game.a", "com.game.b"));
        assertFalse("nothing saved yet", ProfilePlan.keep("", "com.game.a"));
    }
}
