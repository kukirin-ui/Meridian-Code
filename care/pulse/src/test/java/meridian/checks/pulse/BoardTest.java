package meridian.checks.pulse;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import meridian.kernel.json.Json;
import org.junit.Test;

public class BoardTest {

    static final String A = "voice/aurora";

    @Test public void aReportPutsTheOwnersFactsOnTheBoard() {
        Board b = new Board();
        List<Board.Change> ch = b.report(A, List.of(Fact.ok("ears", "Aurora's ears are on the phone.").have("3 files"),
            Fact.missing("mic", "The microphone is not allowed.").needsYou()), 100, 2);
        assertEquals(2, ch.size());
        Fact ears = b.get(A + ":ears");
        assertEquals(Fact.State.OK, ears.state);
        assertEquals("ears", ears.part());
        assertEquals("3 files", ears.have);
        assertEquals(100, ears.checked);
        assertEquals(100, ears.since);
        assertTrue(b.get(A + ":mic").needsYou);
        assertEquals(1, b.needing().size());
        assertEquals(100, b.lookedAt(A));
    }

    @Test public void aStateThatHoldsKeepsItsSinceAndIsNoChange() {
        Board b = new Board();
        b.report(A, List.of(Fact.ok("ears", "on the phone")), 100, 0);
        List<Board.Change> ch = b.report(A, List.of(Fact.ok("ears", "on the phone")), 200, 0);
        assertTrue(ch.isEmpty());
        assertEquals(100, b.get(A + ":ears").since);
        assertEquals(200, b.get(A + ":ears").checked);
    }

    @Test public void aChangeIsReturnedAndKept() {
        Board b = new Board();
        b.report(A, List.of(Fact.missing("ears", "not on the phone")), 100, 0);
        List<Board.Change> ch = b.report(A, List.of(Fact.ok("ears", "on the phone")), 200, 0);
        assertEquals(1, ch.size());
        assertEquals(Fact.State.MISSING, ch.get(0).from);
        assertEquals(Fact.State.OK, ch.get(0).to);
        assertEquals(200, b.get(A + ":ears").since);
        assertEquals(2, b.recent().size());
    }

    @Test public void whatIsNoLongerReportedIsGone() {
        Board b = new Board();
        b.report(A, List.of(Fact.ok("ears", "x"), Fact.ok("wake", "y")), 100, 0);
        List<Board.Change> ch = b.report(A, List.of(Fact.ok("ears", "x")), 200, 0);
        assertNull(b.get(A + ":wake"));
        assertEquals(1, ch.size());
        assertNull(ch.get(0).to);
    }

    @Test public void oneOwnerNeverTouchesAnothersFacts() {
        Board b = new Board();
        b.report(A, List.of(Fact.ok("ears", "x")), 100, 0);
        b.report("update/setup", List.of(Fact.ok("termux", "y")), 100, 0);
        b.report(A, List.of(), 200, 0);
        assertNull(b.get(A + ":ears"));
        assertEquals(Fact.State.OK, b.get("update/setup:termux").state);
    }

    @Test public void aFailedCheckIsAFactAndTheOthersTurnUnknown() {
        Board b = new Board();
        b.report(A, List.of(Fact.ok("ears", "on the phone")), 100, 0);
        b.failed(A, "IOException: no such folder", 200, 0);
        Fact chk = b.get(A + ":check");
        assertEquals(Fact.State.FAILED, chk.state);
        assertTrue(chk.words.contains("no such folder"));
        assertEquals(Fact.State.UNKNOWN, b.get(A + ":ears").state);
        assertFalse(b.get(A + ":ears").needsYou);
        b.report(A, List.of(Fact.ok("ears", "on the phone")), 300, 0);
        assertNull(b.get(A + ":check"));
        assertEquals(Fact.State.OK, b.get(A + ":ears").state);
    }

    @Test public void ownersAndPartsAreChecked() {
        Board b = new Board();
        try { b.report("Aurora", List.of(), 1, 0); fail(); } catch (IllegalArgumentException expected) { }
        try { b.report(A, List.of(Fact.ok("a", "x"), Fact.ok("a", "y")), 1, 0); fail(); } catch (IllegalArgumentException expected) { }
        try { Fact.ok("two words", "x"); fail(); } catch (IllegalArgumentException expected) { }
        try { Fact.ok("a", " "); fail(); } catch (IllegalArgumentException expected) { }
    }

    @Test public void onlyProblemsAndTheOwnersTurnsNeedALook() {
        assertTrue(Fact.State.MISSING.problem());
        assertTrue(Fact.State.OLD.problem());
        assertTrue(Fact.State.DEGRADED.problem());
        assertTrue(Fact.State.FAILED.problem());
        assertFalse(Fact.State.OK.problem());
        assertFalse(Fact.State.OFF.problem());
        assertFalse(Fact.State.WORKING.problem());
        assertFalse(Fact.State.UNKNOWN.problem());
        assertEquals(Fact.State.UNKNOWN, Fact.State.of("nonsense"));
        assertEquals(Fact.State.OLD, Fact.State.of("old"));
    }

    @SuppressWarnings("unchecked")
    @Test public void theWholeBoardIsJson() {
        Board b = new Board();
        b.report(A, List.of(Fact.ok("ears", "x"), Fact.missing("mic", "y").needsYou().repair("aurora.mic")), 100, 7);
        Map<String, Object> m = (Map<String, Object>) Json.parse(Json.json(b.toMap()));
        Map<String, Object> n = (Map<String, Object>) m.get("count");
        assertEquals(2.0, ((Number) n.get("facts")).doubleValue(), 0);
        assertEquals(1.0, ((Number) n.get("ok")).doubleValue(), 0);
        assertEquals(1.0, ((Number) n.get("needsYou")).doubleValue(), 0);
        List<Object> fs = (List<Object>) m.get("facts");
        assertEquals("missing", ((Map<String, Object>) fs.get(1)).get("state"));
        assertEquals("aurora.mic", ((Map<String, Object>) fs.get(1)).get("repair"));
        Map<String, Object> p = (Map<String, Object>) ((List<Object>) m.get("probes")).get(0);
        assertEquals(7.0, ((Number) p.get("tookMs")).doubleValue(), 0);
    }

    @Test public void theRecentChangesAreBounded() {
        Board b = new Board();
        for (int i = 0; i < Board.RECENT + 50; i++) b.report(A, List.of(Fact.draft("x", i % 2 == 0 ? Fact.State.OK : Fact.State.FAILED, "w")), i, 0);
        assertEquals(Board.RECENT, b.recent().size());
    }

    /* ---------------------------------------------------------------- Looks */

    static final class P implements Probe {
        final String owner; final long max; int looks; RuntimeException boom; List<Fact.Draft> give = new ArrayList<>();
        P(String owner, long max) { this.owner = owner; this.max = max; }
        @Override public String owner() { return owner; }
        @Override public long maxAgeMs() { return max; }
        @Override public List<Fact.Draft> look() { looks++; if (boom != null) throw boom; return give; }
    }

    @Test public void aFreshLookIsNotRepeated() {
        AtomicLong now = new AtomicLong(1000);
        P p = new P(A, 500); p.give.add(Fact.ok("ears", "x"));
        Looks l = new Looks(new Board(), List.of(p), now::get);
        l.look(null, false); l.look(null, false);
        assertEquals(1, p.looks);
        now.addAndGet(600);
        l.look(null, false);
        assertEquals(2, p.looks);
        l.look(A, true);
        assertEquals(3, p.looks);
    }

    @Test public void aProbeThatThrowsDoesNotStopTheOthers() {
        AtomicLong now = new AtomicLong(1000);
        P bad = new P(A, 0); bad.boom = new IllegalStateException("broken");
        P good = new P("update/setup", 0); good.give.add(Fact.ok("termux", "y"));
        Looks l = new Looks(new Board(), List.of(bad, good), now::get);
        l.look(null, true);
        assertEquals(Fact.State.FAILED, l.board().get(A + ":check").state);
        assertTrue(l.board().get(A + ":check").words.contains("IllegalStateException: broken"));
        assertEquals(Fact.State.OK, l.board().get("update/setup:termux").state);
    }

    @Test public void aReportThatBreaksTheRulesIsTheProbesFailedCheck() {
        P p = new P(A, 0); p.give.add(Fact.ok("ears", "x")); p.give.add(Fact.ok("ears", "y"));
        Looks l = new Looks(new Board(), List.of(p), () -> 5);
        l.look(null, true);
        assertTrue(l.board().get(A + ":check").words.contains("twice"));
    }

    @Test public void onlyTheNamedOwnerLooks() {
        P a = new P(A, 0), s = new P("update/setup", 0);
        Looks l = new Looks(new Board(), List.of(a, s), () -> 5);
        l.look("update/setup", true);
        assertEquals(0, a.looks);
        assertEquals(1, s.looks);
    }

    @Test public void twoProbesMayNotSpeakForOneStation() {
        try { new Looks(new Board(), List.of(new P(A, 0), new P(A, 0)), () -> 0); fail(); } catch (IllegalArgumentException expected) { }
    }
}
