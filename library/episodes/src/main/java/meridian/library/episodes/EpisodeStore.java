package meridian.library.episodes;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

import meridian.kernel.json.Json;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Trust;
import meridian.kernel.db.Db;
import meridian.library.mind.Mind;

/**
 * Every app's work with its result and evidence, one store for examples and training, in Core's Mind database (tables
 * episode and episode_fts, as the old Core had them). The old Core Mind.episode and Mind.episodes, as plain Java over the
 * Mind's Db; what a settled result does elsewhere (the learner's arm, the ledger) is the caller's (Settled).
 *   episode {slot, prompt, reply, model?, teacher?, reward?, evidence?} -> {ok, id, trust}; the same task with the same
 *           answer is one episode; {id, reward, evidence} later gives the result of an app's own episode
 *   episodes {q, slot?, minTrust?, limit?} the most similar work (BM25 over the prompts, verified first), or without q
 *           {since?, slot?, minReward?, minTrust?, limit?} in the order stored, for the training export (next, more)
 */
public final class EpisodeStore {
    /** one answer must fit one Binder call (about 1 MB, a String is 2 bytes a character) */
    public static final int PAGE_CHARS = 300000;

    /** a result settled: the caller updates the learner's arm and, when VERIFIED, the ledger */
    public interface Settled { void settled(String id, String slot, String model, double reward, String evidence, Trust t, String caller); }

    private final Db db; private final LongSupplier now; private final Supplier<String> ids; private final Settled settled;

    public EpisodeStore(Db db, LongSupplier now, Supplier<String> ids, Settled settled) {
        this.db = db; this.now = now; this.ids = ids; this.settled = settled;
        db.exec("CREATE TABLE IF NOT EXISTS episode (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, app TEXT NOT NULL, slot TEXT NOT NULL, model TEXT NOT NULL,"
            + " teacher TEXT NOT NULL, prompt TEXT NOT NULL, reply TEXT NOT NULL, reward REAL NOT NULL, evidence TEXT NOT NULL, trust TEXT NOT NULL,"
            + " env TEXT NOT NULL DEFAULT '', hash TEXT NOT NULL UNIQUE, at INTEGER NOT NULL)");
        db.exec("CREATE INDEX IF NOT EXISTS episode_slot ON episode (slot, n)");
        /* its own retired records (2026-12-13: the episodes have their own database, library/mind Split), as the Mind's */
        db.exec("CREATE TABLE IF NOT EXISTS retired (id TEXT PRIMARY KEY, kind TEXT NOT NULL, row TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)");
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS episode_fts USING fts5(prompt, slot UNINDEXED, id UNINDEXED, tokenize='unicode61 remove_diacritics 2')");
    }

    static String str(Map<String, Object> m, String k) { Object v = m.get(k); return v instanceof String ? (String) v : ""; }
    static double num(Map<String, Object> m, String k, double d) { Object v = m.get(k); return v instanceof Number ? ((Number) v).doubleValue() : d; }

    public Map<String, Object> episode(Map<String, Object> in, String caller) {
        double reward = in.containsKey("reward") && in.get("reward") != null ? num(in, "reward", Double.NaN) : Episodes.UNKNOWN;
        String evidence = Episodes.clip(str(in, "evidence"), Episodes.EVIDENCE_MAX);
        String id = str(in, "id");
        Map<String, Object> res = new LinkedHashMap<>();
        if (!id.isEmpty() && !in.containsKey("prompt")) {
            List<Map<String, Object>> row = db.rows("SELECT app, slot, model FROM episode WHERE id=?", id);
            if (row.isEmpty()) throw new IllegalArgumentException("no episode " + id);
            if (!caller.equals(row.get(0).get("app")) && !"core".equals(caller)) throw new IllegalArgumentException("an app gives the result of its own episodes only");
            if (reward == Episodes.UNKNOWN || Double.isNaN(reward) || reward < 0 || reward > 1) throw new IllegalArgumentException("a result needs reward 0..1");
            Trust t = Episodes.trust(reward, evidence);
            db.exec("UPDATE episode SET reward=?, evidence=?, trust=? WHERE id=?", reward, evidence, t.name(), id);
            if (settled != null) settled.settled(id, (String) row.get(0).get("slot"), (String) row.get(0).get("model"), reward, evidence, t, caller);
            res.put("ok", true); res.put("id", id); res.put("trust", t.name());
            return res;
        }
        String slot = str(in, "slot"), prompt = str(in, "prompt"), reply = str(in, "reply");
        String why = Episodes.invalid(slot, prompt, reply, reward);
        if (why != null) throw new IllegalArgumentException(why);
        String model = Episodes.clip(str(in, "model"), Episodes.NAME_MAX), teacher = Episodes.clip(str(in, "teacher"), Episodes.NAME_MAX);
        String hash = Episodes.key(slot, prompt, reply);
        List<Map<String, Object>> same = db.rows("SELECT id, app, reward FROM episode WHERE hash=?", hash);
        if (!same.isEmpty()) {
            String sid = (String) same.get(0).get("id");
            /* sent again with its result by the app that stored it: the result is taken */
            if (reward != Episodes.UNKNOWN && caller.equals(same.get(0).get("app")) && ((Number) same.get(0).get("reward")).doubleValue() != reward) {
                Map<String, Object> u = new LinkedHashMap<>(); u.put("id", sid); u.put("reward", reward); u.put("evidence", evidence);
                Map<String, Object> r = episode(u, caller); r.put("dup", "exact"); return r;
            }
            res.put("ok", true); res.put("id", sid); res.put("dup", "exact");
            return res;
        }
        id = "e-" + ids.get().replace("-", "").substring(0, 13);
        Trust t = Episodes.trust(reward, evidence);
        db.exec("INSERT INTO episode (id, app, slot, model, teacher, prompt, reply, reward, evidence, trust, hash, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            id, caller, slot, model, teacher, prompt, reply, reward, evidence, t.name(), hash, now.getAsLong());
        db.exec("INSERT INTO episode_fts (prompt, slot, id) VALUES (?,?,?)", prompt, slot, id);
        if (settled != null) settled.settled(id, slot, model, reward, evidence, t, caller);
        res.put("ok", true); res.put("id", id); res.put("trust", t.name());
        return res;
    }

    public Map<String, Object> episodes(Map<String, Object> in) {
        int limit = (int) Math.max(1, Math.min(500, num(in, "limit", 100)));
        String slot = str(in, "slot"), q = str(in, "q");
        double minReward = num(in, "minReward", Episodes.UNKNOWN);
        Trust minTrust = Trust.of(in.get("minTrust") instanceof String ? (String) in.get("minTrust") : "UNVERIFIED");
        String cols = "e.n AS n, e.id AS id, e.app AS app, e.slot AS slot, e.model AS model, e.teacher AS teacher, e.prompt AS prompt, e.reply AS reply,"
            + " e.reward AS reward, e.evidence AS evidence, e.trust AS trust, e.at AS at";
        List<Map<String, Object>> rows;
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true);
        if (!q.isEmpty()) {
            String fq = Mind.ftsQuery(Text.tokens(q), 24);
            if (fq.isEmpty()) { res.put("rows", new ArrayList<>()); return res; }
            rows = slot.isEmpty()
                ? db.rows("SELECT " + cols + ", -bm25(episode_fts) AS bm25 FROM episode_fts f JOIN episode e ON e.id=f.id WHERE episode_fts MATCH ? ORDER BY bm25(episode_fts) LIMIT ?", fq, (long) limit * 4)
                : db.rows("SELECT " + cols + ", -bm25(episode_fts) AS bm25 FROM episode_fts f JOIN episode e ON e.id=f.id WHERE episode_fts MATCH ? AND e.slot=? ORDER BY bm25(episode_fts) LIMIT ?", fq, slot, (long) limit * 4);
            rows = new ArrayList<>(rows);
            for (Map<String, Object> r : rows) r.put("score", round(((Number) r.get("bm25")).doubleValue() * (1 + 0.15 * Trust.of((String) r.get("trust")).ordinal())));
            rows.sort((a, b) -> Double.compare(((Number) b.get("score")).doubleValue(), ((Number) a.get("score")).doubleValue()));
        } else {
            long since = (long) num(in, "since", 0);
            rows = slot.isEmpty()
                ? db.rows("SELECT " + cols + " FROM episode e WHERE e.n>? ORDER BY e.n LIMIT ?", since, (long) limit)
                : db.rows("SELECT " + cols + " FROM episode e WHERE e.n>? AND e.slot=? ORDER BY e.n LIMIT ?", since, slot, (long) limit);
        }
        List<Object> out = new ArrayList<>();
        long next = (long) num(in, "since", 0), bytes = 0;
        for (Map<String, Object> r : rows) {
            long n = ((Number) r.get("n")).longValue();
            if (q.isEmpty()) next = n;
            if (((Number) r.get("reward")).doubleValue() < minReward || Trust.of((String) r.get("trust")).ordinal() < minTrust.ordinal()) continue;
            r.remove("bm25");
            bytes += Json.json(r).length();
            if (bytes > PAGE_CHARS && !out.isEmpty()) { if (q.isEmpty()) next = n - 1; break; }
            out.add(r);
            if (out.size() >= limit) break;
        }
        res.put("rows", out);
        if (q.isEmpty()) { res.put("next", (double) next); res.put("more", rows.size() >= limit || bytes > PAGE_CHARS); }
        return res;
    }

    /** where a verified episode's trust was earned (Constitution C8) */
    public void env(String id, String env) { db.exec("UPDATE episode SET env=? WHERE id=?", env, id); }

    static double round(double v) { return Math.round(v * 1000) / 1000.0; }

    /* ---------------------------------------------------------------- upkeep (the Caretaker's task on episodes) */

    /** unresolved work old enough that the Caretaker should look at it (its score) */
    public long oldOpen() {
        List<Map<String, Object>> r = db.rows("SELECT COUNT(*) AS n FROM episode WHERE trust='UNVERIFIED' AND at < ?", now.getAsLong() - Episodes.OPEN_DAYS * Episodes.DAY);
        return ((Number) r.get(0).get("n")).longValue();
    }

    /**
     * Work that never got a result, and old failed work (Episodes.retireWhy), moves to the Mind's retired records (restorable
     * for 90 days, then gone); verified and judged work stays (Constitution C7). Returns how many moved; each is reported.
     */
    public int retireOld(Retired out) {
        long t = now.getAsLong();
        int n = 0;
        for (Map<String, Object> e : db.rows("SELECT * FROM episode WHERE trust='UNVERIFIED' AND at < ? ORDER BY n LIMIT 2000", t - Episodes.OPEN_DAYS * Episodes.DAY)) {
            String why = Episodes.retireWhy(((Number) e.get("reward")).doubleValue(), str(e, "trust"), t - ((Number) e.get("at")).longValue());
            if (why == null) continue;
            String id = str(e, "id");
            Map<String, Object> row = new java.util.LinkedHashMap<>(e); row.remove("n"); row.put("kind", "episode");
            String p = str(e, "prompt").replaceAll("\\s+", " ");
            row.put("title", str(e, "slot") + ": " + (p.length() > 80 ? p.substring(0, 80) : p));
            db.exec("INSERT OR REPLACE INTO retired (id, kind, row, reason, at) VALUES (?,?,?,?,?)", id, "episode", meridian.kernel.json.Json.json(row), why, t);
            db.exec("DELETE FROM episode_fts WHERE id=?", id);
            db.exec("DELETE FROM episode WHERE id=?", id);
            if (out != null) out.retired(id, why);
            n++;
        }
        return n;
    }
    /** retired episodes older than 90 days are gone for good (the Caretaker's purge, as the Mind's); how many */
    public int purgeRetired() {
        long cut = now.getAsLong() - 90L * 86_400_000L;
        List<Map<String, Object>> r = db.rows("SELECT COUNT(*) AS n FROM retired WHERE at < ?", cut);
        db.exec("DELETE FROM retired WHERE at < ?", cut);
        return r.isEmpty() ? 0 : ((Number) r.get(0).get("n")).intValue();
    }

    public interface Retired { void retired(String id, String why); }
}
