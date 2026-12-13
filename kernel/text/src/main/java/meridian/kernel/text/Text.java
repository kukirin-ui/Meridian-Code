package meridian.kernel.text;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class Text {
    private Text() { }

    /** Lower-case letter/digit runs (any script); underscores and dots inside identifiers split. */
    public static List<String> tokens(String s) {
        List<String> out = new ArrayList<>();
        if (s == null) return out;
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            if (Character.isLetterOrDigit(cp)) b.appendCodePoint(Character.toLowerCase(cp));
            else if (b.length() > 0) { out.add(b.toString()); b.setLength(0); }
            i += Character.charCount(cp);
        }
        if (b.length() > 0) out.add(b.toString());
        return out;
    }

    /**
     * PATH abstraction: the concrete parts of an error or a command become typed slots, so two failures that differ only in
     * a line number, an address or a file name look the same. Order matters: strings, then paths, then hex, then numbers.
     */
    public static String abstractPath(String s) {
        if (s == null) return "";
        return s.replaceAll("\"[^\"\\n]{0,200}\"|'[^'\\n]{0,200}'", "<S>")
                .replaceAll("(?:[A-Za-z]:)?(?:[~.]?/[\\w.@+-]+)+/?", "<P>")
                .replaceAll("\\b0x[0-9a-fA-F]+\\b", "<H>")
                .replaceAll("\\b\\d+(?:\\.\\d+)?\\b", "<N>");
    }

    /** BM25 of one document for a query. df: document frequency per token; n: documents; avgdl: average length. */
    public static double bm25(List<String> query, List<String> doc, Map<String, Integer> df, int n, double avgdl) {
        Map<String, Integer> tf = counts(doc);
        double s = 0, dl = doc.size();
        for (String q : query) {
            Integer f = tf.get(q);
            if (f == null) continue;
            s += bm25Term(1, f, bm25Idf(df.getOrDefault(q, 0), n), dl, Math.max(1e-9, avgdl));
        }
        return s;
    }

    /** BM25's idf for a word in df of n documents: ln(1 + (n - df + 0.5) / (df + 0.5)) (StrictMath: the same on every phone). */
    public static double bm25Idf(int df, int n) { return StrictMath.log(1 + (n - df + 0.5) / (df + 0.5)); }

    /**
     * One word's BM25 share in one field (k1 1.2, b 0.75): weight * idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * len / avg)).
     * The one BM25 of the system: this class's bm25 and library/search's per-field BM25F both use it.
     */
    public static double bm25Term(double weight, double tf, double idf, double len, double avg) {
        return weight * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len / avg));
    }

    /** TF-IDF cosine between two token lists; idf from df over n documents (a token never seen counts as rare). */
    public static double cosine(List<String> a, List<String> b, Map<String, Integer> df, int n) {
        Map<String, Integer> ta = counts(a), tb = counts(b);
        double dot = 0, na = 0, nb = 0;
        for (Map.Entry<String, Integer> e : ta.entrySet()) {
            double w = e.getValue() * idf(e.getKey(), df, n);
            na += w * w;
            Integer o = tb.get(e.getKey());
            if (o != null) dot += w * o * idf(e.getKey(), df, n);
        }
        for (Map.Entry<String, Integer> e : tb.entrySet()) { double w = e.getValue() * idf(e.getKey(), df, n); nb += w * w; }
        return na == 0 || nb == 0 ? 0 : dot / Math.sqrt(na * nb);
    }

    static double idf(String t, Map<String, Integer> df, int n) { return Math.log(1 + (n + 1.0) / (df.getOrDefault(t, 0) + 1.0)); }

    public static Map<String, Integer> counts(List<String> toks) {
        Map<String, Integer> m = new HashMap<>();
        for (String t : toks) m.merge(t, 1, Integer::sum);
        return m;
    }

    /** 64-bit SimHash of a token list: near-duplicate texts differ in few bits. */
    public static long simhash(List<String> toks) {
        int[] v = new int[64];
        for (String t : toks) {
            long h = fnv(t);
            for (int i = 0; i < 64; i++) v[i] += ((h >>> i) & 1) == 1 ? 1 : -1;
        }
        long out = 0;
        for (int i = 0; i < 64; i++) if (v[i] > 0) out |= 1L << i;
        return out;
    }

    public static int hamming(long a, long b) { return Long.bitCount(a ^ b); }

    /** Near duplicates: 3 bits of 64 or fewer apart (the usual threshold for SimHash dedup). */
    public static boolean nearDuplicate(String a, String b) { return hamming(simhash(tokens(a)), simhash(tokens(b))) <= 3; }

    static long fnv(String s) {
        long h = 0xcbf29ce484222325L;
        for (int i = 0; i < s.length(); i++) { h ^= s.charAt(i); h *= 0x100000001b3L; }
        return h;
    }
}
