package meridian.phone.net;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class NetMasterPolicyTest {
    @Test public void absentCoreLeavesTheAppOnItsOwn() {
        assertTrue(NetMasterPolicy.value(false, null));
    }

    @Test public void installedCoreWithoutAReadableSettingFailsClosed() {
        assertFalse(NetMasterPolicy.value(true, null));
    }

    @Test public void anExplicitCoreSettingIsHonored() {
        assertTrue(NetMasterPolicy.value(true, true));
        assertFalse(NetMasterPolicy.value(true, false));
    }
}
