package meridian.library.fixes;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;

import meridian.kernel.json.Json;
import meridian.kernel.rust.RustCore;
import meridian.library.card.CardKnowledge;
import meridian.library.card.CardRules;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Trust;
import meridian.kernel.db.Db;
import meridian.library.mind.Mind;

/**
 * The family's fix library in Core's Mind database (tables lib_cards and lib_fts, as the old Core had them):
 *   put    a card (CardRules decides what one is); the same card merges; a proven fix retires the lessons it contradicts,
 *          and a lesson that is exactly a proven fix's change is refused
 *   search the best cards for some words (FTS5 candidates, the Retrieval Engine ranks: kernel/rust), or the newest without words
 *   get, stats
 * What a stored proven fix becomes in the Knowledge Tree (CardKnowledge) is written by the caller through the Mind, after
 * this row is committed (Knowledge). The old Core LibStore, as plain Java over the Mind's Db.
 */
public final class FixLibrary {
    /* the caps apply only while storage is critical (Survival Mode STORAGE_CRITICAL); MAX_LIMIT is one answer's page */
    public static final int MAX_CARDS = 20000, MAX_LESSONS = 5000, MAX_LIMIT = 50, DEFAULT_LIMIT = 10, CANDIDATES = 500;
    /** one answer stays well under Android's Binder limit (about 1 MB a call, shared by everything in flight) */
    public static final int ANSWER_BUDGET = 400000;

    /** writes the stored card into the Knowledge Tree (mind.put as Core): the Mind's answer {ok, id, trust?, dup?, why?} */
    public interface Knowledge { Map<String, Object> put(Map<String, Object> in); }

    private final Db db; private final LongSupplier now;

    public FixLibrary(Db db, LongSupplier now) {
        this.db = db; this.now = now;
        db.exec("CREATE TABLE IF NOT EXISTS lib_cards (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, dkey TEXT NOT NULL UNIQUE, lang TEXT NOT NULL,"
            + " source TEXT NOT NULL, json TEXT NOT NULL, count INTEGER NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'fix', ckey TEXT NOT NULL DEFAULT '')");
        db.exec("CREATE INDEX IF NOT EXISTS lib_cards_at ON lib_cards (at)");
        db.exec("CREATE INDEX IF NOT EXISTS lib_cards_ckey ON lib_cards (ckey)");
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS lib_fts USING fts5(sig, etext, file, code, tokenize='unicode61 remove_diacritics 2')");
    }

    static Map<String, Object> yes() { Map<String, Object> m = new LinkedHashMap<>(); m.put("ok", true); return m; }
    static Map<String, Object> no(String why) { Map<String, Object> m = yes(); m.put("ok", false); m.put("why", why); return m; }
    @SuppressWarnings("unchecked")
    static Map<String, Object> asMap(String js) {
        try { Object o = Json.parse(js); return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>(); } catch (IllegalArgumentException e) { return new LinkedHashMap<>(); }
    }
    static long whole(Object o) { return o instanceof Number ? ((Number) o).longValue() : 0; }

    /** storageCritical: Survival Mode STORAGE_CRITICAL, when the least seen cards make room */
    public Map<String, Object> put(String json, String app, boolean storageCritical, Knowledge knowledge) throws Exception {
        if (!CardRules.mayWrite(app)) return no(app + " does not add cards to the library");
        final CardRules.Card c = CardRules.check(json, app, now.getAsLong());
        Map<String, Object> ans = db.tx(() -> {
            boolean merged = false, lesson = "lesson".equals(c.kind); String id = c.id; int retired = 0;
            if (lesson) {   /* proven wins: a fix of this error that is exactly this change */
                List<Map<String, Object>> f = db.rows("SELECT id FROM lib_cards WHERE kind='fix' AND dkey=?", c.ckey);
                if (!f.isEmpty()) return no("a proven fix (" + f.get(0).get("id") + ") is exactly this change; the lesson is refused");
            } else retired = retire(c.ckey);
            List<Map<String, Object>> q = db.rows("SELECT n, json FROM lib_cards WHERE dkey=?", c.key);
            long n = q.isEmpty() ? -1 : whole(q.get(0).get("n"));
            Map<String, Object> m = c.m;
            if (n >= 0) { m = CardRules.merge(asMap((String) q.get(0).get("json")), c.m); merged = true; id = String.valueOf(m.get("id")); }
            Object[] row = { id, c.key, c.lang, c.source, c.kind, c.ckey, Json.json(m), (long) CardRules.num(m.get("count"), 1), (long) CardRules.num(m.get("at"), 0) };
            if (n >= 0) {
                Object[] withN = java.util.Arrays.copyOf(row, row.length + 1); withN[row.length] = n;
                db.exec("UPDATE lib_cards SET id=?, dkey=?, lang=?, source=?, kind=?, ckey=?, json=?, count=?, at=? WHERE n=?", withN);
                db.exec("DELETE FROM lib_fts WHERE rowid=?", n);
            } else {
                db.exec("INSERT INTO lib_cards (id, dkey, lang, source, kind, ckey, json, count, at) VALUES (?,?,?,?,?,?,?,?,?)", row);
                n = whole(db.rows("SELECT n FROM lib_cards WHERE dkey=?", c.key).get(0).get("n"));
            }
            /* model-free retrieval also indexes Core-authored ICM, so a query finds a proven fix by its intent, environment or
               method even when the exact error wording differs; the card JSON stays untouched */
            Object io = m.get("icm");
            String icm = "";
            if (io instanceof Map) { Map<?, ?> im = (Map<?, ?>) io; icm = " " + nz(im.get("intent")) + " " + nz(im.get("context")) + " " + nz(im.get("method")); }
            db.exec("INSERT INTO lib_fts (rowid, sig, etext, file, code) VALUES (?,?,?,?,?)", n, c.sig, c.etext + icm, c.file, c.code);
            /* Constitution C7: no count cap while there is room; only while storage is critical the cards seen least and
               longest ago make room (a flood from one loop must not fill the phone) */
            if (!merged && storageCritical) trim(c.kind, lesson ? MAX_LESSONS : MAX_CARDS);
            Map<String, Object> a = yes(); a.put("id", id); a.put("merged", merged); if (retired > 0) a.put("retired", (double) retired);
            return a;
        });
        if (Boolean.TRUE.equals(ans.get("ok")) && knowledge != null) {
            try { ans.put("knowledge", knowledge(String.valueOf(ans.get("id")), knowledge)); }
            catch (RuntimeException e) {
                Map<String, Object> k = new LinkedHashMap<>(); k.put("created", false); k.put("merged", false);
                k.put("why", e.getMessage() == null ? "knowledge write failed" : e.getMessage()); ans.put("knowledge", k);
            }
        }
        return ans;
    }
    static String nz(Object o) { return o == null ? "" : String.valueOf(o); }

    /** After a row is committed, the Knowledge Tree card through the Mind (its existing writer); the library id is not that card. */
    @SuppressWarnings("unchecked")
    Map<String, Object> knowledge(String id, Knowledge k) {
        Map<String, Object> out = new LinkedHashMap<>(); out.put("created", false); out.put("merged", false);
        Map<String, Object> got = get(id);
        if (!Boolean.TRUE.equals(got.get("ok"))) { out.put("why", got.get("why")); return out; }
        Map<String, Object> stored = (Map<String, Object>) got.get("card");
        Map<String, Object> claim = CardKnowledge.knowledge(stored);
        if (claim == null) return out;
        String libId = String.valueOf(claim.get("id"));
        Object link = stored.get("knowledgeId");
        String kid = link instanceof String && !((String) link).isEmpty() ? (String) link : libId;
        Map<String, Object> in = new LinkedHashMap<>();
        in.put("kind", "card"); in.put("id", kid); in.put("url", claim.get("url")); in.put("title", claim.get("title")); in.put("body", claim.get("body")); in.put("trust", claim.get("trust"));
        Map<String, Object> w = k.put(in);
        String wid = w.get("id") instanceof String ? (String) w.get("id") : "";
        boolean wrote = Boolean.TRUE.equals(w.get("ok")) && !wid.isEmpty();
        boolean merged = wrote && (Boolean.TRUE.equals(w.get("merged")) || w.containsKey("dup"));
        out = CardKnowledge.knowledgeResult(wrote, merged, wid, w.get("trust") instanceof String ? (String) w.get("trust") : String.valueOf(claim.get("trust")), w.get("why") instanceof String ? (String) w.get("why") : "");
        if (!wrote) return out;
        String keep = CardKnowledge.keepLink(true, kid, wid);
        if (keep != null && !keep.equals(stored.get("knowledgeId"))) { stored.put("knowledgeId", keep); db.exec("UPDATE lib_cards SET json=? WHERE id=?", Json.json(stored), libId); }
        return out;
    }

    /* the lessons a proven fix contradicts: the change they say failed is the change that fixed the same error */
    private int retire(String ckey) {
        List<Map<String, Object>> gone = db.rows("SELECT n FROM lib_cards WHERE kind='lesson' AND ckey=?", ckey);
        for (Map<String, Object> g : gone) db.exec("DELETE FROM lib_fts WHERE rowid=?", whole(g.get("n")));
        db.exec("DELETE FROM lib_cards WHERE kind='lesson' AND ckey=?", ckey);
        return gone.size();
    }

    /* past its kind's limit the cards seen least and longest ago go first; failures never push proven fixes out */
    private void trim(String kind, int max) {
        long total = whole(db.rows("SELECT COUNT(*) AS c FROM lib_cards WHERE kind=?", kind).get(0).get("c"));
        if (total <= max) return;
        String k = "lesson".equals(kind) ? "lesson" : "fix";
        String drop = "SELECT n FROM lib_cards WHERE kind='" + k + "' ORDER BY count ASC, at ASC LIMIT " + (total - max);
        db.exec("DELETE FROM lib_fts WHERE rowid IN (" + drop + ")");
        db.exec("DELETE FROM lib_cards WHERE n IN (" + drop + ")");
    }

    public Map<String, Object> search(Map<String, Object> a) {
        Object qo = a.get("q"), lo = a.get("lang"), lim = a.get("limit"), ko = a.get("kind");
        String lang = lo instanceof String ? ((String) lo).toLowerCase(Locale.ROOT) : "";
        String kind = ko == null ? "fix" : String.valueOf(ko);
        if (!"fix".equals(kind) && !"lesson".equals(kind)) throw new IllegalArgumentException("kind must be fix or lesson");
        int limit = lim instanceof Number ? Math.max(1, Math.min(MAX_LIMIT, ((Number) lim).intValue())) : DEFAULT_LIMIT;
        /* the words without search syntax and the MATCH text (the Retrieval Engine, kernel/rust) */
        Map<?, ?> words = (Map<?, ?>) Json.parse(RustCore.call("cardQuery", Json.json(Map.of("q", qo instanceof String ? qo : ""))));
        List<?> terms = (List<?>) words.get("terms");
        List<Map<String, Object>> rows;
        if (terms.isEmpty()) {   /* no words: the newest cards (a list view) */
            rows = lang.isEmpty()
                ? db.rows("SELECT json FROM lib_cards WHERE kind=? ORDER BY at DESC LIMIT " + limit, kind)
                : db.rows("SELECT json FROM lib_cards WHERE kind=? AND lang=? ORDER BY at DESC LIMIT " + limit, kind, lang);
        } else {
            String sql = "SELECT c.json AS json, c.count AS count, f.sig AS sig, f.etext AS etext, f.file AS file, f.code AS code FROM lib_fts f JOIN lib_cards c ON c.n = f.rowid WHERE lib_fts MATCH ? AND c.kind=?"
                + (lang.isEmpty() ? "" : " AND c.lang=?") + " ORDER BY bm25(lib_fts, 3.0, 2.0, 1.5, 1.0) LIMIT " + CANDIDATES;   /* the best FTS matches, then the Retrieval Engine ranks them */
            String match = (String) words.get("match");
            rows = lang.isEmpty() ? db.rows(sql, match, kind) : db.rows(sql, match, kind, lang);
            rows = ranked(terms, rows);
        }
        List<Object> cards = new ArrayList<>(); int size = 0; boolean more = false;
        for (Map<String, Object> r : rows) {
            if (cards.size() >= limit) break;
            String js = (String) r.get("json");
            if (!cards.isEmpty() && size + js.length() > ANSWER_BUDGET) { more = true; break; }
            cards.add(asMap(js)); size += js.length();
        }
        Map<String, Object> out = yes(); out.put("cards", cards); if (more) out.put("more", true);
        return out;
    }

    /* one call ranks every candidate: relevance to the words (CardSearch's score), then confirmations, then the newest */
    private static List<Map<String, Object>> ranked(List<?> terms, List<Map<String, Object>> rows) {
        List<Object> in = new ArrayList<>(rows.size());
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sig", nz(r.get("sig"))); m.put("etext", nz(r.get("etext"))); m.put("file", nz(r.get("file"))); m.put("code", nz(r.get("code")));
            m.put("count", whole(r.get("count"))); m.put("at", CardRules.num(asMap((String) r.get("json")).get("at"), 0));
            in.add(m);
        }
        Map<String, Object> args = new LinkedHashMap<>(); args.put("terms", terms); args.put("rows", in);
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        for (Object i : (List<?>) ((Map<?, ?>) Json.parse(RustCore.call("cardRank", Json.json(args)))).get("order")) out.add(rows.get(((Number) i).intValue()));
        return out;
    }

    /**
     * The fix library's part of Core's one search (mind.query): proven fixes and lessons for the words, scored on the Mind's
     * scale (bm25 x trust x use) and a little for how often each was seen. The trust shown is the knowledge card's when
     * there is one (CardKnowledge.shownTrust), so a sandbox pass is never phone-VERIFIED. kinds null: both kinds.
     */
    public List<Map<String, Object>> hits(Mind mind, String q, int limit, Set<String> kinds) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (kinds != null && !kinds.contains("fix") && !kinds.contains("lesson")) return out;
        String match = Mind.ftsQuery(Text.tokens(q == null ? "" : q), 24);
        if (match.isEmpty()) return out;
        for (Map<String, Object> r : db.rows("SELECT c.id AS id, c.kind AS kind, f.sig AS title, f.etext AS text, c.count AS count, -bm25(lib_fts, 3.0, 2.0, 1.0, 1.0) AS bm, c.json AS json"
                + " FROM lib_fts f JOIN lib_cards c ON c.n=f.rowid WHERE lib_fts MATCH ? ORDER BY bm25(lib_fts, 3.0, 2.0, 1.0, 1.0) LIMIT ?", match, (long) limit * 2)) {
            String kind = nz(r.get("kind")), id = nz(r.get("id"));
            if (kinds != null && !kinds.contains(kind)) continue;
            Map<String, Object> card = asMap(nz(r.get("json")));
            String tier = nz(card.get("tier")), source = nz(card.get("source")), kid = card.get("knowledgeId") instanceof String && !((String) card.get("knowledgeId")).isEmpty() ? (String) card.get("knowledgeId") : id;
            String tr = CardKnowledge.shownTrust(mind.cardTrust(kid), kind, tier, source);
            double bm = ((Number) r.get("bm")).doubleValue(), use = mind.armMean("use:" + id); long count = whole(r.get("count"));
            Map<String, Object> h = new LinkedHashMap<>();
            h.put("id", id); h.put("kind", kind); h.put("title", nz(r.get("title"))); h.put("text", Mind.clip(nz(r.get("text")), 1200));
            h.put("trust", tr); h.put("url", "");
            h.put("score", Mind.round(bm * (1 + 0.15 * Trust.of(tr).ordinal()) * (0.5 + use) * (1 + 0.05 * Math.log(1 + count))));
            h.put("why", "bm25 " + Mind.round(bm) + " · " + kind + " · " + (tier.isEmpty() ? "unreviewed" : tier) + " · seen " + count + "x");
            out.add(h);
        }
        return out;
    }

    /** The library's cards of one kind for the mirror (sections fixes, lessons), most confirmed first. Trust is the knowledge
     *  card's or the library's evidence (CardKnowledge.shownTrust), never a fixed VERIFIED. */
    public List<Map<String, Object>> mirror(String kind, int maxRows, Mind mind) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : db.rows("SELECT c.id AS id, c.lang AS lang, c.source AS source, c.count AS count, c.json AS json, f.sig AS sig, f.etext AS etext, f.code AS code"
                + " FROM lib_cards c JOIN lib_fts f ON f.rowid=c.n WHERE c.kind=? ORDER BY c.count DESC, c.at DESC LIMIT ?", kind, (long) maxRows)) {
            String id = nz(r.get("id")), source = nz(r.get("source")), kid = id;
            Map<String, Object> card = asMap(nz(r.get("json")));
            String tier = nz(card.get("tier"));
            if (!nz(card.get("source")).isEmpty()) source = nz(card.get("source"));
            if (!nz(card.get("knowledgeId")).isEmpty()) kid = nz(card.get("knowledgeId"));
            String cardTrust = mind.cardTrust(kid);
            if (cardTrust.isEmpty() && !kid.equals(id)) cardTrust = mind.cardTrust(id);
            String code = nz(r.get("code"));
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("id", id); o.put("kind", kind); o.put("title", nz(r.get("sig")));
            o.put("body", nz(r.get("etext")) + (code.isEmpty() ? "" : "\n" + ("fix".equals(kind) ? "Change: " : "Tried: ") + code));
            o.put("trust", CardKnowledge.shownTrust(cardTrust, kind, tier, source)); o.put("scope", "environment not recorded");
            o.put("lang", nz(r.get("lang"))); o.put("app", nz(r.get("source"))); o.put("hits", whole(r.get("count")));
            out.add(o);
        }
        return out;
    }

    public Map<String, Object> get(String id) {
        if (id == null || id.isEmpty() || id.length() > 64) return no("id is missing");
        List<Map<String, Object>> r = db.rows("SELECT json FROM lib_cards WHERE id=?", id);
        if (r.isEmpty()) return no("no card " + id);
        Map<String, Object> out = yes(); out.put("card", asMap((String) r.get(0).get("json"))); return out;
    }

    public Map<String, Object> stats() {
        Map<String, Object> out = yes(), byLang = new LinkedHashMap<>(), bySource = new LinkedHashMap<>(), byKind = new LinkedHashMap<>(), byOutcome = new LinkedHashMap<>();
        long total = 0;
        for (Map<String, Object> r : db.rows("SELECT lang AS k, COUNT(*) AS n FROM lib_cards WHERE kind='fix' GROUP BY lang ORDER BY lang")) { byLang.put(nz(r.get("k")), (double) whole(r.get("n"))); total += whole(r.get("n")); }
        for (Map<String, Object> r : db.rows("SELECT source AS k, COUNT(*) AS n FROM lib_cards WHERE kind='fix' GROUP BY source ORDER BY source")) bySource.put(nz(r.get("k")), (double) whole(r.get("n")));
        for (Map<String, Object> r : db.rows("SELECT kind AS k, COUNT(*) AS n FROM lib_cards GROUP BY kind ORDER BY kind")) byKind.put(nz(r.get("k")), (double) whole(r.get("n")));
        for (Map<String, Object> r : db.rows("SELECT json FROM lib_cards WHERE kind='lesson'")) { Object o = asMap((String) r.get("json")).get("outcome"); String k = o == null ? "?" : String.valueOf(o); byOutcome.put(k, CardRules.num(byOutcome.get(k), 0) + 1); }
        out.put("total", (double) total); out.put("byLang", byLang); out.put("bySource", bySource); out.put("byKind", byKind); out.put("byOutcome", byOutcome);
        return out;
    }
}
