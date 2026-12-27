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
import java.util.Random;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import meridian.kernel.bandit.Arm;
import meridian.kernel.json.Json;
import meridian.kernel.rust.RustCore;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Env;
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
    /** java.util.Random uses 48 bits of its seed; those are what mind.rank passes on (a whole JSON number, exact) */
    static final long SEED_BITS = (1L << 48) - 1;
    static final Pattern ID = Pattern.compile("[a-z][a-z0-9-]{2,63}");
    /** a record id an app may give (lower case, digits and dashes, 3..64) */
    public static boolean validId(String id) { return id != null && ID.matcher(id).matches(); }
    static final Set<String> KINDS = Set.of("doc", "card", "skill", "ctx");

    private final Db db; private final LongSupplier now; private final Supplier<String> ids;

    public Mind(Db db, LongSupplier now, Supplier<String> ids) { this.db = db; this.now = now; this.ids = ids; schema(); }

    /** where trust is earned and read (Constitution C8): this phone, this Android, this Core (kernel/trust Env.of); "" unknown */
    private volatile Supplier<String> here = () -> "";
    public Mind here(Supplier<String> env) { here = env; return this; }

    /** the Trust Ledger, for the Mind's own decisions (immune, retire); none until Core sets it */
    public interface Recorder { void record(String event, String actor, String subject, String decision, String reason); }
    private volatile Recorder ledger = (e, a, s, d, r) -> { };
    public Mind ledger(Recorder r) { ledger = r; return this; }

    void schema() {
        db.exec("CREATE TABLE IF NOT EXISTS doc (id TEXT PRIMARY KEY, kind TEXT NOT NULL, url TEXT, title TEXT, body TEXT, trust TEXT NOT NULL,"
            + " app TEXT NOT NULL, hash TEXT NOT NULL, sim INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,"
            + " env TEXT NOT NULL DEFAULT '', quarantine TEXT NOT NULL DEFAULT '')");
        db.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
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
        /* the Retrieval Engine (kernel/rust) plans the words and ranks the rows; SQLite finds them (FTS5 bm25, title 3x) */
        Map<?, ?> plan = (Map<?, ?>) Json.parse(RustCore.call("queryPlan", Json.json(in)));
        String q = (String) plan.get("match");
        if (q.isEmpty()) { Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true); res.put("hits", new ArrayList<>()); return res; }
        List<Map<String, Object>> rows = db.rows("SELECT d.id AS id, d.kind AS kind, d.title AS title, f.text AS text, d.trust AS trust, d.url AS url, d.env AS env, d.quarantine AS quarantine,"
            + " -bm25(text_fts, 3.0, 1.0) AS s FROM text_fts f JOIN doc d ON d.id=f.doc WHERE text_fts MATCH ? ORDER BY bm25(text_fts, 3.0, 1.0) LIMIT ? OFFSET ?",
            q, ((Number) plan.get("rows")).longValue(), ((Number) plan.get("offset")).longValue());
        /* how useful each record proved (its use:<id> arm), read once per record */
        Map<String, Object> use = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) { String id = String.valueOf(r.get("id")); if (!use.containsKey(id)) use.put(id, armMean("use:" + id)); }
        Map<String, Object> args = new LinkedHashMap<>();
        args.put("query", in); args.put("rows", rows); args.put("here", here.get()); args.put("use", use);
        @SuppressWarnings("unchecked") Map<String, Object> res = (Map<String, Object>) Json.parse(RustCore.call("rankHits", Json.json(args)));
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
                if (after != was) {
                    db.exec("UPDATE doc SET trust=? WHERE id=?", after.name(), card); res.put("was", was.name());
                    /* the trust was earned here: on this phone, this Android (Constitution C8) */
                    if (after.ordinal() >= Trust.OBSERVED.ordinal()) db.exec("UPDATE doc SET env=? WHERE id=?", here.get(), card);
                }
                db.exec("UPDATE doc SET hits=hits+1 WHERE id=?", card);
                res.put("trust", after.name());
            }
        }
        return res;
    }

    /**
     * What one outcome does to a record's trust (the old CardRules.afterOutcome). scope "sandbox" (Parallel's Sandbox) or
     * "measured" (one bench on the phone): a success with evidence makes it OBSERVED at most, never VERIFIED; VERIFIED
     * comes from a success in real use. Another app that says it went well, without saying what showed it, is no more than
     * an opinion (a model may have formed it): it never lifts a record to what was seen on the phone.
     */
    public static Trust afterOutcome(Trust was, double reward, boolean evidence, String scope, boolean otherApp) {
        if (evidence && reward >= 0.999) return "sandbox".equals(scope) || "measured".equals(scope) ? was.after("measured") : was.after("verify-pass");
        if (evidence && reward <= 0.001) return was.after("verify-fail");
        if (reward >= 0.5 && otherApp) return evidence || was == Trust.UNVERIFIED ? was.after("confirm") : was;
        return was;
    }

    /** a learner's Beta belief after one reward (forgets at LAMBDA); its mean */
    public double updateArm(String key, double reward) {
        List<Map<String, Object>> a = db.rows("SELECT alpha, beta, n FROM arm WHERE key=?", key);
        Map<String, Object> args = new LinkedHashMap<>(); args.put("reward", reward);
        if (!a.isEmpty()) args.put("arm", a.get(0));
        Map<?, ?> s = (Map<?, ?>) Json.parse(RustCore.call("armUpdate", Json.json(args)));
        db.exec("INSERT OR REPLACE INTO arm (key, alpha, beta, n, at) VALUES (?,?,?,?,?)", key, s.get("alpha"), s.get("beta"), ((Number) s.get("n")).longValue(), now.getAsLong());
        return ((Number) s.get("mean")).doubleValue();
    }
    /**
     * The one Thompson sampling of the system (route mind.rank; kernel/bandit Arm): {learner?, actions: [...] (at most 32),
     * ctx?, prior?: [alpha, beta]} -> {ok, ranked: [{action, p, mean, n}]}, the highest sample first. Each action is the
     * arm learner:action|ctx that mind.outcome teaches; one with no outcome yet samples from the prior (Beta(1,1) unless
     * given). The pages keep no arms and sample nothing themselves (DUPLICATES.md, kernel primitives).
     */
    public Map<String, Object> rank(Map<String, Object> in, String caller, Random rnd) {
        /* the stored arms of the asked actions (keys as mind.outcome writes them); the sampling and the checks are the Learning Kernel's */
        String learner = str(in, "learner", caller), c = clip(str(in, "ctx", ""), 64);
        Map<String, Object> arms = new LinkedHashMap<>();
        Object av = in.get("actions");
        if (av instanceof List && ((List<?>) av).size() <= 32) for (Object o : (List<?>) av) {
            String key = learner + ":" + clip(String.valueOf(o), 120) + "|" + c;
            List<Map<String, Object>> a = arms.containsKey(key) ? List.of() : db.rows("SELECT alpha, beta, n FROM arm WHERE key=?", key);
            if (!a.isEmpty()) arms.put(key, a.get(0));
        }
        Map<String, Object> args = new LinkedHashMap<>(in);
        args.put("caller", caller); args.put("arms", arms); args.put("seed", rnd.nextLong() & SEED_BITS);
        @SuppressWarnings("unchecked") Map<String, Object> res = (Map<String, Object>) Json.parse(RustCore.call("mindRank", Json.json(args)));
        for (Object o : (List<?>) res.get("ranked")) { @SuppressWarnings("unchecked") Map<String, Object> r = (Map<String, Object>) o; r.put("n", ((Number) r.get("n")).longValue()); }
        return res;
    }

    /** a model's old results weigh half after this many days without a new one: settings, adapters and the app change under
     *  it. Forgetting also what is not being used is what lets a model that lost its place be tried again (discounted Thompson
     *  sampling, arXiv 2305.10718; ParetoBandit's staleness, arXiv 2604.00136); LAMBDA alone forgets only when a result
     *  comes in. The 60 days are chosen, not measured. */
    public static final double MODEL_HALF_DAYS = 60;
    static final String[] APPS = { "core", "chat", "gaming", "parallel", "nullcloud" };

    /**
     * How every model did at one kind of job, from the outcomes "model:KIND" with the model's name as ctx, all apps together:
     * key(name) -> {results, sample, mean, jobs, passed}. results: how many still count; sample: one Thompson draw (the
     * kernel's mindRank, as rank() uses it); jobs and passed: the judged jobs of the last 30 days, without Model Lab's own
     * test sets (evidence "Model Lab"). At most the 32 newest models. Empty when nothing was ever judged.
     */
    public Map<String, Map<String, Object>> models(String kind, java.util.function.UnaryOperator<String> key, Random rnd) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String app : APPS) { String k = app + ":model:" + kind; rows.addAll(db.rows("SELECT key, alpha, beta, n, at FROM arm WHERE key >= ? AND key < ?", k + "|", k + "}")); }
        rows.sort((a, b) -> Long.compare(((Number) b.get("at")).longValue(), ((Number) a.get("at")).longValue()));
        Map<String, double[]> sum = new LinkedHashMap<>();   /* alpha, beta (from Beta(1,1)), results */
        for (Map<String, Object> r : rows) {
            String full = (String) r.get("key"), m = key.apply(full.substring(full.indexOf('|') + 1));
            if (m.isEmpty() || (!sum.containsKey(m) && sum.size() >= 32)) continue;
            double n = ((Number) r.get("n")).doubleValue(), prior = Math.pow(LAMBDA, n);   /* what is left of Beta(1,1) in the arm */
            long days = Math.max(0, now.getAsLong() - ((Number) r.get("at")).longValue()) / DAY;   /* whole days: today's results count whole */
            double w = Math.pow(0.5, days / MODEL_HALF_DAYS);
            double[] s = sum.computeIfAbsent(m, x -> new double[] { 1, 1, 0 });
            s[0] += w * Math.max(0, ((Number) r.get("alpha")).doubleValue() - prior); s[1] += w * Math.max(0, ((Number) r.get("beta")).doubleValue() - prior); s[2] += w * n;
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (sum.isEmpty()) return out;
        Map<String, Object> arms = new LinkedHashMap<>();
        for (Map.Entry<String, double[]> e : sum.entrySet()) arms.put("core:" + e.getKey() + "|", Map.of("alpha", e.getValue()[0], "beta", e.getValue()[1], "n", 0));
        Map<String, Object> args = new LinkedHashMap<>();
        args.put("caller", "core"); args.put("actions", new ArrayList<>(sum.keySet())); args.put("arms", arms); args.put("seed", rnd.nextLong() & SEED_BITS);
        for (Object o : (List<?>) ((Map<?, ?>) Json.parse(RustCore.call("mindRank", Json.json(args)))).get("ranked")) {
            Map<?, ?> r = (Map<?, ?>) o; String m = (String) r.get("action"); Map<String, Object> x = new LinkedHashMap<>();
            x.put("results", sum.get(m)[2]); x.put("sample", r.get("p")); x.put("mean", r.get("mean")); x.put("jobs", 0L); x.put("passed", 0L); out.put(m, x);
        }
        for (Map<String, Object> r : db.rows("SELECT ctx, COUNT(*) AS jobs, SUM(reward >= 0.5) AS passed FROM outcome WHERE action=? AND evidence NOT LIKE 'Model Lab%' GROUP BY ctx", "model:" + kind)) {
            Map<String, Object> x = out.get(key.apply(String.valueOf(r.get("ctx")))); if (x == null) continue;
            x.put("jobs", (Long) x.get("jobs") + ((Number) r.get("jobs")).longValue()); x.put("passed", (Long) x.get("passed") + ((Number) r.get("passed")).longValue());
        }
        return out;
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
    public List<Map<String, Object>> cards(String prefix) { return docs("card", prefix); }

    /** the records of one kind whose id starts with prefix, newest first (Core's page reads the playbooks, kind skill, pb-) */
    public List<Map<String, Object>> docs(String kind, String prefix) {
        if (!KINDS.contains(kind)) throw new IllegalArgumentException("kind must be doc, card, skill or ctx");
        if (prefix == null || !ID.matcher(prefix + "aa").matches()) throw new IllegalArgumentException("a card family is named by its id's start");
        return db.rows("SELECT id, title, body, trust, hits, at FROM doc WHERE kind=? AND substr(id, 1, ?)=? ORDER BY at DESC", kind, (long) prefix.length(), prefix);
    }

    /**
     * What the Mind has learned, newest first, for Core's Knowledge page: {kind ("" = every kind), offset, limit (50; at most
     * 200)} -> {ok, total, rows: [{id, kind, title, trust, app, hits, at}]}. Quarantined records are listed too, marked.
     */
    public Map<String, Object> learned(String kind, long offset, long limit) {
        if (kind == null) kind = "";
        if (!kind.isEmpty() && !KINDS.contains(kind)) throw new IllegalArgumentException("kind must be doc, card, skill or ctx");
        long lim = Math.max(1, Math.min(200, limit <= 0 ? 50 : limit)), off = Math.max(0, offset);
        String where = kind.isEmpty() ? "" : " WHERE kind=?";
        Object[] k = kind.isEmpty() ? new Object[0] : new Object[] { kind };
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true);
        res.put("total", db.rows("SELECT COUNT(*) AS n FROM doc" + where, k).get(0).get("n"));
        Object[] a = kind.isEmpty() ? new Object[] { lim, off } : new Object[] { kind, lim, off };
        res.put("rows", db.rows("SELECT id, kind, title, trust, app, hits, at, quarantine FROM doc" + where + " ORDER BY at DESC, id LIMIT ? OFFSET ?", a));
        return res;
    }

    /** everything the Mind has learned as one readable Markdown file (the Knowledge page's Export): every record, newest
     *  first, with its kind, trust, the app that wrote it, the date, how often it was used, and its whole text */
    public String learnedMarkdown(String when) {
        StringBuilder b = new StringBuilder("# What Meridian has learned\n\nExported from Core's Mind on ").append(when).append(".\n\n");
        Map<String, Object> st = stats(); b.append("Records: ");
        for (String k : List.of("card", "skill", "ctx", "doc")) b.append(k).append(' ').append(st.getOrDefault(k, 0L)).append(", ");
        b.append("outcomes ").append(st.get("outcomes")).append(", retired ").append(st.get("retired")).append(".\n");
        for (Map<String, Object> r : db.rows("SELECT id, kind, title, body, trust, app, hits, at, quarantine FROM doc ORDER BY at DESC, id")) {
            String t = str(r, "title", ""); if (t.isEmpty()) t = str(r, "id", "");
            b.append("\n## ").append(t.replace('\n', ' ')).append("\n\n");
            b.append(str(r, "kind", "")).append(" · ").append(str(r, "trust", "")).append(" · from ").append(str(r, "app", ""))
                .append(" · ").append(java.time.Instant.ofEpochMilli(((Number) r.get("at")).longValue()).toString().substring(0, 10))
                .append(" · used ").append(r.get("hits")).append(" times · id ").append(str(r, "id", ""));
            if (!str(r, "quarantine", "").isEmpty()) b.append(" · held back: ").append(str(r, "quarantine", ""));
            b.append("\n\n").append(str(r, "body", "").trim()).append("\n");
        }
        return b.toString();
    }

    /** a card family for a page (route mind.cards): {prefix, limit (50; at most 200)} -> {ok, cards: [{id, title, body,
        trust, at}]}, newest first. Read only; the same family Proven and Tune read in Java (a page's Model Lab shows the
        build cards it and Core wrote, DUPLICATES.md C5). */
    public Map<String, Object> family(Map<String, Object> in) {
        int limit = (int) Math.max(1, Math.min(200, num(in, "limit", 50)));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : cards(str(in, "prefix", ""))) {
            if (out.size() >= limit) break;
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("id", r.get("id")); c.put("title", r.get("title")); c.put("body", r.get("body")); c.put("trust", r.get("trust")); c.put("at", r.get("at"));
            out.add(c);
        }
        Map<String, Object> res = new LinkedHashMap<>(); res.put("ok", true); res.put("cards", out);
        return res;
    }

    /* ---------------------------------------------------------------- the mirror's rows */

    /** the Mind's hot knowledge for the mirror (section cards): cards, skills and context, strongest evidence and most used first */
    public List<Map<String, Object>> mirrorCards(int maxRows) {
        StringBuilder rank = new StringBuilder("CASE trust");
        for (Trust t : Trust.values()) rank.append(" WHEN '").append(t.name()).append("' THEN ").append(t.ordinal());
        rank.append(" ELSE 0 END");
        String env = here.get();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : db.rows("SELECT id, kind, title, body, trust, app, hits, env FROM doc WHERE kind IN ('card','skill','ctx') AND quarantine=''"
                + " ORDER BY " + rank + " DESC, hits DESC, at DESC LIMIT ?", (long) maxRows)) {
            Trust stored = Trust.of(str(r, "trust", ""));
            r.put("trust", Env.scoped(stored, str(r, "env", ""), env).name()); r.put("scope", Env.scopeNote(stored, str(r, "env", ""), env)); r.remove("env");
            out.add(r);
        }
        return out;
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

    /* ---------------------------------------------------------------- upkeep (the Caretaker's tasks on the Mind) */

    public static final long DAY = 24L * 60 * 60 * 1000;

    private long count(String sql, Object... args) { List<Map<String, Object>> r = db.rows(sql, args); return r.isEmpty() || r.get(0).isEmpty() ? 0 : ((Number) r.get(0).values().iterator().next()).longValue(); }

    /** what upkeep would find right now, for the Caretaker's scores: oldOutcomes, freeShare, cards, failing, oldRetired */
    public Map<String, Object> look() {
        long t = now.getAsLong(), pages = count("PRAGMA page_count"), free = count("PRAGMA freelist_count");
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("oldOutcomes", count("SELECT COUNT(*) AS n FROM outcome WHERE at < ?", t - 30 * DAY));
        o.put("freeShare", pages == 0 ? 0.0 : (double) free / pages);
        o.put("cards", count("SELECT COUNT(*) AS n FROM doc WHERE kind<>'doc'"));
        o.put("failing", (long) failing().size());
        o.put("oldRetired", count("SELECT COUNT(*) AS n FROM retired WHERE at < ?", t - 90 * DAY));
        return o;
    }

    /** outcomes older than 30 days: their effect already lives in the arms, so the rows go */
    public int rollup() {
        long cut = now.getAsLong() - 30 * DAY;
        int n = (int) count("SELECT COUNT(*) AS n FROM outcome WHERE at < ?", cut);
        db.exec("DELETE FROM outcome WHERE at < ?", cut);
        return n;
    }

    /** FTS5 merges its index segments; SQLite looks again at how its tables are filled, so it goes on choosing the short way through them
     *  (https://sqlite.org/lang_analyze.html: PRAGMA optimize, with a limit on what it reads); the write-ahead log is folded back */
    public void optimize() { db.exec("INSERT INTO text_fts(text_fts) VALUES('optimize')"); db.rows("PRAGMA analysis_limit=400"); db.exec("PRAGMA optimize"); db.rows("PRAGMA wal_checkpoint(TRUNCATE)"); }

    /** the database gives back the pages it no longer uses */
    public void vacuum() { db.exec("VACUUM"); }

    /**
     * Near-duplicate cards (SimHash within 3 bits, same kind): the stronger one stays (higher trust, then more uses), takes the
     * other's use count, and the other is retired, not deleted: it stays in "retired" for 90 days and can be restored.
     */
    public int merge() {
        List<Map<String, Object>> rows = db.rows("SELECT id, kind, sim, trust, hits FROM doc WHERE kind<>'doc' ORDER BY at DESC LIMIT 3000");
        Set<String> gone = new HashSet<>();
        int merged = 0;
        for (int i = 0; i < rows.size(); i++) {
            Map<String, Object> a = rows.get(i);
            if (gone.contains(a.get("id"))) continue;
            for (int j = i + 1; j < rows.size(); j++) {
                Map<String, Object> b = rows.get(j);
                if (gone.contains(b.get("id")) || !a.get("kind").equals(b.get("kind"))) continue;
                if (Text.hamming(((Number) a.get("sim")).longValue(), ((Number) b.get("sim")).longValue()) > 3) continue;
                int ta = Trust.of(str(a, "trust", "")).ordinal(), tb = Trust.of(str(b, "trust", "")).ordinal();
                long ha = ((Number) a.get("hits")).longValue(), hb = ((Number) b.get("hits")).longValue();
                boolean keepA = ta > tb || (ta == tb && ha >= hb);
                Map<String, Object> keep = keepA ? a : b, drop = keepA ? b : a;
                db.exec("UPDATE doc SET hits = hits + ? WHERE id=?", keepA ? hb : ha, keep.get("id"));
                retire((String) drop.get("id"), "near duplicate of " + keep.get("id"));
                ledger.record("care.retire", "core", (String) drop.get("id"), "retired", "near duplicate of " + keep.get("id"));
                gone.add((String) drop.get("id")); merged++;
                if (drop == a) break;
            }
        }
        return merged;
    }

    /** cards whose use kept failing (5 or more uses, success under 20%): retired, restorable, with the reason */
    public int retireFailing() {
        int n = 0;
        for (String id : failing()) { retire(id, "kept failing when used"); ledger.record("care.retire", "core", id, "retired", "kept failing when used"); n++; }
        return n;
    }

    /** retired records older than 90 days leave for good */
    public int purgeRetired() {
        long cut = now.getAsLong() - 90 * DAY;
        int n = (int) count("SELECT COUNT(*) AS n FROM retired WHERE at < ?", cut);
        db.exec("DELETE FROM retired WHERE at < ?", cut);
        return n;
    }

    private List<String> failing() {
        List<String> out = new ArrayList<>();
        for (Map<String, Object> a : db.rows("SELECT key, alpha, beta FROM arm WHERE key LIKE 'use:%' AND n >= 5")) {
            double al = ((Number) a.get("alpha")).doubleValue(), be = ((Number) a.get("beta")).doubleValue();
            if (al / (al + be) < 0.2) { String id = str(a, "key", "").substring(4); if (!db.rows("SELECT id FROM doc WHERE id=?", id).isEmpty()) out.add(id); }
        }
        return out;
    }

    /**
     * The Knowledge Immune System: records whose use is going wrong (3 or more uses, success under 35%) leave advice,
     * quarantined with the reason and kept whole; one that recovers (success 60% or more) comes back by itself. When the
     * phone changed (an Android update, another phone), what was verified elsewhere counts as INFERRED here until re-tested
     * (Env.scoped), and a ledger record says how many. Returns how many records changed.
     */
    public int immune() {
        int n = 0;
        for (Map<String, Object> a : db.rows("SELECT key, alpha, beta, n FROM arm WHERE key LIKE 'use:%' AND n >= 3")) {
            String id = str(a, "key", "").substring(4);
            double al = ((Number) a.get("alpha")).doubleValue(), be = ((Number) a.get("beta")).doubleValue(), mean = al / (al + be);
            List<Map<String, Object>> d = db.rows("SELECT quarantine FROM doc WHERE id=?", id);
            if (d.isEmpty()) continue;
            boolean q = !str(d.get(0), "quarantine", "").isEmpty();
            if (mean < 0.35 && !q) {
                String why = "success " + Math.round(mean * 100) + "% over " + ((Number) a.get("n")).longValue() + " uses";
                db.exec("UPDATE doc SET quarantine=? WHERE id=?", why, id);
                ledger.record("immune.quarantine", "core", id, "quarantined", why); n++;
            } else if (mean >= 0.6 && q) {
                db.exec("UPDATE doc SET quarantine='' WHERE id=?", id);
                ledger.record("immune.release", "core", id, "released", "success back to " + Math.round(mean * 100) + "%"); n++;
            }
        }
        String env = here.get();
        List<Map<String, Object>> w = db.rows("SELECT v FROM meta WHERE k='env'");
        String was = w.isEmpty() ? "" : str(w.get(0), "v", "");
        if (!env.isEmpty() && !env.equals(was)) {
            long scoped = count("SELECT COUNT(*) AS n FROM doc WHERE env<>'' AND env<>?", env);
            db.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('env', ?)", env);
            if (!was.isEmpty()) ledger.record("immune.environment", "core", "environment", was + " -> " + env, scoped + " records were verified in the old environment; they count as INFERRED here until re-tested");
        }
        return n;
    }

    /* ---------------------------------------------------------------- stats */

    /** how many cards and skills hold each trust label (Core's page, Knowledge tab) */
    public Map<String, Object> trusts() {
        Map<String, Object> res = new LinkedHashMap<>();
        for (Map<String, Object> r : db.rows("SELECT trust, COUNT(*) AS n FROM doc WHERE kind<>'doc' GROUP BY trust ORDER BY trust")) res.put(String.valueOf(r.get("trust")), r.get("n"));
        return res;
    }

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
