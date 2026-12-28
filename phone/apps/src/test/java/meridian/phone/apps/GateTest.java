package meridian.phone.apps;

import static org.junit.Assert.*;

import org.junit.Test;

/** Opening an app, a screen, settings, and a link, with no Android. */
public final class GateTest {
    @Test public void anEmptyNameIsNotInstalled() {
        assertFalse(Gate.named(null));
        assertFalse(Gate.named(""));
        assertTrue(Gate.named("com.meridian.core"));
    }

    @Test public void aScreenOpensOnlyAMeridianAppAtAShortName() {
        assertTrue(Gate.screen("com.meridian.nullcloud", "radar"));
        assertEquals("meridian://open/radar", Gate.screenUrl("radar"));
        assertFalse(Gate.screen("com.termux", "radar"));
        assertFalse(Gate.screen("com.meridian.nullcloud", "Radar"));
        assertFalse(Gate.screen("com.meridian.nullcloud", ""));
        String ok = "a" + "b".repeat(31);
        String no = "a" + "b".repeat(32);
        assertTrue(Gate.screen("com.meridian.nullcloud", ok));
        assertFalse(Gate.screen("com.meridian.nullcloud", no));
    }

    @Test public void developerOptionsAreNotTheWholeOfSettings() {
        assertEquals("android.settings.APPLICATION_DEVELOPMENT_SETTINGS", Gate.settingsAction("developer"));
        assertEquals("android.settings.SETTINGS", Gate.settingsAction("wifi"));
        assertEquals("android.settings.SETTINGS", Gate.settingsAction(null));
        assertEquals("android.settings.SETTINGS", Gate.settingsAction("Developer"));
    }

    @Test public void aWebAddressOpensAndAFileAddressDoesNot() {
        assertTrue(Gate.openAllowed("https://example.com/a"));
        assertTrue(Gate.openAllowed("  HTTP://Example.COM "));
        assertFalse(Gate.openAllowed("file:///etc/passwd"));
        assertFalse(Gate.openAllowed("javascript:alert(1)"));
        assertFalse(Gate.openAllowed(null));
    }
}
