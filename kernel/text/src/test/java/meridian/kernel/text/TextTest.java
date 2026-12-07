package meridian.kernel.text;

import static org.junit.Assert.*;

import org.junit.Test;

/** the same cases as Core's KernelTest */
public class TextTest {
    /** PATH abstraction makes two errors the same; SimHash calls near-copies duplicates */
    @Test public void abstractionAndNearDuplicates() {
        assertEquals(Text.abstractPath("Error at /data/app/x.py line 12"), Text.abstractPath("Error at /sdcard/y.py line 7"));
        assertTrue(Text.nearDuplicate("the phone throttles after ten minutes of play", "the phone throttles after ten minutes of play!"));
    }
}
