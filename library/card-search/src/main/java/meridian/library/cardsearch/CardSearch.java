package meridian.library.cardsearch;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** The fix library's search: the query's words (no FTS syntax can come from the user), the FTS MATCH text, and the score that ranks hits. From Core's LibCards. */
public final class CardSearch {
    private CardSearch() { }

    public static final int MAX_Q = 500, MAX_TERMS = 12;


    /** the words of a query: letters and digits only, lower case, at most MAX_TERMS (so no FTS syntax can come from the user) */
    public static List<String> terms(String q) {
        Set<String> out = new LinkedHashSet<String>();
        if (q == null) return new ArrayList<String>(out);
        String s = q.length() > MAX_Q ? q.substring(0, MAX_Q) : q;
        StringBuilder w = new StringBuilder();
        for (int i = 0; i <= s.length(); i++) {
            char c = i < s.length() ? s.charAt(i) : ' ';
            if (Character.isLetterOrDigit(c)) { w.append(Character.toLowerCase(c)); continue; }
            if (w.length() >= 2 && out.size() < MAX_TERMS) out.add(w.toString());
            w.setLength(0);
        }
        return new ArrayList<String>(out);
    }

    /** the FTS4 MATCH text: any of the words, each as a prefix; LibStore ranks the hits itself (score) */
    public static String match(List<String> terms) {
        StringBuilder b = new StringBuilder();
        for (String t : terms) { if (b.length() > 0) b.append(" OR "); b.append(t).append('*'); }
        return b.toString();
    }

    /**
     * How well a card answers the query: the share of query words it holds counts most (weighted by where: the error signature,
     * then the error text, then the file name, then the code); a fix found more often wins a tie.
     */
    public static double score(List<String> terms, String sig, String etext, String file, String code, double count) {
        if (terms.isEmpty()) return Math.log(1 + count);
        Set<String> ws = words(sig), we = words(etext), wf = words(file), wc = words(code);
        double s = 0; int hit = 0;
        for (String t : terms) {
            double best = has(ws, t) ? 3 : has(we, t) ? 2 : has(wf, t) ? 1.5 : has(wc, t) ? 1 : 0;
            if (best > 0) hit++;
            s += best;
        }
        return 10.0 * hit / terms.size() + s / terms.size() + 0.1 * Math.log(1 + count);
    }

    static Set<String> words(String s) { return new LinkedHashSet<String>(termsAll(s)); }
    private static List<String> termsAll(String s) {
        List<String> out = new ArrayList<String>();
        if (s == null) return out;
        StringBuilder w = new StringBuilder();
        for (int i = 0; i <= s.length(); i++) {
            char c = i < s.length() ? s.charAt(i) : ' ';
            if (Character.isLetterOrDigit(c)) { w.append(Character.toLowerCase(c)); continue; }
            if (w.length() > 0) out.add(w.toString());
            w.setLength(0);
        }
        return out;
    }
    /* the query word is a prefix of a card word, the same way FTS matched it ("tok*") */
    private static boolean has(Set<String> ws, String t) { for (String w : ws) if (w.startsWith(t)) return true; return false; }
}
