package meridian.hardware.memoryguard;

import org.junit.Test;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.*;

public class HeatTest {
    private static final long MIN = 60_000L, T = 1_000_000_000L;
    private static Heat owner(Map<String, Integer> own) { Heat h = new Heat(); h.rule(true, 55, 40, 5 * MIN, own); return h; }

    /* the owner's words, 28 December: 55 °C for longer than five minutes stops the work, until 40 */
    @Test public void fiftyFiveForFiveMinutesStopsUntilForty() {
        Heat h = owner(null);
        assertTrue(h.sample(55, T).isEmpty());
        assertTrue("four minutes is not five", h.sample(56, T + 4 * MIN).isEmpty());
        assertEquals(Heat.Work.values().length, h.sample(55.2, T + 5 * MIN).size());
        assertTrue(h.held(Heat.Work.MODELS));
        assertTrue("54 is under the limit, and still not cool", h.sample(54, T + 6 * MIN).isEmpty());
        assertTrue(h.sample(40.1, T + 20 * MIN).isEmpty());
        List<Heat.Change> c = h.sample(40, T + 21 * MIN);
        assertEquals(Heat.Work.values().length, c.size()); assertFalse(c.get(0).held); assertFalse(h.held(Heat.Work.MODELS));
    }

    @Test public void aShortPeakStartsTheMinutesAgain() {
        Heat h = owner(null);
        h.sample(55, T); h.sample(54.9, T + 4 * MIN);
        assertTrue(h.sample(55, T + 5 * MIN).isEmpty()); assertTrue(h.sample(55, T + 9 * MIN).isEmpty());
        assertFalse(h.sample(55, T + 10 * MIN).isEmpty());
    }

    @Test public void sixtyStopsAtOnce() { Heat h = owner(null); assertEquals(Heat.Work.values().length, h.sample(60, T).size()); }

    @Test public void sixtyStopsWorkWithAHigherLimitOfItsOwn() {
        Heat h = owner(Collections.singletonMap("media", 65)); assertEquals(Heat.Work.values().length, h.sample(60.5, T).size());
    }

    @Test public void aWorkMayHaveItsOwnLimit() {
        Heat h = owner(Collections.singletonMap("media", 42));
        h.sample(43, T);
        List<Heat.Change> c = h.sample(43, T + 5 * MIN);
        assertEquals(1, c.size()); assertEquals(Heat.Work.MEDIA, c.get(0).work); assertFalse(h.held(Heat.Work.CODER));
        assertEquals("it goes on where the others do", 40, h.coolOf(Heat.Work.MEDIA), 0);
        assertTrue(h.why(Heat.Work.MEDIA).contains("43 °C") && h.why(Heat.Work.MEDIA).contains("40 °C")); assertEquals("", h.why(Heat.Work.CODER));
    }

    @Test public void itsOwnLimitUnderTheCoolOneGoesOnTwoDegreesBelow() {
        assertEquals(36, owner(Collections.singletonMap("media", 38)).coolOf(Heat.Work.MEDIA), 0);
    }

    @Test public void noReadingIsNeitherHotNorCool() {
        Heat h = owner(null); h.sample(55, T); h.sample(55, T + 5 * MIN);
        assertTrue(h.sample(0, T + 6 * MIN).isEmpty()); assertTrue(h.held(Heat.Work.CODER)); assertNull(h.state(T).get("now"));
        assertEquals("a phone that stopped reporting does not hold the work for ever", Heat.Work.values().length, h.sample(0, T + 21 * MIN).size());
        assertTrue(new Heat().sample(0, T).isEmpty());
    }

    @Test public void switchedOffEverythingGoesOn() {
        Heat h = owner(null); h.sample(60, T);
        assertEquals(Heat.Work.values().length, h.rule(false, 55, 40, 5 * MIN, null).size());
        assertFalse(h.held(Heat.Work.MODELS)); assertTrue(h.sample(70, T).isEmpty());
    }

    @Test public void aHigherLimitLetsGoOnlyWhenItIsCoolToo() {
        Heat h = new Heat(); h.rule(true, 45, 38, 0, null); h.sample(46, T); assertTrue(h.held(Heat.Work.JOBS));
        assertTrue("46 is over 40", h.rule(true, 55, 40, 0, null).isEmpty());
        assertFalse(h.rule(true, 55, 48, 0, null).isEmpty()); assertFalse(h.held(Heat.Work.JOBS));
    }
}
