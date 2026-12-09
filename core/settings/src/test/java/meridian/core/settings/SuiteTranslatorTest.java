package meridian.core.settings;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 3.0.00: Core · Translator is a helper switch like the five apps' helpers, but off until the owner turns it on. */
public class SuiteTranslatorTest {
    @Test public void translatorIsOffByDefaultAndSwitchable() {
        Suite.State s = new Suite.State();
        assertFalse(s.helperOn("translator"));
        for (String a : Suite.APPS) assertTrue(a, s.helperOn(a));
        assertNull(Suite.helper(s, "translator", true));
        assertTrue(s.helperOn("translator"));
        assertEquals(Suite.APPS.length + 1, Suite.HELPERS.length);
        assertTrue(Suite.helper(s, "browser", true) != null);
    }
}
