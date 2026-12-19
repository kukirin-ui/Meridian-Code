package meridian.library.refresh;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.List;
import meridian.checks.pulse.Board;
import meridian.checks.pulse.Fact;
import org.junit.Test;

public class RefreshLookTest {

    static Board put(List<Fact.Draft> d) { Board b = new Board(); b.report("library/refresh", d, 1, 0); return b; }

    @Test public void aManualLeftOutOfTheBuildIsAFailure() {
        Board b = put(RefreshLook.look(0, 0, 0, 0, 222, 222, false));
        assertEquals(Fact.State.FAILED, b.get("library/refresh:manual").state);
        assertTrue(b.get("library/refresh:manual").words.contains("not inside this Core"));
    }

    @Test public void everyCardKeptIsOk() {
        Board b = put(RefreshLook.look(304, 3, 304, 3, 222, 222, false));
        assertEquals(Fact.State.OK, b.get("library/refresh:manual").state);
        assertEquals("304 cards", b.get("library/refresh:manual").have);
    }

    @Test public void aNewVersionNotRefreshedYetIsMissingAndARunIsWorking() {
        assertEquals(Fact.State.MISSING, put(RefreshLook.look(304, 3, 290, 3, 221, 222, false)).get("library/refresh:manual").state);
        assertEquals(Fact.State.WORKING, put(RefreshLook.look(304, 3, 290, 3, 221, 222, true)).get("library/refresh:manual").state);
    }

    @Test public void aPartialRefreshOrFewerCardsIsDegraded() {
        assertEquals(Fact.State.DEGRADED, put(RefreshLook.look(304, 3, 100, 3, -1, 222, false)).get("library/refresh:manual").state);
        assertEquals(Fact.State.DEGRADED, put(RefreshLook.look(304, 3, 300, 3, 222, 222, false)).get("library/refresh:manual").state);
    }
}
