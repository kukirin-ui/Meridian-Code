package meridian.core.ledger;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * The Trust Ledger: every trust decision of the family (a card kept, a label moved, an action permitted or verified, a
 * state of health) as one record sealed with SHA-256 and chained to the record before it. Never edited, never deleted: a
 * correction is a new record.
 *
 *   append(event, actor, subject, decision, reason)   shortened to its limits first, then sealed (so it can be checked)
 *   verify()                                          the whole chain (in the rest window)
 *   verifyNew()                                       only what was written since the last check (cheap, every publish)
 *   recent(n)                                         the newest records
 *
 * The seal is made of the record's text exactly as Android's org.json writes it (every "/" escaped), so the chains already
 * on phones still check.
 *
 *   start()                                           once, when Core starts: writes the marker SEALED_SINCE if the chain
 *                                                     has none. The old code shortened some records after sealing them, so
 *                                                     a record before the marker with a field at its limit may be told
 *                                                     apart as SHORTENED; after the marker every record was sealed after
 *                                                     shortening, so any mismatch there is a change, and BROKEN. Where the records live is a port (Rows): memory for tests, SQLite on the phone (SCHEMA).
 */
public final class Ledger {
    /** the most each field keeps */
    public static final int EVENT = 64, ACTOR = 32, SUBJECT = 200, DECISION = 64, REASON = 400;
    /** the table on the phone, as the old Core had it */
    public static final String SCHEMA = "CREATE TABLE IF NOT EXISTS trust (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at INTEGER NOT NULL,"
        + " event TEXT NOT NULL, actor TEXT NOT NULL, subject TEXT NOT NULL, decision TEXT NOT NULL, reason TEXT NOT NULL,"
        + " prev TEXT NOT NULL, digest TEXT NOT NULL UNIQUE)";

    /** one record; seq is its place in the chain (from 1) */
    public static final class Record {
        public final long seq, at; public final String id, event, actor, subject, decision, reason, prev, digest;
        public Record(long seq, String id, long at, String event, String actor, String subject, String decision, String reason, String prev, String digest) {
            this.seq = seq; this.id = id; this.at = at; this.event = event; this.actor = actor; this.subject = subject; this.decision = decision; this.reason = reason; this.prev = prev; this.digest = digest;
        }
    }
    /** where the records live: appended in order, read in order */
    public interface Rows {
        /** the newest record, or null */
        Record last();
        /** appends; the record gets the next seq */
        Record append(Record r);
        /** every record with seq greater than after, oldest first */
        List<Record> after(long after);
        /** the newest n, newest first */
        List<Record> newest(int n);
    }
    /** what a record is against the chain */
    public enum Seal { SEALED, SHORTENED, BROKEN }
    /** a check of the chain */
    public static final class Verdict {
        public final boolean ok; public final int checked, shortened; public final String head, failed;
        Verdict(boolean ok, int checked, int shortened, String head, String failed) { this.ok = ok; this.checked = checked; this.shortened = shortened; this.head = head; this.failed = failed; }
    }

    private final Rows rows; private final LongSupplier clock; private final Supplier<String> ids;
    /** the marker's event: from this record on, every record was shortened before it was sealed */
    public static final String SEALED_SINCE = "ledger.sealed-since";
    private long verifiedSeq = 0, sealedSince = 0; private String verifiedHead = ""; private boolean chainOk = true;

    /** clock: milliseconds; ids: a new unique id per record (a UUID on the phone) */
    public Ledger(Rows rows, LongSupplier clock, Supplier<String> ids) { this.rows = rows; this.clock = clock; this.ids = ids; }

    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    public synchronized Record append(String event, String actor, String subject, String decision, String reason) {
        Record last = rows.last(); String prev = last == null ? "" : last.digest, id = ids.get(); long at = clock.getAsLong();
        /* shortened first, then sealed: a seal made of the whole text over a shortened record could never be checked again */
        event = clip(event, EVENT); actor = clip(actor, ACTOR); subject = clip(subject, SUBJECT); decision = clip(decision, DECISION); reason = clip(reason, REASON);
        String digest = sha256(canonical(id, at, event, actor, subject, decision, reason, prev));
        return rows.append(new Record(0, id, at, event, actor, subject, decision, reason, prev, digest));
    }

    /** one record against the record before it: sealed and right; shortened after its seal by the old code (its link is right, its words cannot be checked); or broken */
    public static Seal check(Record r, String prev) { return check(r, prev, true); }
    /** mayBeShortened: false after the marker, where a mismatch can only be a change */
    public static Seal check(Record r, String prev, boolean mayBeShortened) {
        if (!prev.equals(r.prev)) return Seal.BROKEN;
        if (sha256(canonical(r.id, r.at, r.event, r.actor, r.subject, r.decision, r.reason, r.prev)).equals(r.digest)) return Seal.SEALED;
        return mayBeShortened && shortened(r) ? Seal.SHORTENED : Seal.BROKEN;
    }

    /** once, when Core starts: the marker, if the chain has none; returns its place in the chain */
    public synchronized long start() {
        for (Record r : rows.after(0)) if (SEALED_SINCE.equals(r.event)) { sealedSince = r.seq; return sealedSince; }
        sealedSince = append(SEALED_SINCE, "core", "trust ledger", "sealed after shortening", "from this record on every record was shortened before it was sealed").seq;
        return sealedSince;
    }
    /** a field exactly at the length the old code cut it to: the record was shortened after it was sealed */
    static boolean shortened(Record r) {
        return r.event.length() == EVENT || r.actor.length() == ACTOR || r.subject.length() == SUBJECT || r.decision.length() == DECISION || r.reason.length() == REASON;
    }

    /** the whole chain, from the first record */
    public synchronized Verdict verify() {
        String prev = ""; int checked = 0, shortenedN = 0; boolean ok = true; String failed = "";
        boolean marked = false;
        for (Record r : rows.after(0)) {
            Seal k = check(r, prev, !marked);
            if (k == Seal.BROKEN) { ok = false; failed = r.id; break; }
            if (SEALED_SINCE.equals(r.event) && k == Seal.SEALED) { marked = true; sealedSince = r.seq; }
            if (k == Seal.SHORTENED) shortenedN++;
            prev = r.digest; checked++;
        }
        Verdict v = new Verdict(ok, checked, shortenedN, prev, failed);
        /* the incremental check starts from here */
        chainOk = ok; Record last = rows.last();
        verifiedSeq = ok && last != null ? last.seq : 0; verifiedHead = ok && last != null ? last.digest : "";
        return v;
    }

    /** only the records written since the last check; once broken, it stays false until a whole check says otherwise */
    public synchronized boolean verifyNew() {
        if (!chainOk) return false;
        for (Record r : rows.after(verifiedSeq)) {
            if (check(r, verifiedHead, sealedSince == 0 || r.seq < sealedSince) == Seal.BROKEN) { chainOk = false; return false; }
            if (sealedSince == 0 && SEALED_SINCE.equals(r.event)) sealedSince = r.seq;
            verifiedSeq = r.seq; verifiedHead = r.digest;
        }
        return true;
    }
    public synchronized String head() { return verifiedHead; }
    public synchronized boolean ok() { return chainOk; }

    /** the newest records (1 to 100), newest first */
    public List<Record> recent(int n) { return rows.newest(Math.max(1, Math.min(100, n))); }

    /* ---------------------------------------------------------------- the seal */
    /** the record's text as Android's org.json writes [1, id, at, event, actor, subject, decision, reason, prev] */
    static String canonical(String id, long at, String event, String actor, String subject, String decision, String reason, String prev) {
        StringBuilder o = new StringBuilder("[1,");
        string(o, id); o.append(',').append(at);
        for (String s : new String[] { event, actor, subject, decision, reason, prev }) { o.append(','); string(o, s); }
        return o.append(']').toString();
    }
    /** a JSON string exactly as Android's org.json (JSONStringer) writes one: " \ and / escaped, the control characters too */
    static void string(StringBuilder out, String v) {
        out.append('"');
        for (int i = 0; i < v.length(); i++) {
            char c = v.charAt(i);
            switch (c) {
                case '"': case '\\': case '/': out.append('\\').append(c); break;
                case '\t': out.append("\\t"); break;
                case '\b': out.append("\\b"); break;
                case '\n': out.append("\\n"); break;
                case '\r': out.append("\\r"); break;
                case '\f': out.append("\\f"); break;
                default: if (c <= 0x1F) out.append(String.format(Locale.ROOT, "\\u%04x", (int) c)); else out.append(c);
            }
        }
        out.append('"');
    }
    static String sha256(String s) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); StringBuilder b = new StringBuilder(64);
            for (byte x : h) b.append(String.format(Locale.ROOT, "%02x", x & 0xff));
            return b.toString();
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException("SHA-256 unavailable", e); }
    }

    /** the records in memory (tests; a phone keeps them in SQLite) */
    public static final class Memory implements Rows {
        private final List<Record> all = new ArrayList<>();
        @Override public synchronized Record last() { return all.isEmpty() ? null : all.get(all.size() - 1); }
        @Override public synchronized Record append(Record r) { Record x = new Record(all.size() + 1, r.id, r.at, r.event, r.actor, r.subject, r.decision, r.reason, r.prev, r.digest); all.add(x); return x; }
        @Override public synchronized List<Record> after(long after) { List<Record> o = new ArrayList<>(); for (Record r : all) if (r.seq > after) o.add(r); return o; }
        @Override public synchronized List<Record> newest(int n) { List<Record> o = new ArrayList<>(); for (int i = all.size() - 1; i >= 0 && o.size() < n; i--) o.add(all.get(i)); return o; }
        /** replaces a record as it is (a test changing a stored record behind the ledger's back) */
        public synchronized void put(int index, Record r) { all.set(index, r); }
        public synchronized Record get(int index) { return all.get(index); }
    }
}
