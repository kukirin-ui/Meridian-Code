package meridian.os.supervisor;

import static org.junit.Assert.*;
import meridian.os.supervisor.Watch.Say;
import org.junit.Test;

public class WatchTest {
    final long[] now = { 1000 };
    final Watch w = new Watch(() -> now[0], 60_000, 120_000);
    Say minute() { now[0] += 60_000; return w.tick(); }

    @Test public void aSignInTimeIsFine() {
        for (int i = 0; i < 50; i++) { w.sign(); assertEquals(Say.FINE, minute()); }
        assertFalse(w.silent());
    }
    @Test public void silenceBringsItBackThreeTimesThenItIsSaid() {
        assertEquals(Say.FINE, minute()); assertEquals("exactly the limit is still fine", Say.FINE, minute());
        for (int i = 0; i < 3; i++) assertEquals(Say.REVIVE, minute());
        assertEquals("no fourth time within ten minutes", Say.SILENT, minute());
        assertTrue(w.silent());
        w.sign(); assertEquals(Say.FINE, minute()); assertFalse("one sign ends the alarm", w.silent());
    }
    @Test public void afterTenMinutesItIsTriedAgain() {
        for (int i = 0; i < 6; i++) minute();
        Say s = null; for (int i = 0; i < 9; i++) if ((s = minute()) == Say.REVIVE) break;
        assertEquals(Say.REVIVE, s);
    }
    @Test public void aPhoneThatSleptIsNoSilence() {
        w.sign(); now[0] += 8 * 3_600_000L;
        assertEquals("both stood still", Say.SLEPT, w.tick());
        assertFalse(w.silent()); assertEquals(Say.FINE, minute());
    }
}
