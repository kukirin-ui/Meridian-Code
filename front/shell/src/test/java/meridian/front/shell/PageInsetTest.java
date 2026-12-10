package meridian.front.shell;

import static org.junit.Assert.assertArrayEquals;

import org.junit.Test;

/** The page stays below the status bar and above the navigation bar, and above the keyboard while it is open. */
public final class PageInsetTest {
    @Test public void barsKeepTheirSpace() {
        assertArrayEquals(new int[] { 0, 80, 0, 48 }, PageInset.of(0, 80, 0, 48, 0));
        assertArrayEquals(new int[] { 12, 90, 8, 40 }, PageInset.of(12, 90, 8, 40, 0));
    }

    @Test public void theKeyboardReplacesTheNavigationBar() {
        assertArrayEquals(new int[] { 0, 80, 0, 420 }, PageInset.of(0, 80, 0, 48, 420));
    }
}
