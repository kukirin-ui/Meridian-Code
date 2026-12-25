package meridian.bus.link;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** A page that opens does not stand still for the same answer twice, and never gets an answer older than a write. */
public class RecentReadsTest {
    private static final String NS = "port.tlm.phone", K = RecentReads.key("get", NS, "v");

    @Test public void anAnswerCountsLongerWhileThePageStarts() {
        RecentReads<String> r = new RecentReads<>(); r.started(1000);
        assertNull(r.now(K, 1000)); r.heard(K, NS, "a", r.turn(NS), 1010);
        assertEquals("a", r.now(K, 1010 + RecentReads.START_FRESH_MS));
        assertNull(r.now(K, 1011 + RecentReads.START_FRESH_MS));
        long later = 1000 + RecentReads.START_MS;
        r.heard(K, NS, "b", r.turn(NS), later);
        assertEquals("b", r.now(K, later + RecentReads.FRESH_MS)); assertNull(r.now(K, later + RecentReads.FRESH_MS + 1));
    }
    @Test public void aWriteEndsTheAnswerAndTheOneOnItsWay() {
        RecentReads<String> r = new RecentReads<>(); r.started(0);
        r.heard(K, NS, "old", r.turn(NS), 1); long turn = r.turn(NS);
        r.changed(NS); assertNull(r.now(K, 2));
        r.heard(K, NS, "old again", turn, 3); assertNull(r.now(K, 3));
        r.heard(K, NS, "new", r.turn(NS), 4); assertEquals("new", r.now(K, 4));
        r.changed("port.tlm.phon"); assertEquals("another namespace's change leaves it", "new", r.now(K, 5));
    }
    @Test public void messagesAndCommandsAlwaysComeFromCore() {
        assertFalse(RecentReads.kept("list", "port.cmd.chat")); assertFalse(RecentReads.kept("list", "port.evr.app")); assertFalse(RecentReads.kept("put", NS)); assertFalse(RecentReads.kept("get", null));
        assertTrue(RecentReads.kept("get", NS) && RecentReads.kept("list", "learned") && RecentReads.kept("since", "learned"));
    }
    @Test public void theNextStartKnowsWhatThisOneAsked() {
        RecentReads<String> r = new RecentReads<>(); r.started(0);
        r.now(K, 1); r.now(K, 2); r.now(RecentReads.key("list", "learned", null), 3); r.now(RecentReads.key("get", "late", "v"), RecentReads.START_MS);
        assertEquals(2, r.asked().size());
        assertEquals("learned", RecentReads.parts(r.asked().get(1))[1]);
        assertNull(RecentReads.parts("rubbish")); assertNull(RecentReads.parts("put\nx\ny"));
        for (int i = 0; i < 500; i++) r.now(RecentReads.key("get", "n" + i, "v"), 4);
        assertEquals(RecentReads.MOST, r.asked().size());
    }
}
