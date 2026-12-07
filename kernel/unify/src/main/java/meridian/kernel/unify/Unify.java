package meridian.kernel.unify;

import java.util.ArrayList;
import java.util.List;

/**
 * Anti-unification on token sequences. generalize("pip install numpy==1.2", "pip install pandas==2.0") gives
 * "pip install ?1 ?2" style rules: the shared tokens stay, each differing run becomes one hole. A rule is only worth
 * keeping when most of it is shared (accept()), and it must still match every case it was mined from (the guard).
 */
public final class Unify {
    private Unify() { }

    public static final String HOLE = "\u2047";   /* ⁇: a hole in a mined rule */

    /** The least general pattern of a and b at token level (LCS alignment); differing runs become one HOLE each. */
    public static List<String> generalize(List<String> a, List<String> b) {
        int n = a.size(), m = b.size();
        int[][] L = new int[n + 1][m + 1];
        for (int i = n - 1; i >= 0; i--)
            for (int j = m - 1; j >= 0; j--)
                L[i][j] = a.get(i).equals(b.get(j)) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
        List<String> out = new ArrayList<>();
        int i = 0, j = 0; boolean gap = false;
        while (i < n && j < m) {
            if (a.get(i).equals(b.get(j))) { out.add(a.get(i)); i++; j++; gap = false; }
            else {
                if (!gap) { out.add(HOLE); gap = true; }
                if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
            }
        }
        if ((i < n || j < m) && !gap) out.add(HOLE);
        return out;
    }

    /** The text bound to each hole when pattern matches s, or null when it does not match. Holes take one or more tokens. */
    public static List<List<String>> match(List<String> pattern, List<String> s) {
        List<List<String>> out = new ArrayList<>();
        return match(pattern, 0, s, 0, out) ? out : null;
    }

    private static boolean match(List<String> p, int pi, List<String> s, int si, List<List<String>> out) {
        if (pi == p.size()) return si == s.size();
        if (!HOLE.equals(p.get(pi))) return si < s.size() && p.get(pi).equals(s.get(si)) && match(p, pi + 1, s, si + 1, out);
        for (int end = si + 1; end <= s.size(); end++) {
            out.add(new ArrayList<>(s.subList(si, end)));
            if (match(p, pi + 1, s, end, out)) return true;
            out.remove(out.size() - 1);
        }
        return false;
    }

    /** Share of a pattern that is fixed tokens, not holes (0..1). */
    public static double specificity(List<String> pattern) {
        if (pattern.isEmpty()) return 0;
        int fixed = 0;
        for (String t : pattern) if (!HOLE.equals(t)) fixed++;
        return (double) fixed / pattern.size();
    }

    /**
     * The regression guard for a mined rule: at least minSpecificity of it is fixed, it matches every case it came from,
     * and it matches none of the cases known to be different (counter-examples). Null = accepted, else the reason.
     */
    public static String accept(List<String> pattern, List<List<String>> sources, List<List<String>> counter, double minSpecificity) {
        if (specificity(pattern) < minSpecificity) return "too general: " + Math.round(specificity(pattern) * 100) + "% fixed";
        for (List<String> s : sources) if (match(pattern, s) == null) return "does not match a case it was mined from";
        for (List<String> c : counter) if (match(pattern, c) != null) return "also matches a case that is known to differ";
        return null;
    }
}
