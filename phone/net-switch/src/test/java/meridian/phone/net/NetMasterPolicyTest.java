package meridian.phone.net;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class NetMasterPolicyTest {
    @Test public void absentCoreLeavesTheAppOnItsOwn() {
        assertTrue(NetMasterPolicy.value(false, null));
    }

    @Test public void installedCoreWithoutAReadableSettingFailsClosed() {
        assertFalse(NetMasterPolicy.value(true, null));
    }

    @Test public void hardOfflineDominatesThePreferenceSwitches() {
        assertTrue(NetMasterPolicy.online(true, true, false));
        assertFalse(NetMasterPolicy.online(true, true, true));
        assertFalse(NetMasterPolicy.online(false, true, false));
        assertFalse(NetMasterPolicy.online(true, false, false));
        assertEquals("Offline: Meridian Core hard offline is active; family apps and Termux internet traffic are blocked.",
            NetMasterPolicy.offlineReason(true, true, true));
        assertEquals("Offline: the internet is switched off for this app.",
            NetMasterPolicy.offlineReason(false, true, false));
        assertEquals("Offline: the internet is switched off for the whole family in Meridian Core.",
            NetMasterPolicy.offlineReason(true, false, false));
        assertEquals("", NetMasterPolicy.offlineReason(true, true, false));
    }

    @Test public void anExplicitCoreSettingIsHonored() {
        assertTrue(NetMasterPolicy.value(true, true));
        assertFalse(NetMasterPolicy.value(true, false));
    }
}
