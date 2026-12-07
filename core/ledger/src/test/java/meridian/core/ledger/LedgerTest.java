package meridian.core.ledger;

import static org.junit.Assert.*;
import org.junit.Test;

/** The Trust Ledger: sealed, chained, checked whole or only what is new; written exactly as Android's org.json writes. */
public class LedgerTest {
    private static String rep(char c, int n) { StringBuilder b = new StringBuilder(); for (int i = 0; i < n; i++) b.append(c); return b.toString(); }
    static Ledger.Record rec(String prev, String reasonSealed, String reasonKept) {
        String digest = Ledger.sha256(Ledger.canonical("id1", 1000L, "health.state", "core", "Survival Mode", "ONLINE->RECOVERY", reasonSealed, prev));
        return new Ledger.Record(1, "id1", 1000L, "health.state", "core", "Survival Mode", "ONLINE->RECOVERY", reasonKept, prev, digest);
    }
    static Ledger ledger(Ledger.Memory rows) { final long[] t = { 1000 }; final int[] n = { 0 }; return new Ledger(rows, () -> t[0] += 7, () -> "id-" + (++n[0])); }

    /** Clean-Meridian's LedgerSealTest, unchanged but for the names */
    @Test public void sealsAreChecked() {
        assertEquals("sealed as kept: right", Ledger.Seal.SEALED, Ledger.check(rec("p0", "short reason", "short reason"), "p0"));
        String longReason = rep('x', 450);
        assertEquals("shortened after its seal by the old code: link right, words not checkable", Ledger.Seal.SHORTENED, Ledger.check(rec("p0", longReason, longReason.substring(0, 400)), "p0"));
        assertEquals("a changed record is broken", Ledger.Seal.BROKEN, Ledger.check(rec("p0", "short reason", "another reason"), "p0"));
        assertEquals("a broken link is broken", Ledger.Seal.BROKEN, Ledger.check(rec("p0", "short reason", "short reason"), "pX"));
    }

    @Test public void writtenAsAndroidWritesIt() {
        /* Android's org.json escapes every "/", the quote, the backslash and the control characters; letters stay as they are */
        assertEquals("[1,\"id\\/1\",5,\"a\\\"b\",\"c\\\\d\",\"x\\ny\\tz\",\"\\u0001\\b\\f\\r\",\"café  \",\"https:\\/\\/x\\/y\"]",
            Ledger.canonical("id/1", 5, "a\"b", "c\\d", "x\ny\tz", "\u0001\b\f\r", "café  ", "https://x/y"));
        assertEquals(64, Ledger.sha256("").length());
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", Ledger.sha256(""));
    }

    @Test public void aChainChecksWholeAndOnlyWhatIsNew() {
        Ledger.Memory rows = new Ledger.Memory(); Ledger l = ledger(rows);
        assertEquals(1, l.start()); assertEquals("written once", 1, l.start());
        l.append("knowledge.put", "nullcloud", "card:c1", "SOURCE", "two independent sites state it: https://a.org/x and https://b.net/y");
        l.append("trust.move", "fixer", "card:c1", "SOURCE->VERIFIED", rep('r', 999));   /* shortened to 400, then sealed */
        Ledger.Verdict v = l.verify();
        assertTrue(v.ok); assertEquals(3, v.checked); assertEquals(0, v.shortened); assertEquals(rows.last().digest, v.head);
        assertEquals(400, rows.last().reason.length());
        assertEquals("", rows.get(0).prev); assertEquals(rows.get(1).digest, rows.get(2).prev);

        l.append("proof.permit", "core", "wifi.off", "permitted", "id: the owner asked");
        assertTrue("what is new checks", l.verifyNew());
        assertEquals(rows.last().digest, l.head());

        /* someone changes a stored record behind the ledger's back (its reason is at the limit, 400): after the marker that
           is no longer taken for the old code's shortening; the next whole check finds it, and it stays found */
        Ledger.Record r = rows.get(2);
        rows.put(2, new Ledger.Record(r.seq, r.id, r.at, r.event, r.actor, r.subject, "SOURCE->UNVERIFIED", r.reason, r.prev, r.digest));
        l.append("knowledge.put", "chat", "card:c2", "INFERRED", "");
        assertTrue("only new records are read: the change is behind the checked head", l.verifyNew());
        Ledger.Verdict w = l.verify();
        assertFalse(w.ok); assertEquals(r.id, w.failed); assertEquals(2, w.checked);
        assertFalse("after a failed whole check nothing passes until the chain is whole again", l.verifyNew());
        assertEquals(3, l.recent(3).size()); assertEquals("knowledge.put", l.recent(1).get(0).event);
    }

    @Test public void beforeTheMarkerTheOldShorteningIsKnownAfterItNot() {
        Ledger.Memory rows = new Ledger.Memory(); Ledger l = ledger(rows);
        /* an old phone's record: sealed with its whole reason, kept shortened to 400 */
        String full = rep('w', 450), dig = Ledger.sha256(Ledger.canonical("old-1", 1, "knowledge.put", "chat", "card:x", "SOURCE", full, ""));
        rows.append(new Ledger.Record(0, "old-1", 1, "knowledge.put", "chat", "card:x", "SOURCE", full.substring(0, 400), "", dig));
        l.start();
        Ledger.Verdict v = l.verify();
        assertTrue("before the marker: told apart, the chain holds", v.ok); assertEquals(1, v.shortened);
        /* the same kind of record after the marker is a change */
        String dig2 = Ledger.sha256(Ledger.canonical("new-1", 9, "knowledge.put", "chat", "card:y", "SOURCE", full, rows.last().digest));
        rows.append(new Ledger.Record(0, "new-1", 9, "knowledge.put", "chat", "card:y", "SOURCE", full.substring(0, 400), rows.last().digest, dig2));
        assertFalse(l.verifyNew());
        assertFalse(l.verify().ok);
    }

    @Test public void anEmptyChainIsWhole() {
        Ledger l = ledger(new Ledger.Memory());
        Ledger.Verdict v = l.verify();
        assertTrue(v.ok); assertEquals(0, v.checked); assertEquals("", v.head); assertTrue(l.verifyNew());
    }
}
