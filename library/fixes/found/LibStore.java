// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/LibStore.java, whole file (lines 1-251)
package com.meridian.core.data;

import android.content.Context;
import android.os.Bundle;

import com.meridian.core.mind.Mind;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The family's fix library, kept by Core (generator plan). FamilyDataProvider hands it every method that starts with "lib.":
 *   lib.put    {v: card JSON}                 -> {v: {ok, id, merged, retired?}}  chat, parallel, nullcloud only
 *   lib.search {v: {q, lang, limit, kind}}    -> {v: {ok, cards: [...]}}    any family app; kind "fix" (default) or "lesson"
 *   lib.get    {v: {id}} (or {k: id})         -> {v: {ok, card}}            any family app
 *   lib.stats  -                              -> {v: {ok, total, byLang, bySource, byKind, byOutcome}}  (total, byLang, bySource: fixes)
 * A refusal is {v: {ok: false, why}}. The rules (what a card is, which cards are the same, how they merge, how hits rank) are in
 * LibCards; this class only stores and finds, and keeps proven fixes and lessons from contradicting each other (2.6.31):
 * a lesson whose tried text is a stored fix's fixed text for the same error is refused, and a fix retires such lessons.
 * Older apps never see a lesson: search without kind returns fixes only.
 * 3.0.00 one library: the cards live in Core's Mind (meridian-mind.db, tables lib_cards and lib_fts, FTS5 on the SQLite
 * compiled into Core), next to everything else the suite knows, and the mirror shows them to every app. The rules did not
 * move: LibCards still decides what a card is, which cards are the same, how they merge and how hits rank. The old
 * family-library.db is read once (Library.migrate) and kept as a backup.
 */
public final class LibStore {
    private LibStore() { }

    /* MAX_CARDS and MAX_LESSONS apply only in Survival Mode STORAGE_CRITICAL; MAX_LIMIT is one answer's page */
    static final int MAX_CARDS = 20000, MAX_LESSONS = 5000, MAX_LIMIT = 50, DEFAULT_LIMIT = 10, CANDIDATES = 500;
    /* one answer stays well under Android's Binder limit (about 1 MB a call, shared by everything in flight) */
    static final int ANSWER_BUDGET = 400000;

    public static Bundle handle(Context ctx, String method, Bundle x, String app) {
        Bundle out = new Bundle();
        String v = x == null ? null : x.getString("v"), k = x == null ? null : x.getString("k");
        Map<String, Object> ans;
        try {
            if (app == null) ans = no("not a family app");
            else if ("lib.put".equals(method) && !com.meridian.core.mind.Kernel.Health.writeAllowed(com.meridian.core.mind.Health.current(), v == null ? 0 : v.length()))
                ans = no("Survival Mode " + com.meridian.core.mind.Health.current().name() + ": Core is not taking new cards now; keep it and send it again");
            else if ("lib.put".equals(method)) ans = LibCards.mayWrite(app) ? put(ctx, v, app) : no(app + " does not add cards to the library");
            else if ("lib.search".equals(method)) ans = search(ctx, args(v));
            else if ("lib.get".equals(method)) { Map<String, Object> a = args(v); Object id = a.get("id"); ans = get(ctx, id instanceof String ? (String) id : k); }
            else if ("lib.stats".equals(method)) ans = stats(ctx);
            else ans = no("unknown method " + method);
        } catch (IllegalArgumentException e) { ans = no(e.getMessage()); }
        catch (Exception e) { ans = no("the library could not be read: " + e.getMessage()); }
        out.putString("v", LibCards.json(ans));
        if ("lib.put".equals(method)) Mind.changed();
        return out;
    }

    /* ---------- the four methods ---------- */

    static Map<String, Object> put(Context ctx, String json, String app) throws Exception {
        final LibCards.Card c = LibCards.check(json, app, System.currentTimeMillis());
        Map<String, Object> ans = Mind.tx(ctx, () -> {
            boolean merged = false, lesson = "lesson".equals(c.kind); String id = c.id; int retired = 0;
            if (lesson) {   /* proven wins: a fix of this error that is exactly this change */
                List<JSONObject> f = Mind.q("SELECT id FROM lib_cards WHERE kind='fix' AND dkey=?", new Object[] { c.ckey }, "id");
                if (!f.isEmpty()) return no("a proven fix (" + f.get(0).getString("id") + ") is exactly this change; the lesson is refused");
            } else retired = retire(c.ckey);
            List<JSONObject> q = Mind.q("SELECT n, json FROM lib_cards WHERE dkey=?", new Object[] { c.key }, "%n", "json");
            long n = q.isEmpty() ? -1 : q.get(0).getLong("n");
            Map<String, Object> m = c.m;
            if (n >= 0) { m = LibCards.merge(asMap(q.get(0).getString("json")), c.m); merged = true; id = String.valueOf(m.get("id")); }
            Object[] row = { id, c.key, c.lang, c.source, c.kind, c.ckey, LibCards.json(m), (long) LibCards.num(m.get("count"), 1), (long) LibCards.num(m.get("at"), 0) };
            if (n >= 0) {
                Mind.q("UPDATE lib_cards SET id=?, dkey=?, lang=?, source=?, kind=?, ckey=?, json=?, count=?, at=? WHERE n=?", concat(row, n));
                Mind.q("DELETE FROM lib_fts WHERE rowid=?", new Object[] { n });
            } else {
                Mind.q("INSERT INTO lib_cards (id, dkey, lang, source, kind, ckey, json, count, at) VALUES (?,?,?,?,?,?,?,?,?)", row);
                n = Mind.q("SELECT n FROM lib_cards WHERE dkey=?", new Object[] { c.key }, "%n").get(0).getLong("n");
            }
            /* Model-free retrieval also indexes Core-authored ICM. This lets a query find a proven fix by its intent,
               environment or method even when the exact error wording differs. Keep the original card JSON untouched. */
            Object io = m.get("icm");
            String icmText = "";
            if (io instanceof Map) {
                Map<?, ?> im = (Map<?, ?>) io;
                icmText = " " + String.valueOf(im.get("intent") == null ? "" : im.get("intent"))
                    + " " + String.valueOf(im.get("context") == null ? "" : im.get("context"))
                    + " " + String.valueOf(im.get("method") == null ? "" : im.get("method"));
            }
            Mind.q("INSERT INTO lib_fts (rowid, sig, etext, file, code) VALUES (?,?,?,?,?)", new Object[] { n, c.sig, c.etext + icmText, c.file, c.code });
            /* Constitution C7: no count cap while there is room. Only when storage is critical do the cards seen least and longest
               ago make room (a flood from one loop must not fill the phone). */
            if (!merged && com.meridian.core.mind.Health.current() == com.meridian.core.mind.Kernel.State.STORAGE_CRITICAL) trim(c.kind, lesson ? MAX_LESSONS : MAX_CARDS);
            Map<String, Object> a = yes(); a.put("id", id); a.put("merged", merged); if (retired > 0) a.put("retired", (double) retired);
            return a;
        });
        /* The library row is not the Knowledge Tree card. Core writes that itself, after the row is committed,
           through Mind.put. A failure here does not undo the library row and is not reported as a card. */
        if (Boolean.TRUE.equals(ans.get("ok"))) {
            try { ans.put("knowledge", knowledge(ctx, String.valueOf(ans.get("id")))); }
            catch (Throwable e) {
                Map<String, Object> k = new LinkedHashMap<String, Object>();
                k.put("created", false); k.put("merged", false);
                k.put("why", e.getMessage() == null ? "knowledge write failed" : e.getMessage());
                ans.put("knowledge", k);
            }
        }
        return ans;
    }

    /**
     * After a library row is committed, Core writes the Knowledge Tree card through Mind.put (the existing writer).
     * The library id is not that card. created is true only when Mind inserted one; merged is true when Mind kept
     * an existing card. A lesson, or anything that is not a proven or verified fix, creates nothing.
     */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> knowledge(Context ctx, String id) throws Exception {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("created", false);
        out.put("merged", false);
        Map<String, Object> got = get(ctx, id);
        if (!Boolean.TRUE.equals(got.get("ok"))) { out.put("why", got.get("why")); return out; }
        Map<String, Object> stored = (Map<String, Object>) got.get("card");
        Map<String, Object> claim = LibCards.knowledge(stored);
        if (claim == null) return out;
        String libId = String.valueOf(claim.get("id"));
        Object link = stored.get("knowledgeId");
        String kid = link instanceof String && !((String) link).isEmpty() ? (String) link : libId;
        JSONObject in = new JSONObject();
        in.put("kind", "card");
        in.put("id", kid);
        in.put("url", claim.get("url"));
        in.put("title", claim.get("title"));
        in.put("body", claim.get("body"));
        in.put("trust", claim.get("trust"));
        JSONObject w = Mind.coreCall(ctx, "mind.put", in);
        boolean wrote = w.optBoolean("ok") && !w.optString("id", "").isEmpty();
        boolean merged = wrote && (w.optBoolean("merged") || w.has("dup"));
        out = LibCards.knowledgeResult(wrote, merged, w.optString("id", ""), w.optString("trust", String.valueOf(claim.get("trust"))), w.optString("why", ""));
        if (!wrote) return out;
        String wid = LibCards.keepLink(true, kid, w.optString("id", ""));
        if (wid != null && !wid.equals(stored.get("knowledgeId"))) {
            stored.put("knowledgeId", wid);
            Mind.sql(ctx, "UPDATE lib_cards SET json=? WHERE id=?", new Object[] { LibCards.json(stored), libId });
        }
        return out;
    }

    private static Object[] concat(Object[] a, Object b) { Object[] o = java.util.Arrays.copyOf(a, a.length + 1); o[a.length] = b; return o; }

    /* the lessons a proven fix contradicts: the change they say failed is the change that fixed the same error */
    private static int retire(String ckey) throws Exception {
        List<JSONObject> gone = Mind.q("SELECT n FROM lib_cards WHERE kind='lesson' AND ckey=?", new Object[] { ckey }, "%n");
        for (JSONObject g : gone) Mind.q("DELETE FROM lib_fts WHERE rowid=?", new Object[] { g.getLong("n") });
        Mind.q("DELETE FROM lib_cards WHERE kind='lesson' AND ckey=?", new Object[] { ckey });
        return gone.size();
    }

    /* past its kind's limit the cards seen least and longest ago go first, so a flood from one loop cannot grow the file for
       ever, and failures never push proven fixes out */
    private static void trim(String kind, int max) throws Exception {
        long total = Mind.q("SELECT COUNT(*) FROM lib_cards WHERE kind=?", new Object[] { kind }, "%c").get(0).getLong("c");
        if (total <= max) return;
        String k = "lesson".equals(kind) ? "lesson" : "fix";
        String drop = "SELECT n FROM lib_cards WHERE kind='" + k + "' ORDER BY count ASC, at ASC LIMIT " + (total - max);
        Mind.q("DELETE FROM lib_fts WHERE rowid IN (" + drop + ")", null);
        Mind.q("DELETE FROM lib_cards WHERE n IN (" + drop + ")", null);
    }

    static Map<String, Object> search(Context ctx, Map<String, Object> a) throws Exception {
        Object qo = a.get("q"), lo = a.get("lang"), lim = a.get("limit"), ko = a.get("kind");
        String lang = lo instanceof String ? ((String) lo).toLowerCase(java.util.Locale.ROOT) : "";
        String kind = ko == null ? "fix" : String.valueOf(ko);
        if (!LibCards.in(LibCards.KINDS, kind)) throw new IllegalArgumentException("kind must be fix or lesson");
        int limit = lim instanceof Number ? Math.max(1, Math.min(MAX_LIMIT, ((Number) lim).intValue())) : DEFAULT_LIMIT;
        final List<String> terms = LibCards.terms(qo instanceof String ? (String) qo : "");
        List<JSONObject> rows;
        if (terms.isEmpty()) {   /* no words: the newest cards (a list view) */
            rows = Mind.sql(ctx, "SELECT json, count, '' AS sig, '' AS etext, '' AS file, '' AS code FROM lib_cards WHERE kind=?" + (lang.isEmpty() ? "" : " AND lang=?")
                + " ORDER BY at DESC LIMIT " + limit, lang.isEmpty() ? new Object[] { kind } : new Object[] { kind, lang }, "json", "%count", "sig", "etext", "file", "code");
        } else {
            rows = Mind.sql(ctx, "SELECT c.json, c.count, f.sig, f.etext, f.file, f.code FROM lib_fts f JOIN lib_cards c ON c.n = f.rowid WHERE lib_fts MATCH ? AND c.kind=?"
                + (lang.isEmpty() ? "" : " AND c.lang=?") + " ORDER BY bm25(lib_fts, 3.0, 2.0, 1.5, 1.0) LIMIT " + CANDIDATES,   /* the best FTS matches, then LibCards ranks them */
                lang.isEmpty() ? new Object[] { LibCards.match(terms), kind } : new Object[] { LibCards.match(terms), kind, lang }, "json", "%count", "sig", "etext", "file", "code");
        }
        final List<Object[]> hits = new ArrayList<Object[]>();   /* {score, count, at, json} */
        for (JSONObject r : rows) {
            double sc = LibCards.score(terms, r.optString("sig", ""), r.optString("etext", ""), r.optString("file", ""), r.optString("code", ""), r.getLong("count"));
            Map<String, Object> card = asMap(r.getString("json"));
            hits.add(new Object[] { sc, r.getLong("count"), LibCards.num(card.get("at"), 0), r.getString("json") });
        }
        if (!terms.isEmpty()) Collections.sort(hits, new Comparator<Object[]>() {
            @Override public int compare(Object[] x, Object[] y) {
                int relevance = Double.compare((Double) y[0], (Double) x[0]);
                if (relevance != 0) return relevance;
                int confirmations = Long.compare((Long) y[1], (Long) x[1]);
                return confirmations != 0 ? confirmations : Double.compare((Double) y[2], (Double) x[2]);
            }
        });
        List<Object> cards = new ArrayList<Object>(); int size = 0; boolean more = false;
        for (Object[] h : hits) {
            if (cards.size() >= limit) break;
            String js = (String) h[3];
            if (!cards.isEmpty() && size + js.length() > ANSWER_BUDGET) { more = true; break; }
            cards.add(asMap(js)); size += js.length();
        }
        Map<String, Object> out = yes(); out.put("cards", cards); if (more) out.put("more", true);
        return out;
    }

    static Map<String, Object> get(Context ctx, String id) throws Exception {
        if (id == null || id.isEmpty() || id.length() > 64) return no("id is missing");
        List<JSONObject> r = Mind.sql(ctx, "SELECT json FROM lib_cards WHERE id=?", new Object[] { id }, "json");
        if (r.isEmpty()) return no("no card " + id);
        Map<String, Object> out = yes(); out.put("card", asMap(r.get(0).getString("json"))); return out;
    }

    static Map<String, Object> stats(Context ctx) throws Exception {
        Map<String, Object> out = yes(), byLang = new LinkedHashMap<String, Object>(), bySource = new LinkedHashMap<String, Object>();
        Map<String, Object> byKind = new LinkedHashMap<String, Object>(), byOutcome = new LinkedHashMap<String, Object>();
        long total = 0;
        for (JSONObject r : Mind.sql(ctx, "SELECT lang, COUNT(*) FROM lib_cards WHERE kind='fix' GROUP BY lang ORDER BY lang", null, "k", "%n")) { byLang.put(r.getString("k"), (double) r.getLong("n")); total += r.getLong("n"); }
        for (JSONObject r : Mind.sql(ctx, "SELECT source, COUNT(*) FROM lib_cards WHERE kind='fix' GROUP BY source ORDER BY source", null, "k", "%n")) bySource.put(r.getString("k"), (double) r.getLong("n"));
        for (JSONObject r : Mind.sql(ctx, "SELECT kind, COUNT(*) FROM lib_cards GROUP BY kind ORDER BY kind", null, "k", "%n")) byKind.put(r.getString("k"), (double) r.getLong("n"));
        for (JSONObject r : Mind.sql(ctx, "SELECT json FROM lib_cards WHERE kind='lesson'", null, "json")) { Object o = asMap(r.getString("json")).get("outcome"); String k = o == null ? "?" : String.valueOf(o); byOutcome.put(k, LibCards.num(byOutcome.get(k), 0) + 1); }
        out.put("total", (double) total); out.put("byLang", byLang); out.put("bySource", bySource); out.put("byKind", byKind); out.put("byOutcome", byOutcome);
        return out;
    }

    /* ---------- small helpers ---------- */

    @SuppressWarnings("unchecked")
    private static Map<String, Object> args(String v) {
        if (v == null || v.isEmpty()) return new LinkedHashMap<String, Object>();
        Object o;
        try { o = PortRules.parse(v); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("not JSON: " + e.getMessage()); }
        if (!(o instanceof Map)) throw new IllegalArgumentException("arguments are a JSON object");
        return (Map<String, Object>) o;
    }
    /* a stored card is Core's own JSON: it always parses; an empty map only if the file was damaged */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(String js) {
        try { Object o = PortRules.parse(js); return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<String, Object>(); }
        catch (IllegalArgumentException e) { return new LinkedHashMap<String, Object>(); }
    }
    private static Map<String, Object> yes() { Map<String, Object> m = new LinkedHashMap<String, Object>(); m.put("ok", true); return m; }
    private static Map<String, Object> no(String why) { Map<String, Object> m = yes(); m.put("ok", false); m.put("why", why); return m; }
}
