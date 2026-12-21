package meridian.library.search;

import meridian.kernel.text.Text;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.library.index.Index;
import meridian.library.query.Query;
import meridian.library.words.Words;

/**
 * The library's search, from meridian-knowledge.js (search, boost, route), the same ranking to the last digit:
 *   per word group the best of its words, BM25 per field: weight * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len / avg)),
 *   idf = ln(1 + (N - df + 0.5) / (df + 0.5)); a group counts once, with its best word times that word's weight;
 *   with 3 or more groups the rarest group the library knows must be hit (a long question of 5+ groups may miss it when the
 *   card covers 85% of it); score = sum * (0.45 + 0.55 * cover) * trust (proven 1.25, verified 1.15, inbox 1, method 0.8);
 *   kept: score >= min (6), cover >= minCover (0.34) and score >= top * rel (0.45); fail closed: the app and helper boost
 *   (at most 1.6) only orders the cards that pass. A card id in the question is that card, first.
 */
public final class Search {
    /** one result */
    public static final class Hit {
        public final Map<String, Object> card;
        public double score, cover, rank, rrf, cosine;
        /** the reranker's score, how likely the card answers the question (0 to 1); NaN: it did not read this card */
        public double rerank = Double.NaN;
        public final boolean ref;
        public int keyword, vector;
        public Hit(Map<String, Object> card, double score, double cover, double rank, boolean ref) { this.card = card; this.score = score; this.cover = cover; this.rank = rank; this.ref = ref; }
        public String id() { return Index.text(card.get("id")); }
        @Override public String toString() { return id() + " " + score; }
    }

    /** what a search may return and how strict it is; null fields take the old defaults */
    public static final class Options {
        public List<String> kinds, status;
        public String area, app, helper;
        public boolean ids = true;
        public Double minScore;
        public double minCover, rel;
        public int k;
        public Options kinds(String... k) { kinds = Arrays.asList(k); return this; }
        public Options k(int v) { k = v; return this; }
        public Options minScore(double v) { minScore = v; return this; }
        public Options minCover(double v) { minCover = v; return this; }
        public Options app(String v) { app = v; return this; }
        public Options helper(String v) { helper = v; return this; }
        public Options ids(boolean v) { ids = v; return this; }
    }

    static final Map<String, Double> TRUST = new HashMap<>();
    static { TRUST.put("proven", 1.25); TRUST.put("verified", 1.15); TRUST.put("inbox", 1.0); TRUST.put("method", 0.8); }

    /* the app a question is asked in: its areas, its words and its cards lead among cards that already pass */
    static final class App {
        final List<String> areas; final Set<String> t = new HashSet<>(); final List<String> idl;
        App(String areas, String terms, String ids) { this.areas = Arrays.asList(areas.split(" ")); t.addAll(Words.toks(terms)); idl = Arrays.asList(ids.split(" ")); }
    }
    static final Map<String, App> APPS = new HashMap<>();
    static {
        APPS.put("gaming", new App("localai", "vulkan gpu driver icd game gaming fps thermal heat overheat throttl bench benchmark cpu governor adreno mali xclipse opencl frame performance isolate", "m05 m06 m07 m14 m18"));
        APPS.put("chat", new App("localai", "llama gguf model kv cache context token server ollama quant offload ngl prompt webui", "m04 m08 m16 m19"));
        APPS.put("parallel", new App("termux coding", "termux pkg pip npm git ssh build compile cmake proot shell script python node console", "m02 m03 m09 t16"));
        APPS.put("nullcloud", new App("localai", "pdf page read summary summar ocr file webui embedding document", "m10"));
    }
    /** the helpers (areas of the library); a helper's area leads */
    public static final String[] HELPERS = { "meridian", "termux", "localai", "android", "windows", "coding", "reference", "method" };

    private final Index ix;
    public Search(Index ix) { this.ix = ix; }
    public Index index() { return ix; }

    double boost(Map<String, Object> c, Index.Doc d, String app, String helper) {
        double b = 1;
        App a = app == null ? null : APPS.get(app);
        if (a != null) {
            if (a.areas.contains(Index.text(c.get("area")))) b += 0.15;
            for (String w : d.head) if (a.t.contains(w)) { b += 0.25; break; }
            if (a.idl.contains(Words.fold(Index.text(c.get("id"))).split("-", -1)[0])) b += 0.2;
        }
        if (helper != null && Arrays.asList(HELPERS).contains(helper) && helper.equals(Index.text(c.get("area")))) b += 0.3;
        return Math.min(b, 1.6);
    }

    /** a card without the question's rarest word counts half: the word may only be the user's way to say it. Dropping such
     *  cards lost 7 right ones of 84 (tools/bench/find) and kept no wrong one out */
    private static final double MISSED = 0.5;

    private static final Pattern LETTER = Pattern.compile("[a-z]");

    public List<Hit> search(String q, Options o) {
        if (o == null) o = new Options();
        List<List<Query.Word>> gs = Query.groups(q, ix::df);
        if (gs.isEmpty() && ix.idRef(q) == null) return new ArrayList<>();
        Map<String, Object> ref = o.ids ? ix.idRef(q) : null;
        /* the rarest group: the one whose most common word is the least common (none when under 3 groups); a bare number is
           never the question's specific word */
        List<int[]> known = new ArrayList<>();
        for (int gi = 0; gi < gs.size(); gi++) {
            int n = 0;
            for (Query.Word m : gs.get(gi)) n = Math.max(n, ix.df(m.w));
            if (!LETTER.matcher(gs.get(gi).get(0).w).find()) n = 0;
            if (n != 0) known.add(new int[] { gi, n });
        }
        known.sort((a, b) -> Integer.compare(a[1], b[1]));
        List<int[]> need = gs.size() >= 3 && !known.isEmpty() ? known.subList(0, 1) : new ArrayList<int[]>();
        int N = ix.n();
        List<Hit> res = new ArrayList<>();
        for (Index.Doc d : ix.docs) {
            Map<String, Object> c = ix.cards.get(d.i);
            if (o.kinds != null && !o.kinds.contains(Index.js(c.get("kind")))) continue;
            if (o.status != null && !o.status.contains(Index.js(c.get("status")))) continue;
            if (o.area != null && !o.area.equals(c.get("area"))) continue;
            if (ref == c) { res.add(new Hit(c, 999, 1, 999, true)); continue; }
            double s = 0; int hit = 0; Set<Integer> hitG = new HashSet<>();
            for (int gi = 0; gi < gs.size(); gi++) {
                double best = 0;
                for (Query.Word m : gs.get(gi)) {
                    int df = ix.df(m.w);
                    if (df == 0) continue;
                    double idf = Text.bm25Idf(df, N), v = 0;
                    for (int f = 0; f < Index.FIELDS.length; f++) {
                        Integer tf = d.tf.get(f).get(m.w);
                        if (tf == null || tf == 0) continue;
                        v += Text.bm25Term(Index.WEIGHTS[f], tf, idf, d.len[f], ix.avg[f]);
                    }
                    if (v * m.k > best) best = v * m.k;
                }
                if (best > 0) { s += best; hit++; hitG.add(gi); }
            }
            if (hit == 0) continue;
            double cover = (double) hit / gs.size();
            boolean missed = false;
            for (int[] x : need) if (!hitG.contains(x[0])) missed = true;
            if (missed && gs.size() >= 5 && cover >= 0.85) missed = false;
            Double t = TRUST.get(Index.js(c.get("status")));
            s = s * (0.45 + 0.55 * cover) * (t == null ? 1 : t) * (missed ? MISSED : 1);
            res.add(new Hit(c, s, cover, s * boost(c, d, o.app, o.helper), false));
        }
        res.sort((a, b) -> Double.compare(b.score, a.score));
        double min = o.minScore != null ? o.minScore : 6, minCover = o.minCover != 0 ? o.minCover : 0.34, rel = o.rel != 0 ? o.rel : 0.45;
        double top = res.isEmpty() ? 0 : res.get(0).score;
        List<Hit> keep = new ArrayList<>();
        for (Hit r : res) if (r.ref || (r.score >= min && r.cover >= minCover && r.score >= top * rel)) keep.add(r);
        keep.sort((a, b) -> Double.compare(b.rank, a.rank));
        int k = o.k != 0 ? o.k : 3;
        return new ArrayList<>(keep.subList(0, Math.min(k, keep.size())));
    }

    /** which helper a question belongs to: the area of its best fix card, else "" */
    public String route(String q, String app) {
        List<Hit> r = search(q, new Options().kinds("fix").k(1).minScore(8).minCover(0.4).app(app));
        String a = r.isEmpty() ? "" : Index.text(r.get(0).card.get("area"));
        for (String h : HELPERS) if (h.equals(a)) return h;
        return "";
    }
}
