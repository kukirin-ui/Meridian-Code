package meridian.fixer.struct;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;
import meridian.kernel.text.Text;

/**
 * Structural retrieval over proven fixes, model-free: which earlier fix looks most like this failure. From Parallel's
 * meridian-struct.js, the same scores (held by StructSameAsOldTest).
 *   shape: code with every string, path, number and name made a typed slot (<STR> <PATH> <NUM> <VAR>); the same shape is 1
 *   tfidf: cosine of tf/len * idf vectors; bm25: kernel/text's BM25 (k1 1.2, b 0.75), squashed bm/(bm+2)
 *   score = 0.35 * shape + 0.30 * tfidf + 0.35 * bm25, rounded to 6 places; a card counts above 0.05
 *   idf = ln(1 + (N - df + 0.5) / (df + 0.5)) over the corpus of the question and the cards
 * mineTemplates: proven fixes whose wrong and fixed text have the same shape, two or more, are one template.
 */
public final class Struct {
    private Struct() { }

    public static final double SHAPE_WEIGHT = 0.35, TFIDF_WEIGHT = 0.30, BM25_WEIGHT = 0.35;

    /* one lexer pass: a later pass must never rewrite a placeholder an earlier one made */
    private static final Pattern LEX = Js.re("(\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*'|`[^`]*`)|((?:\\/|~\\/)[^" + Js.SPACE_CHARS + ",;)\\]}]+)|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b[A-Za-z_][A-Za-z0-9_]*\\b)");
    private static final Pattern SPACES = Js.re("\\s+");
    public static String abstractText(String t) {
        Matcher m = LEX.matcher(t == null ? "" : t);
        StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, m.group(1) != null ? " <STR> " : m.group(2) != null ? " <PATH> " : m.group(3) != null ? " <NUM> " : " <VAR> ");
        m.appendTail(b);
        return Js.trim(SPACES.matcher(b.toString()).replaceAll(" "));
    }

    private static final Pattern TOK = Pattern.compile("[a-z_][a-z0-9_]*|<[^>]+>|\\d+(?:\\.\\d+)?|[^" + Js.SPACE_CHARS + "]");
    public static List<String> toks(String s) {
        List<String> out = new ArrayList<>();
        Matcher m = TOK.matcher((s == null ? "" : s).toLowerCase(java.util.Locale.ROOT));
        while (m.find()) Js.units(m.group(), out);
        return out;
    }

    /** the corpus: documents, average length and document frequency */
    public static final class Stats {
        public final int n; public final double avgdl; public final Map<String, Integer> df;
        Stats(int n, double avgdl, Map<String, Integer> df) { this.n = n; this.avgdl = avgdl; this.df = df; }
    }
    public static Stats corpusStats(List<String> docs) {
        Map<String, Integer> df = new HashMap<>(); long total = 0;
        for (String d : docs) { List<String> ts = toks(d); total += ts.size(); for (String t : new HashSet<>(ts)) df.merge(t, 1, Integer::sum); }
        return new Stats(docs.size(), docs.isEmpty() ? 0 : (double) total / docs.size(), df);
    }

    static double idf(String term, Stats s) { int df = s.df.getOrDefault(term, 0); return StrictMath.log(1 + (s.n - df + 0.5) / (df + 0.5)); }

    static LinkedHashMap<String, Double> vector(List<String> ts, Stats s) {
        Map<String, Integer> tf = new LinkedHashMap<>();
        for (String t : ts) tf.merge(t, 1, Integer::sum);
        LinkedHashMap<String, Double> v = new LinkedHashMap<>();
        int n = ts.isEmpty() ? 1 : ts.size();
        for (String t : Js.keyOrder(tf.keySet())) v.put(t, ((double) tf.get(t) / n) * idf(t, s));
        return v;
    }

    static double cosine(Map<String, Double> a, Map<String, Double> b) {
        double dot = 0, aa = 0, bb = 0;
        for (Map.Entry<String, Double> e : a.entrySet()) { Double o = b.get(e.getKey()); dot += e.getValue() * (o == null ? 0 : o); aa += e.getValue() * e.getValue(); }
        for (double x : b.values()) bb += x * x;
        return aa != 0 && bb != 0 ? dot / Math.sqrt(aa * bb) : 0;
    }

    /** one comparison and its parts */
    public static final class Match {
        public final double score, shape, tfidf, bm25;
        Match(double score, double shape, double tfidf, double bm25) { this.score = score; this.shape = shape; this.tfidf = tfidf; this.bm25 = bm25; }
    }

    public static Match scorePair(String query, String doc, Stats s) {
        String qs = abstractText(query), ds = abstractText(doc);
        double shape = !qs.isEmpty() && qs.equals(ds) ? 1 : 0;
        List<String> qt = toks(query), dt = toks(doc);
        double c = cosine(vector(qt, s), vector(dt, s));
        double avg = s.avgdl != 0 ? s.avgdl : dt.isEmpty() ? 1 : dt.size();
        double bm = Text.bm25(qt, dt, s.df, s.n, avg);
        double bmn = bm > 0 ? bm / (bm + 2) : 0;
        return new Match(Js.toFixed(SHAPE_WEIGHT * shape + TFIDF_WEIGHT * c + BM25_WEIGHT * bmn, 6), shape, Js.toFixed(c, 6), Js.toFixed(bm, 6));
    }

    public static double similarity(String a, String b) {
        List<String> docs = new ArrayList<>(); docs.add(a == null ? "" : a); docs.add(b == null ? "" : b);
        return scorePair(a, b, corpusStats(docs)).score;
    }

    /** a card's text: wrong, fixed and error, those that are there */
    static String normText(Map<String, Object> c) {
        List<String> parts = new ArrayList<>();
        for (String k : new String[] { "wrong", "fixed", "error" }) if (truthy(c.get(k))) parts.add(str(c.get(k)));
        return String.join("\n", parts);
    }

    /** one ranked card */
    public static final class Ranked {
        public final Map<String, Object> card; public final Match m;
        Ranked(Map<String, Object> card, Match m) { this.card = card; this.m = m; }
    }

    public static List<Ranked> rankCards(String query, List<Map<String, Object>> cards) {
        List<Map<String, Object>> eligible = new ArrayList<>();
        for (Map<String, Object> c : cards) if (c != null && (truthy(c.get("wrong")) || truthy(c.get("fixed")) || truthy(c.get("error")))) eligible.add(c);
        List<String> docs = new ArrayList<>(), corpus = new ArrayList<>();
        for (Map<String, Object> c : eligible) docs.add(normText(c));
        corpus.add(query == null ? "" : query); corpus.addAll(docs);
        Stats s = corpusStats(corpus);
        List<Ranked> out = new ArrayList<>();
        for (int i = 0; i < eligible.size(); i++) { Match m = scorePair(query, docs.get(i), s); if (m.score > 0.05) out.add(new Ranked(eligible.get(i), m)); }
        out.sort((a, b) -> Double.compare(b.m.score, a.m.score));
        return out;
    }

    public static List<Ranked> topSimilar(String query, List<Map<String, Object>> cards, int n) {
        List<Ranked> r = rankCards(query, cards);
        return new ArrayList<>(r.subList(0, Math.min(Math.max(1, n == 0 ? 3 : n), r.size())));
    }

    /** a template mined from proven fixes of the same shape */
    public static final class Template {
        public final String id, template; public final List<Object> covered; public final double confidence;
        Template(String id, String template, List<Object> covered, double confidence) { this.id = id; this.template = template; this.covered = covered; this.confidence = confidence; }
    }
    private static final Pattern NOT_ALNUM = Pattern.compile("[^a-zA-Z0-9]");
    public static List<Template> mineTemplates(List<Map<String, Object>> cards) {
        Map<String, List<Map<String, Object>>> g = new LinkedHashMap<>();
        for (Map<String, Object> c : cards) {
            if (c == null || c.get("wrong") == null || c.get("fixed") == null || !Boolean.TRUE.equals(c.get("proven"))) continue;
            g.computeIfAbsent(abstractText(str(c.get("wrong"))) + "=>" + abstractText(str(c.get("fixed"))), k -> new ArrayList<>()).add(c);
        }
        List<Template> out = new ArrayList<>();
        for (String k : Js.keyOrder(g.keySet())) {
            List<Map<String, Object>> l = g.get(k);
            if (l.size() < 2) continue;
            List<Object> ids = new ArrayList<>(); for (Map<String, Object> c : l) ids.add(c.get("id"));
            out.add(new Template("tmpl-" + NOT_ALNUM.matcher(k.substring(0, Math.min(32, k.length()))).replaceAll(""), k, ids, Math.min(0.95, 0.55 + 0.08 * l.size())));
        }
        return out;
    }

    static String str(Object v) { return v instanceof Double && (Double) v == Math.rint((Double) v) && Math.abs((Double) v) < 1e21 ? String.valueOf(((Double) v).longValue()) : String.valueOf(v); }
    static boolean truthy(Object v) {
        if (v == null || Boolean.FALSE.equals(v)) return false;
        if (v instanceof String) return !((String) v).isEmpty();
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        return true;
    }
}
