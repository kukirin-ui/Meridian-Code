package meridian.fixer.hittingsets;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

/**
 * Minimal hitting sets of conflict sets: every minimal set of components that has a member in every conflict is a
 * diagnosis (Reiter 1987, "A Theory of Diagnosis from First Principles"). From Parallel's meridian-mbd.js (minimiseConflicts,
 * hittingSets), the same sets in the same order.
 *   conflicts are deduplicated and subset-minimised first; with a minimal collection Reiter's pruning rule never fires, so
 *   the known flaw of pruning in the plain HS-tree (Greiner, Smith and Wilkerson 1989) cannot arise
 *   HS-tree breadth first (diagnoses by increasing size), with closing (a path containing a found set is closed) and reuse
 *   (a path set generated once is not expanded again: HS-DAG); bounded by maxCard (4) and nodeBudget (50000)
 */
public final class HittingSets {
    private HittingSets() { }

    /** what a search found */
    public static final class Result {
        public List<List<String>> sets = new ArrayList<>();
        public boolean complete = true, cardLimited, budgetExhausted, empty;
        public int nodes;
        public List<List<String>> conflicts;
    }

    static final String SEP = "\u0001";
    static String key(List<String> a) { return String.join(SEP, a); }
    /** the same, as an identity: with the count and each length, so an empty name, or one with SEP in it, is not another set */
    static String same(List<String> a) { StringBuilder b = new StringBuilder(); b.append(a.size()); for (String x : a) b.append(SEP).append(x.length()).append(SEP).append(x); return b.toString(); }

    public static List<String> uniqSorted(Collection<String> a) { TreeSet<String> t = new TreeSet<>(); if (a != null) for (String x : a) if (x != null) t.add(x); return new ArrayList<>(t); }

    /** every element of a is in b; both sorted */
    public static boolean subset(List<String> a, List<String> b) {
        int j = 0;
        for (String x : a) {
            while (j < b.size() && b.get(j).compareTo(x) < 0) j++;
            if (j >= b.size() || !b.get(j).equals(x)) return false;
            j++;
        }
        return true;
    }

    static int order(List<String> a, List<String> b) { int d = a.size() - b.size(); return d != 0 ? d : key(a).compareTo(key(b)); }

    public static List<List<String>> minimiseConflicts(List<? extends Collection<String>> conflicts) {
        List<List<String>> cs = new ArrayList<>(); Set<String> seen = new HashSet<>();
        for (Collection<String> c0 : conflicts) { List<String> c = uniqSorted(c0); if (seen.add(same(c))) cs.add(c); }
        cs.sort(HittingSets::order);
        List<List<String>> out = new ArrayList<>();
        for (List<String> c : cs) {
            boolean dominated = false;
            for (List<String> o : out) if (subset(o, c)) { dominated = true; break; }
            if (!dominated) out.add(c);
        }
        return out;
    }

    public static Result find(List<? extends Collection<String>> conflicts, int maxCard, int nodeBudget) {
        List<List<String>> C = minimiseConflicts(conflicts == null ? new ArrayList<List<String>>() : conflicts);
        Result res = new Result(); res.conflicts = C;
        for (List<String> c : C) if (c.isEmpty()) { res.empty = true; return res; }        /* unexplainable */
        if (C.isEmpty()) { res.sets.add(new ArrayList<String>()); res.nodes = 1; return res; }
        List<List<String>> found = new ArrayList<>(), queue = new ArrayList<>();
        queue.add(new ArrayList<String>());
        Set<String> generated = new HashSet<>(); generated.add(same(new ArrayList<>()));
        for (int qi = 0; qi < queue.size(); ) {
            List<String> H = queue.get(qi++);
            res.nodes++;
            if (res.nodes > nodeBudget) { res.budgetExhausted = true; res.complete = false; break; }
            boolean closed = false;
            for (List<String> f : found) if (subset(f, H)) { closed = true; break; }
            if (closed) continue;
            Set<String> hs = new HashSet<>(H);
            List<String> label = null;
            for (List<String> c : C) { boolean hit = false; for (String x : c) if (hs.contains(x)) { hit = true; break; } if (!hit) { label = c; break; } }
            if (label == null) { found.add(H); continue; }
            if (H.size() >= maxCard) { res.cardLimited = true; res.complete = false; continue; }
            for (String e : label) {
                List<String> H2 = new ArrayList<>(H); H2.add(e); H2.sort(null);
                if (generated.add(same(H2))) queue.add(H2);
            }
        }
        /* safety filter: only minimal sets (breadth first and closing already guarantee it) */
        found.sort(HittingSets::order);
        for (List<String> f : found) {
            boolean dom = false;
            for (List<String> m : res.sets) if (subset(m, f)) { dom = true; break; }
            if (!dom) res.sets.add(f);
        }
        return res;
    }

    /** Shannon entropy in bits of weights normalised to sum 1 (0 when they sum to nothing) */
    public static double entropy(List<Double> ps) {
        double t = 0, h = 0;
        for (double p : ps) if (p > 0) t += p;
        if (!(t > 0) || Double.isInfinite(t)) return 0;
        for (double p : ps) if (p > 0) { double q = p / t; h -= q * (StrictMath.log(q) / StrictMath.log(2)); }
        return h;
    }
}
