package meridian.kernel.care;

import static org.junit.Assert.*;

import org.junit.Test;

/** the same cases as Core's KernelTest */
public class CareTest {
    /** an urgent cheap task runs when the phone rests; a costly one waits while a game is in front */
    @Test public void upkeepWaitsForAQuietPhone() {
        assertTrue(Care.score(0.9, 0.8, 0.2, Care.load(0, 90, true, false, false), 0.5) > 0);
        assertTrue(Care.score(0.9, 0.8, 0.6, Care.load(0, 90, true, true, true), 0.5) < 0);
    }
}
