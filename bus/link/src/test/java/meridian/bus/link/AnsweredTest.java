package meridian.bus.link;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The page asks "is Core there" dozens of times for one drawing; Core is asked once. */
public class AnsweredTest {
    private int asked; private boolean core = true;
    private boolean ask() { asked++; return core; }

    @Test public void oneDrawingAsksCoreOnce() {
        Answered a = new Answered();
        for (int i = 0; i < 55; i++) assertTrue(a.there(1000 + i, this::ask));
        assertEquals(1, asked);
        assertTrue(a.there(1000 + Answered.YES_MS, this::ask)); assertEquals("and again when that is old", 2, asked);
    }
    @Test public void anyAnswerOfCoreCounts() {
        Answered a = new Answered(); a.heard(true, 500);
        assertTrue(a.there(600, this::ask)); assertEquals(0, asked);
    }
    @Test public void aCoreThatIsNotThereIsAskedAgainSoon() {
        Answered a = new Answered(); core = false;
        assertFalse(a.there(0, this::ask)); assertFalse(a.there(10, this::ask)); assertEquals(1, asked);
        core = true; assertTrue("it started", a.there(Answered.NO_MS, this::ask));
        a.heard(false, 1500); assertTrue("one call without an answer is not a missing Core", a.there(1501, this::ask)); assertEquals(3, asked);
        a.heard(false, 1600); core = false; assertFalse("it ended: the next one sees it", a.there(1601, this::ask));
    }
}
