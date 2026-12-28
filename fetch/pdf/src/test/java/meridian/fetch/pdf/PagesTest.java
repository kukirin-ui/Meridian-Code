package meridian.fetch.pdf;

import static org.junit.Assert.*;

import org.junit.Test;

/** Reading order, a scan, the size limit, and an old Android. */
public class PagesTest {
    @Test public void pagesAreReadFromTheFirstAndNotPastOneHundredAndTwenty() {
        assertArrayEquals(new int[] { 0, 1, 2 }, Pages.order(3));
        int[] many = Pages.order(200);
        assertEquals(120, many.length);
        assertEquals(0, many[0]);
        assertEquals(119, many[119]);
        assertEquals(0, Pages.order(0).length);
    }

    @Test public void aShortTextIsAScanAndTwentyCharactersAreNot() {
        assertEquals(Pages.SCAN, Pages.scan("image only", false));
        assertNull(Pages.scan("12345678901234567890", false));
        assertNull(Pages.scan("short", true));
    }

    @Test public void exactlyOneHundredMegabytesIsReadAndOneByteOverIsRefused() {
        assertNull(Pages.tooBig(Pages.MAX_BYTES));
        assertEquals(Pages.TOO_BIG, Pages.tooBig(Pages.MAX_BYTES + 1));
        assertEquals(Pages.TOO_OLD, Pages.tooOld(34));
        assertNull(Pages.tooOld(35));
    }
}
