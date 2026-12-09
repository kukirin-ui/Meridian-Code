package meridian.library.mind;

import meridian.kernel.db.Db;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import meridian.kernel.bandit.Arm;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Trust;

/**
 * Core's knowledge, the one store of the suite (the old Core Mind, 3.0.x): documents, cards, skills and context, searched
 * by their words (FTS5, BM25), each with its trust; and what every learner reports about its actions (outcomes), kept as
 * Beta beliefs that forget slowly. No app keeps a second database of record: an app sends mind.put and mind.outcome here.
 *
 *   put: a record. A writer may say where it came from (SOURCE at most); only Core's own evidence raises a trust
 *        further. An app's record under its own id changes in place; another app's id is refused. The same text is one
 *        record (exact: the same words; near: SimHash within 3 bits). A document is kept in passages of about 1,200
 *        characters. retire: true moves an app's own record out, whole and restorable; nothing is deleted.
 *   query: the best passages for some words: BM25 (title 3x), weighed by trust and by how useful the record proved.
 *   outcome: a learner's result for an action (reward 0..1, evidence). It moves the learner's belief and, for a card, the
 *        card's use and trust (kernel/trust: evidence of success verifies, of failure lowers; a sandbox measures at most;
 *        another app's success confirms).
 * Not here (their own stations): the fix library's cards (library/card), episodes (library/episodes), the trust ledger
 * (core/ledger), the mirror (library/mirror). Same input, same answer: the clock and the ids come in from outside.
 */
public final class Mind {
    public static final int CHUNK = 1200, MAX_LIMIT = 50;
    public static final double LAMBDA = 0.98;
    static final Pattern ID = Pattern.compile("[a-z][a-z0-9-]{2,63}");
    static final Set<String> KINDS = Set.of("doc", "card", "skill", "ctx");

    private final Db db; private final LongSupplier now; private final Supplier<String> ids;

    public Mind(Db db, LongSupplier now, Supplier<String> ids) { this.db = db; this.now = now; this.ids = ids; schema(); }

    void schema() {
        db.exec("CREATE TABLE IF NOT EXISTS doc (id TEXT PRIMARY KEY, kind TEXT NOT NULL, url TEXT, title TEXT, body TEXT, trust TEXT NOT NULL,"
            + " app TEXT NOT NULL, hash TEXT NOT NULL, sim INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)");
        db.exec("CREATE UNIQUE INDEX IF NOT EXISTS doc_hash ON doc(kind, hash)");
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS text_fts USING fts5(title, text, doc UNINDEXED, kind UNINDEXED, tokenize='unicode61 remove_diacritics 2')");
        db.exec("CREATE TABLE IF NOT EXISTS outcome (n INTEGER PRIMARY KEY, learner TEXT NOT NULL, action TEXT NOT NULL, ctx TEXT, reward REAL NOT NULL,"
            + " evidence TEXT, card TEXT, at INTEGER NOT NULL)");
        db.exec("CREATE TABLE IF NOT EXISTS arm (key TEXT PRIMARY KEY, alpha REAL NOT NULL, beta REAL NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL)");
        db.exec("CREATE TABLE IF NOT EXISTS retired (id TEXT PRIMARY KEY, kind TEXT NOT NULL, row TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)");
    }

    /* ---------------------------------------------------------------- put */

    public Map<String, Object> put(Map<String, Object> in, String caller) {
        String kind = str(in, "kind", "card");
        if (!KINDS.contains(kind)) throw new IllegalArgumentException("kind must be doc, card, skill or ctx");
        /* a record under its writer's own id: an app's id always; Core's when it is an id of that form (a build card) */
        String given = clip(str(in, "id", ""), 64), own = !"core".equals(caller) || ID.matcher(given).matches() ? given : "";
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true);
        if (Boolean.TRUE.equals(in.get("retire"))) {
            if (own.isEmpty()) throw new IllegalArgumentException("retire needs the id of the app's own record");
            List<Map<String, Object>> ex = db.rows("SELECT app, kind FROM doc WHERE id=?", own);
            if (ex.isEmpty()) { res.put("id", own); res.put("retired", false); return res; }
            if (!caller.equals(ex.get(0).get("app")) || !kind.equals(ex.get(0).get("kind"))) throw new IllegalArgumentException("that id is not this app's " + kind);
            retire(own, clip("retired by its app (" + caller + "): " + str(in, "reason", "removed by the owner"), 300));
            res.put("id", own); res.put("retired", true); return res;
        }
        String title = clip(str(in, "title", ""), 300), url = clip(str(in, "url", ""), 2000), body = str(in, "doc".equals(kind) ? "text" : "body", "");
        if (body.trim().isEmpty()) throw new IllegalArgumentException("nothing to store");
        Trust asked = Trust.of(str(in, "trust", "UNVERIFIED"));
        Trust trust = asked.ordinal() > Trust.SOURCE.ordinal() && !"core".equals(caller) ? Trust.SOURCE : asked;
        List<String> toks = Text.tokens(title + " " + body);
        String hash = sha256(String.join(" ", toks)); long sim = Text.simhash(toks), at = now.getAsLong();

        if (!own.isEmpty() && !"doc".equals(kind)) {
            if (!ID.matcher(own).matches()) throw new IllegalArgumentException("an app's id is 3 to 64 lowercase letters, digits and dashes, starting with a letter");
            List<Map<String, Object>> ex = db.rows("SELECT app, kind, trust FROM doc WHERE id=?", own);
            boolean update = !ex.isEmpty();
            if (update && (!caller.equals(ex.get(0).get("app")) || !kind.equals(ex.get(0).get("kind")))) { res.put("ok", false); res.put("why", "that id already belongs to another record"); return res; }
            List<Map<String, Object>> clash = db.rows("SELECT id FROM doc WHERE kind=? AND hash=? AND id<>?", kind, hash, own);
            if (!clash.isEmpty()) { res.put("ok", false); res.put("why", "the same text is already stored as " + clash.get(0).get("id")); return res; }
            String kept = update ? max(Trust.of((String) ex.get(0).get("trust")), trust).name() : trust.name();
            if (update) db.exec("UPDATE doc SET url=?, title=?, body=?, trust=?, hash=?, sim=?, at=? WHERE id=?", url, title, body, kept, hash, sim, at, own);
            else db.exec("INSERT INTO doc (id, kind, url, title, body, trust, app, hash, sim, at) VALUES (?,?,?,?,?,?,?,?,?,?)", own, kind, url, title, body, kept, caller, hash, sim, at);
            db.exec("DELETE FROM text_fts WHERE doc=?", own);
            db.exec("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", title, body, own, kind);
            res.put("id", own); res.put("updated", update); res.put("trust", kept); return res;
        }
        List<Map<String, Object>> same = db.rows("SELECT id FROM doc WHERE kind=? AND hash=?", kind, hash);
        if (!same.isEmpty()) { res.put("id", same.get(0).get("id")); res.put("dup", "exact"); res.put("trust", trust.name()); return res; }
        String near = nearCopy(kind, toks, sim);
        if (near != null) { res.put("id", near); res.put("dup", "near"); return res; }
        String id = "core".equals(caller) ? clip(str(in, "id", ""), 64) : "";
        if (id.isEmpty()) id = kind.charAt(0) + "-" + ids.get();
        db.exec("INSERT OR REPLACE INTO doc (id, kind, url, title, body, trust, app, hash, sim, at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            id, kind, url, title, "doc".equals(kind) ? clip(body, 600) : body, trust.name(), caller, hash, sim, at);
        db.exec("DELETE FROM text_fts WHERE doc=?", id);
        int chunks = 0;
        if ("doc".equals(kind)) for (String p : split(body, CHUNK)) { db.exec("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", title, p, id, kind); chunks++; }
        else db.exec("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", title, body, id, kind);
        res.put("id", id); res.put("chunks", (long) chunks); res.put("trust", trust.name()); return res;
    }

    String nearCopy(String kind, List<String> toks, long sim) {
        String q = ftsQuery(toks, 12);
        if (q.isEmpty()) return null;
        for (Map<String, Object> h : db.rows("SELECT d.id AS id, d.sim AS sim FROM text_fts f JOIN doc d ON d.id=f.doc WHERE text_fts MATCH ? AND d.kind=? ORDER BY bm25(text_fts) LIMIT 5", q, kind))
            if (Text.hamming(((Number) h.get("sim")).longValue(), sim) <= 3) return (String) h.get("id");
        return null;
    }

    void retire(String id, String reason) {
        List<Map<String, Object>> r = db.rows("SELECT id, kind, url, title, body, trust, app, hash, sim, hits, at FROM doc WHERE id=?", id);
        if (r.isEmpty()) return;
        Map<String, Object> row = new LinkedHashMap<>(r.get(0)); row.put("parts", db.rows("SELECT title, text FROM text_fts WHERE doc=?", id));
        db.exec("INSERT OR REPLACE INTO retired (id, kind, row, reason, at) VALUES (?,?,?,?,?)", id, row.get("kind"), meridian.kernel.json.Json.json(row), reason, now.getAsLong());
        db.exec("DELETE FROM text_fts WHERE doc=?", id);
        db.exec("DELETE FROM doc WHERE id=?", id);
    }

    /* ---------------------------------------------------------------- query */

    public Map<String, Object> query(Map<String, Object> in) {
        List<String> toks = Text.tokens(str(in, "q", ""));
        int limit = (int) Math.max(1, Math.min(MAX_LIMIT, num(in, "limit", 10))), offset = (int) Math.max(0, num(in, "offset", 0));
        Object kv = in.get("kinds"); Set<String> kinds = kv instanceof List ? new HashSet<>() : null;
        if (kinds != null) for (Object k : (List<?>) kv) kinds.add(String.valueOf(k));
        List<Map<String, Object>> hits = new ArrayList<>();
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true); res.put("hits", hits);
        String q = ftsQuery(toks, 24);
        if (q.isEmpty()) return res;
        Set<String> seen = new HashSet<>();
        for (Map<String, Object> r : db.rows("SELECT d.id AS id, d.kind AS kind, d.title AS title, f.text AS text, d.trust AS trust, d.url AS url, -bm25(text_fts, 3.0, 1.0) AS s"
                + " FROM text_fts f JOIN doc d ON d.id=f.doc WHERE text_fts MATCH ? ORDER BY bm25(text_fts, 3.0, 1.0) LIMIT ? OFFSET ?", q, (long) limit * 4, (long) offset)) {
            if (kinds != null && !kinds.contains(r.get("kind"))) continue;
            if (!seen.add(r.get("id") + "|" + String.valueOf(r.get("text")).hashCode())) continue;
            Trust t = Trust.of((String) r.get("trust"));
            double bm = ((Number) r.get("s")).doubleValue(), use = armMean("use:" + r.get("id")), score = bm * (1 + 0.15 * t.ordinal()) * (0.5 + use);
            Map<String, Object> h = new LinkedHashMap<>();
            h.put("id", r.get("id")); h.put("kind", r.get("kind")); h.put("title", r.get("title")); h.put("text", clip(String.valueOf(r.get("text")), 1200));
            h.put("trust", t.name()); h.put("url", r.get("url")); h.put("score", round(score));
            h.put("why", "bm25 " + round(bm) + " · trust " + t.name() + " · use " + round(use));
            hits.add(h);
        }
        hits.sort((a, b) -> Double.compare((Double) b.get("score"), (Double) a.get("score")));
        while (hits.size() > limit) hits.remove(hits.size() - 1);
        return res;
    }

    /* ---------------------------------------------------------------- outcome */

    public Map<String, Object> outcome(Map<String, Object> in, String caller) {
        String learner = str(in, "learner", caller), action = clip(str(in, "action", ""), 120), c = clip(str(in, "ctx", ""), 64);
        if (!learner.equals(caller) && !"core".equals(caller)) throw new IllegalArgumentException("a learner reports only its own outcomes");
        if (action.isEmpty()) throw new IllegalArgumentException("action is required");
        double r0 = num(in, "reward", -1);
        if (r0 < 0 || r0 > 1 || Double.isNaN(r0)) throw new IllegalArgumentException("reward 0..1 is required");
        String evidence = clip(str(in, "evidence", ""), 200), card = clip(str(in, "card", ""), 64);
        db.exec("INSERT INTO outcome (learner, action, ctx, reward, evidence, card, at) VALUES (?,?,?,?,?,?,?)", learner, action, c, r0, evidence, card, now.getAsLong());
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true); res.put("mean", round(updateArm(learner + ":" + action + "|" + c, r0)));
        if (!card.isEmpty()) {
            updateArm("use:" + card, r0);
            List<Map<String, Object>> rec = db.rows("SELECT trust, app FROM doc WHERE id=?", card);
            if (!rec.isEmpty()) {
                Trust was = Trust.of((String) rec.get(0).get("trust"));
                Trust after = afterOutcome(was, r0, !evidence.isEmpty(), str(in, "scope", ""), !learner.equals(rec.get(0).get("app")));
                if (after != was) { db.exec("UPDATE doc SET trust=? WHERE id=?", after.name(), card); res.put("was", was.name()); }
                db.exec("UPDATE doc SET hits=hits+1 WHERE id=?", card);
                res.put("trust", after.name());
            }
        }
        return res;
    }

    /**
     * What one outcome does to a record's trust (the old CardRules.afterOutcome). scope "sandbox" (Parallel's Sandbox) or
     * "measured" (one bench on the phone): a success with evidence makes it OBSERVED at most, never VERIFIED; VERIFIED
     * comes from a success in real use.
     */
    public static Trust afterOutcome(Trust was, double reward, boolean evidence, String scope, boolean otherApp) {
        if (evidence && reward >= 0.999) return "sandbox".equals(scope) || "measured".equals(scope) ? was.after("measured") : was.after("verify-pass");
        if (evidence && reward <= 0.001) return was.after("verify-fail");
        if (reward >= 0.5 && otherApp) return was.after("confirm");
        return was;
    }

    /** a learner's Beta belief after one reward (forgets at LAMBDA); its mean */
    public double updateArm(String key, double reward) {
        List<Map<String, Object>> a = db.rows("SELECT alpha, beta, n FROM arm WHERE key=?", key);
        Arm arm = a.isEmpty() ? new Arm(LAMBDA) : new Arm(((Number) a.get(0).get("alpha")).doubleValue(), ((Number) a.get(0).get("beta")).doubleValue(), LAMBDA);
        arm.update(reward);
        long n = a.isEmpty() ? 1 : ((Number) a.get(0).get("n")).longValue() + 1;
        db.exec("INSERT OR REPLACE INTO arm (key, alpha, beta, n, at) VALUES (?,?,?,?,?)", key, arm.alpha, arm.beta, n, now.getAsLong());
        return arm.mean();
    }
    /** a stored arm, or null when this phone has no outcome for it yet */
    public Arm arm(String key) {
        List<Map<String, Object>> a = db.rows("SELECT alpha, beta FROM arm WHERE key=?", key);
        return a.isEmpty() ? null : new Arm(((Number) a.get(0).get("alpha")).doubleValue(), ((Number) a.get(0).get("beta")).doubleValue(), LAMBDA);
    }
    public double armMean(String key) {
        List<Map<String, Object>> a = db.rows("SELECT alpha, beta FROM arm WHERE key=?", key);
        if (a.isEmpty()) return 0.5;
        double al = ((Number) a.get(0).get("alpha")).doubleValue(), be = ((Number) a.get(0).get("beta")).doubleValue();
        return al / (al + be);
    }

    /** a Knowledge Tree card's stored trust, or "" when there is no such card */
    public String cardTrust(String id) {
        if (id == null || id.isEmpty()) return "";
        List<Map<String, Object>> r = db.rows("SELECT trust FROM doc WHERE id=? AND kind='card'", id);
        return r.isEmpty() || r.get(0).get("trust") == null ? "" : String.valueOf(r.get(0).get("trust"));
    }

    /** the cards whose id starts with prefix (a station's own family of cards, e.g. build-8083-), newest first */
    public List<Map<String, Object>> cards(String prefix) {
        if (prefix == null || !ID.matcher(prefix + "aa").matches()) throw new IllegalArgumentException("a card family is named by its id's start");
        return db.rows("SELECT id, title, body, trust, hits, at FROM doc WHERE kind='card' AND substr(id, 1, ?)=? ORDER BY at DESC", (long) prefix.length(), prefix);
    }

    /* ---------------------------------------------------------------- the mirror's rows */

    /** the Mind's hot knowledge for the mirror (section cards): cards, skills and context, strongest evidence and most used first */
    public List<Map<String, Object>> mirrorCards(int maxRows) {
        StringBuilder rank = new StringBuilder("CASE trust");
        for (Trust t : Trust.values()) rank.append(" WHEN '").append(t.name()).append("' THEN ").append(t.ordinal());
        rank.append(" ELSE 0 END");
        return db.rows("SELECT id, kind, title, body, trust, app, hits FROM doc WHERE kind IN ('card','skill','ctx') ORDER BY " + rank + " DESC, hits DESC, at DESC LIMIT ?", (long) maxRows);
    }
    /** the newest sources (section docs): title and url, the text one query away */
    public List<Map<String, Object>> mirrorDocs(int maxRows) {
        return db.rows("SELECT id, title, url, trust, app FROM doc WHERE kind='doc' ORDER BY at DESC LIMIT ?", (long) maxRows);
    }
    /** the learners' arms (section arms), most tried first: key, mean, n */
    public List<Map<String, Object>> mirrorArms(int maxRows) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> a : db.rows("SELECT key, alpha, beta, n FROM arm ORDER BY n DESC LIMIT ?", (long) maxRows)) {
            double al = ((Number) a.get("alpha")).doubleValue(), be = ((Number) a.get("beta")).doubleValue();
            Map<String, Object> o = new LinkedHashMap<>(); o.put("key", a.get("key")); o.put("mean", round(al / (al + be))); o.put("n", a.get("n"));
            out.add(o);
        }
        return out;
    }

    /* ---------------------------------------------------------------- stats */

    public Map<String, Object> stats() {
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true);
        for (Map<String, Object> r : db.rows("SELECT kind, COUNT(*) AS n FROM doc GROUP BY kind ORDER BY kind")) res.put((String) r.get("kind"), r.get("n"));
        res.put("outcomes", db.rows("SELECT COUNT(*) AS n FROM outcome").get(0).get("n"));
        res.put("retired", db.rows("SELECT COUNT(*) AS n FROM retired").get(0).get("n"));
        return res;
    }

    /* ---------------------------------------------------------------- helpers */

    /** an FTS5 MATCH of the words (each quoted, OR), at most max: the one way every store in the Mind database asks its index */
    public static String ftsQuery(List<String> toks, int max) {
        Set<String> used = new LinkedHashSet<>();
        for (String t : toks) if (t.length() > 1 && used.size() < max) used.add(t);
        StringBuilder b = new StringBuilder();
        for (String t : used) { if (b.length() > 0) b.append(" OR "); b.append('"').append(t.replace("\"", "")).append('"'); }
        return b.toString();
    }
    static List<String> split(String s, int size) {
        List<String> out = new ArrayList<>(); int i = 0;
        while (i < s.length()) {
            int end = Math.min(s.length(), i + size);
            if (end < s.length()) { int dot = s.lastIndexOf(". ", end); if (dot > i + size / 2) end = dot + 1; }
            String p = s.substring(i, end).trim(); if (!p.isEmpty()) out.add(p); i = end;
        }
        return out;
    }
    static Trust max(Trust a, Trust b) { return a.ordinal() >= b.ordinal() ? a : b; }
    static String str(Map<String, Object> in, String k, String d) { Object v = in.get(k); return v == null ? d : String.valueOf(v); }
    static double num(Map<String, Object> in, String k, double d) { Object v = in.get(k); return v instanceof Number ? ((Number) v).doubleValue() : d; }
    public static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }
    public static double round(double v) { return Math.round(v * 1000) / 1000.0; }
    static String sha256(String s) {
        try { StringBuilder b = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))) b.append(String.format("%02x", x)); return b.toString(); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
}
