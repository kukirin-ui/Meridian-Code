package meridian.bus.link;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** A sleeping Core costs the page 150 ms altogether, not up to 3 s for each call. */
public class CoreWaitTest {
    @Test public void aStartingCoreCostsThePageLittleHoweverOftenItAsks() {
        CoreWait w = new CoreWait(); long stood = 0;
        for (int i = 0; i < 40; i++) { long ms = w.may(3000); stood += ms; if (ms > 0) w.missed(ms); }
        assertEquals(CoreWait.START_MS, stood);
        assertTrue("the pages gave up on it, so they are told", w.answered());
        assertEquals("awake, a call has the time it needs", 3000, w.may(3000));
    }
    @Test public void aCoreThatAnswersAtOnceIsNoNews() {
        CoreWait w = new CoreWait(); assertEquals(150, w.may(300)); assertFalse(w.answered()); assertFalse(w.answered()); assertEquals(300, w.may(300));
    }
    @Test public void oneMissedDeadlineAndThePageWaitsNoMore() {
        CoreWait w = new CoreWait(); w.answered(); w.missed(300);
        assertEquals(0, w.may(3000)); assertFalse(w.awake()); assertTrue(w.answered()); assertEquals(3000, w.may(3000));
    }
}
