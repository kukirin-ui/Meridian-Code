package meridian.checks.pulse;

import static org.junit.Assert.*;

import meridian.checks.pulse.Pulse.Beat;
import meridian.checks.pulse.Pulse.State;
import org.junit.Test;

/** Clean-Meridian's BeatTest (cadenceNodes, nodesWithoutCadenceAreNeverLate), unchanged but for the names; and the store. */
public class PulseTest {
    static final long H = 3_600_000L, DAY = 24 * H;
    static Beat beat(long at, boolean ok) { return new Beat("x", at, ok, 0, null, null, 0, false); }
    static Beat offBeat(long at) { return new Beat("x", at, true, 0, null, null, 0, true); }

    @Test public void cadenceNodes() {
        long now = 100 * DAY;
        assertEquals(State.OK, Pulse.judge("daily", 1440, beat(now - 20 * H, true), now, 30 * DAY));
        assertEquals(State.LATE, Pulse.judge("daily", 1440, beat(now - 40 * H, true), now, 30 * DAY));
        assertEquals("not late when the phone was off for most of it", State.OK, Pulse.judge("daily", 1440, beat(now - 40 * H, true), now, 10 * H));
        assertEquals(State.NEVER, Pulse.judge("daily", 1440, null, now, 30 * DAY));
        assertEquals("a fresh start is not NEVER", State.IDLE, Pulse.judge("daily", 1440, null, now, 2 * H));
        assertEquals(State.FAILING, Pulse.judge("weekly", 10080, beat(now - H, false), now, 30 * DAY));
        assertEquals(State.OFF, Pulse.judge("daily", 1440, offBeat(now - 90 * DAY), now, 30 * DAY));
    }

    @Test public void nodesWithoutCadenceAreNeverLate() {
        long now = 100 * DAY;
        assertEquals(State.IDLE, Pulse.judge("on-demand", 0, null, now, 30 * DAY));
        assertEquals(State.OK, Pulse.judge("on-demand", 0, beat(now - 60 * DAY, true), now, 30 * DAY));
        assertEquals(State.OK, Pulse.judge("core-open", 5, beat(now - 9 * DAY, true), now, 30 * DAY));
        assertEquals(State.FAILING, Pulse.judge("on-demand", 0, beat(now - 9 * DAY, false), now, 30 * DAY));
        assertEquals(State.DORMANT, Pulse.judge("dormant", 0, beat(now, true), now, 30 * DAY));
    }

    @Test public void theStoreKeepsTheLastBeatAndTheLastError() {
        long[] t = { 0 }; Pulse p = new Pulse(new Pulse.Memory(), () -> t[0]);
        assertTrue(p.mark("engine-router", false, 12, "routing", "no seat answered"));
        t[0] += 60_000;
        assertFalse("the same failure within 10 minutes is not written again", p.mark("engine-router", false, 3, "routing", "no seat answered"));
        assertTrue(p.mark("engine-router", true, 5, "routed", null));
        Beat b = p.beat("engine-router");
        assertTrue(b.ok); assertEquals("no seat answered", b.err); assertEquals(0, b.errAt);
        p.off("engine-router", true);
        assertEquals(State.OFF, Pulse.judge("daily", 1440, p.beat("engine-router"), t[0], DAY));
    }

    @org.junit.Test public void aBeatGoesThroughThePortUnchanged() {
        Pulse.Beat b = Pulse.next(null, "core.caretaker", false, 1200, "3 ran", "merge: locked", 5000);
        Pulse.Beat c = Pulse.parse(Pulse.json(b));
        org.junit.Assert.assertEquals(Pulse.json(b), Pulse.json(c));
        org.junit.Assert.assertEquals("merge: locked", c.err);
        org.junit.Assert.assertNull(Pulse.parse("[1]"));
    }
}
