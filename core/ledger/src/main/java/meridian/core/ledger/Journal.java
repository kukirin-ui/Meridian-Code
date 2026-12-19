package meridian.core.ledger;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import meridian.core.secrets.SecretScan;
import meridian.kernel.db.Db;

/**
 * Everything that happened, in one place: each change of a fact on the Board, each job's outcome, each failure, with the
 * build it happened in. The Flight recorder (failures) and Pulse (each part's last run) are views of it; nothing keeps a
 * second history.
 *
 * Like Kubernetes' events: the same thing again (same kind, subject, outcome and words, numbers aside) within
 * {@link #GROUP_MS} of its last time, in the same build, is one line whose count goes up, not a new line. So a failure
 * that repeats a thousand times is one line saying 1000, and the list stays fast.
 *
 * Text that looks like a secret (a key, a token, a password) is never written: the line says it was left out.
 * The newest {@link #KEEP_ROWS} lines and {@link #KEEP_DAYS} days are kept; older ones are trimmed when written past.
 */
public final class Journal {

    public static final long GROUP_MS = 10 * 60_000L;
    public static final int KEEP_ROWS = 20_000, KEEP_DAYS = 30, WORDS = 400, DETAIL = 8_000;
    public static final String CHANGE = "change", JOB = "job", FAILURE = "failure", NOTE = "note";

    public static final String SCHEMA = "CREATE TABLE IF NOT EXISTS journal (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, "
        + "last INTEGER NOT NULL, count INTEGER NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, fromState TEXT, toState TEXT, "
        + "words TEXT NOT NULL, detail TEXT, build TEXT NOT NULL, gkey TEXT NOT NULL); "
        + "CREATE INDEX IF NOT EXISTS journal_key ON journal (gkey, last); CREATE INDEX IF NOT EXISTS journal_last ON journal (last); "
        + "CREATE INDEX IF NOT EXISTS journal_kind ON journal (kind, last)";

    /** one line: first and last time, how many times, what, about what, from and to, in which build */
    public static final class Entry {
        public final long id, at, last, count; public final String kind, subject, from, to, words, detail, build;
        Entry(long id, long at, long last, long count, String kind, String subject, String from, String to, String words, String detail, String build) {
            this.id = id; this.at = at; this.last = last; this.count = count; this.kind = kind; this.subject = subject;
            this.from = from; this.to = to; this.words = words; this.detail = detail; this.build = build;
        }
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id); m.put("at", at); m.put("last", last); m.put("count", count); m.put("kind", kind); m.put("subject", subject);
            if (from != null) m.put("from", from);
            if (to != null) m.put("to", to);
            m.put("words", words);
            if (detail != null && !detail.isEmpty()) m.put("detail", detail);
            m.put("build", build);
            return m;
        }
    }

    private final Db db;
    private final String build;
    private int sinceTrim;

    /** build: the versionCode and versionName this Core runs ("222 4.0.2"), written on every line */
    public Journal(Db db, String build) {
        this.db = db; this.build = build == null || build.isEmpty() ? "unknown" : build;
        for (String q : SCHEMA.split("; ")) db.exec(q);
    }

    public String build() { return build; }

    /** write one thing that happened at now; a repeat within GROUP_MS in this build adds to the line it repeats */
    public synchronized Entry write(long now, String kind, String subject, String from, String to, String words, String detail) {
        if (kind == null || kind.isEmpty() || subject == null || subject.isEmpty()) throw new IllegalArgumentException("a journal line needs a kind and a subject");
        String w = clean(words, WORDS), d = detail == null ? null : clean(detail, DETAIL);
        if (w.isEmpty()) w = subject + (to == null ? "" : ": " + to);
        String key = key(kind, subject, to, w);
        List<Map<String, Object>> same = db.rows("SELECT id, at, count FROM journal WHERE gkey=? AND build=? AND last>=? ORDER BY last DESC LIMIT 1", key, build, now - GROUP_MS);
        if (!same.isEmpty()) {
            long id = n(same.get(0).get("id")), count = n(same.get(0).get("count")) + 1;
            db.exec("UPDATE journal SET last=?, count=?, detail=COALESCE(?, detail) WHERE id=?", now, count, d, id);
            return new Entry(id, n(same.get(0).get("at")), now, count, kind, subject, from, to, w, d, build);
        }
        db.exec("INSERT INTO journal (at, last, count, kind, subject, fromState, toState, words, detail, build, gkey) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            now, now, 1, kind, subject, from, to, w, d, build, key);
        long id = n(db.rows("SELECT MAX(id) AS id FROM journal").get(0).get("id"));
        if (++sinceTrim >= 200) { sinceTrim = 0; trim(now); }
        return new Entry(id, now, now, 1, kind, subject, from, to, w, d, build);
    }

    /** keep the newest KEEP_ROWS lines and KEEP_DAYS days */
    public synchronized void trim(long now) {
        db.exec("DELETE FROM journal WHERE last < ?", now - KEEP_DAYS * 86_400_000L);
        db.exec("DELETE FROM journal WHERE id NOT IN (SELECT id FROM journal ORDER BY last DESC LIMIT " + KEEP_ROWS + ")");
    }

    /**
     * lines, newest first. kind null: every kind; thisBuild: only this build's (false: every build); text: words, subject
     * or detail contain it (case ignored), null for all; limit at most 1000.
     */
    public List<Entry> find(String kind, boolean thisBuild, String text, int limit) {
        StringBuilder q = new StringBuilder("SELECT * FROM journal WHERE 1=1");
        List<Object> a = new ArrayList<>();
        if (kind != null && !kind.isEmpty()) { q.append(" AND kind=?"); a.add(kind); }
        if (thisBuild) { q.append(" AND build=?"); a.add(build); }
        if (text != null && !text.trim().isEmpty()) {
            q.append(" AND (lower(words) LIKE ? OR lower(subject) LIKE ? OR lower(COALESCE(detail,'')) LIKE ?)");
            String t = "%" + text.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
            a.add(t); a.add(t); a.add(t);
        }
        q.append(" ORDER BY last DESC LIMIT ").append(Math.max(1, Math.min(1000, limit)));
        List<Entry> out = new ArrayList<>();
        for (Map<String, Object> r : db.rows(q.toString(), a.toArray())) out.add(entry(r));
        return out;
    }

    /** how many lines and how many times things happened, by kind, for this build and in all */
    public Map<String, Object> counts() {
        Map<String, Object> m = new LinkedHashMap<>();
        for (Map<String, Object> r : db.rows("SELECT kind, build=? AS mine, COUNT(*) AS lines, SUM(count) AS times FROM journal GROUP BY kind, mine", build)) {
            String k = String.valueOf(r.get("kind")) + (n(r.get("mine")) == 1 ? ".thisBuild" : ".earlier");
            Map<String, Object> v = new LinkedHashMap<>(); v.put("lines", n(r.get("lines"))); v.put("times", n(r.get("times")));
            m.put(k, v);
        }
        return m;
    }

    /* ---------------------------------------------------------------- inside */

    /** what makes two lines the same thing: the failure's fingerprint (fixer/fingerprint: quotes, places, versions, hashes
     *  and paths aside), with counts and times aside too */
    static String key(String kind, String subject, String to, String words) {
        String w = meridian.fixer.fingerprint.Fingerprint.normalize(words).replaceAll("[0-9]+", "#");
        return kind + "|" + subject + "|" + (to == null ? "" : to) + "|" + w;
    }

    /** shortened, and never with a secret in it */
    static String clean(String s, int max) {
        if (s == null) return "";
        String t = s.trim();
        List<String> found = SecretScan.scan(t);
        if (!found.isEmpty()) return "[left out: it looked like a secret (" + String.join(", ", found) + ")]";
        return t.length() <= max ? t : t.substring(0, max - 1) + "…";
    }

    static Entry entry(Map<String, Object> r) {
        return new Entry(n(r.get("id")), n(r.get("at")), n(r.get("last")), n(r.get("count")), s(r.get("kind")), s(r.get("subject")),
            (String) r.get("fromState"), (String) r.get("toState"), s(r.get("words")), (String) r.get("detail"), s(r.get("build")));
    }
    static long n(Object o) { return o == null ? 0 : o instanceof Number ? ((Number) o).longValue() : Long.parseLong(String.valueOf(o)); }
    static String s(Object o) { return o == null ? "" : String.valueOf(o); }
}
