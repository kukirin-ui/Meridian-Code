package meridian.update.setup;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** What was downloaded once is not downloaded again. */
public class KeptFirstTest {
    @Test public void anUpdateFetchesNothing() { for (boolean t : new boolean[] { true, false }) for (boolean l : new boolean[] { true, false }) assertEquals(KeptFirst.NOTHING, KeptFirst.from(true, t, l)); }
    @Test public void aCoreInstalledAgainAsksTermuxBeforeTheInternet() {
        assertEquals("not allowed to ask yet: it waits, it does not download", KeptFirst.WAIT, KeptFirst.from(false, true, false));
        assertEquals(KeptFirst.TERMUX, KeptFirst.from(false, true, true));
    }
    @Test public void aPhoneWithoutTermuxHasNoCopy() { assertEquals(KeptFirst.INTERNET, KeptFirst.from(false, false, false)); }
}
