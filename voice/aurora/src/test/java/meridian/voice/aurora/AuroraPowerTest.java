package meridian.voice.aurora;

import static org.junit.Assert.*;

import org.junit.Test;

public final class AuroraPowerTest {
    @Test public void offRefusesEverythingThatListensSpeaksOrLearns() {
        for (String op : new String[] { "start", "resume", "learn", "say", "preview", "wake", "ptt", "keep", "download", "learning", "approve", "bargein" })
            assertFalse(op, AuroraPower.allows(op, false));
        for (String op : new String[] { "power", "state", "models", "profile", "proposals", "ledger", "stop", "hush" })
            assertTrue(op, AuroraPower.allows(op, false));
        assertTrue(AuroraPower.allows("start", true));
    }

    @Test public void offNeverStartsTheEarsOrNotifies() {
        for (boolean visible : new boolean[] { true, false })
            assertEquals(EarsKeep.Act.NONE, AuroraPower.decide(false, true, false, true, visible));
        assertEquals(EarsKeep.Act.START, AuroraPower.decide(true, true, false, true, true));
        assertEquals(EarsKeep.Act.NOTIFY, AuroraPower.decide(true, true, false, true, false));
    }
}
