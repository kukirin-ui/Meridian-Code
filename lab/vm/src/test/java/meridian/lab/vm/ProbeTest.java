package meridian.lab.vm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Map;
import org.junit.Test;

public class ProbeTest {
    private static Probe.Facts facts(int sdk, boolean feature, boolean manager, String err, int caps, boolean manage, boolean custom) {
        return new Probe.Facts(sdk, feature, manager, err, caps, manage, custom);
    }

    @Test(timeout = 30000)
    public void theFirstFactThatStopsAVmDecides() {
        assertEquals(Probe.State.OLD_ANDROID, Probe.decide(facts(33, true, true, null, 3, true, true)));
        assertEquals(Probe.State.NO_FEATURE, Probe.decide(facts(36, false, true, null, 3, true, true)));
        assertEquals(Probe.State.API_BLOCKED, Probe.decide(facts(36, true, false, "SecurityException", 0, false, false)));
        assertEquals(Probe.State.NO_MANAGER, Probe.decide(facts(36, true, false, null, 3, true, true)));
        assertEquals(Probe.State.NO_NON_PROTECTED, Probe.decide(facts(36, true, true, null, 1, true, true)));
        assertEquals(Probe.State.NEEDS_GRANT, Probe.decide(facts(36, true, true, null, 2, true, false)));
        assertEquals(Probe.State.NEEDS_GRANT, Probe.decide(facts(36, true, true, null, 2, false, true)));
        assertEquals(Probe.State.READY, Probe.decide(facts(36, true, true, null, 2, true, true)));
    }

    @Test(timeout = 30000)
    public void onlyTheTwoLastStatesAreSupported() {
        for (Probe.State s : Probe.State.values())
            assertEquals(s.name(), s != Probe.State.NEEDS_GRANT && s != Probe.State.READY, s.unsupported());
    }

    @Test(timeout = 30000)
    public void theReportCarriesEveryFactAndAndroidsOwnWords() {
        Map<String, Object> r = Probe.report(facts(36, true, true, "SecurityException: not allowed", 3, false, false));
        assertEquals("API_BLOCKED", r.get("state"));
        assertTrue(((String) r.get("why")).endsWith("SecurityException: not allowed"));
        assertEquals(Boolean.TRUE, r.get("protectedVm"));
        assertEquals(Boolean.TRUE, r.get("nonProtectedVm"));
        assertFalse((Boolean) r.get("ready"));
        assertTrue((Boolean) r.get("unsupported"));
    }
}
