// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Reasoner.java, whole file (lines 1-283)
package com.meridian.core.mind;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;

/**
 * 3.0.00: the Core Reasoner. Reasoning without a model, for every family app, on the Learning Kernel.
 *
 * An app hands it a case (a failure family, what it observed, what it tried, which checks it could run) and gets back the
 * three most likely explanations, each with its probability, plus the one check that best tells them apart. Never a bare
 * "not fixed": the last answer is always "these three, and this is how to find out which".
 *
 * Four strategies, each a Kernel arm per failure family (Thompson sampling orders them, the Sandbox's verdict rewards them):
 *   analogy    similar VERIFIED or OBSERVED records from the Mind (the adapter finds them with BM25), weighted by similarity
 *   diagnose   consistency-based diagnosis (Reiter 1987): each conflict is a set of components one failing observation could
 *              blame; a diagnosis is a minimal hitting set of the conflicts, ranked with priors learned from past faults
 *   recombine  two attempts that each got partway and changed different things, tried together
 *   probe      when nothing is sure, the check with the most information per cost (de Kleer & Williams 1987: the
 *              measurement that minimises the expected entropy of the candidate diagnoses)
 * Loop guard: every hypothesis has a key (SHA-256 of family, kind and what); a key the caller already tried in this trace is
 * never offered again, and every round spends one hop. At zero hops the answer says so and hands over to the owner.
 *
 * Pure Java (no Android): the adapter (Mind.reason) reads the arms and the Mind, this class only reasons.
 */
public final class Reasoner {
    private Reasoner() { }

    public static final String[] STRATEGIES = { "analogy", "diagnose", "recombine", "probe" };
    /** a diagnosis has at most this many faulty components; the search stops after this many nodes (both shapes, not limits on data) */
    static final int MAX_CARD = 3, NODE_BUDGET = 20000;
    /** prior that a component is at fault before this phone has seen it fail */
    public static final double PRIOR = 0.1;
    /** the top explanation is "confident" from this probability on */
    static final double CONFIDENT = 0.8;

    public static final class Check {
        public final String id, component; public final double cost;
        public Check(String id, String component, double cost) { this.id = id; this.component = component; this.cost = cost > 0 ? cost : 1; }
    }

    public static final class Attempt {
        public final String id; public final Set<String> edits; public final double progress;
        public Attempt(String id, Set<String> edits, double progress) { this.id = id; this.edits = edits; this.progress = Math.max(0, Math.min(1, progress)); }
    }

    public static final class Analog {
        public final String id, title; public final double score;
        public Analog(String id, String title, double score) { this.id = id; this.title = title; this.score = Math.max(0, score); }
    }

    public static final class Case {
        public String family = "";
        public final List<Set<String>> conflicts = new ArrayList<>();
        /** learned prior per component (absent: PRIOR) */
        public final Map<String, Double> priors = new LinkedHashMap<>();
        public final List<Check> checks = new ArrayList<>();
        public final List<Attempt> attempts = new ArrayList<>();
        public final List<Analog> analogs = new ArrayList<>();
        public final Set<String> visited = new HashSet<>();
        public int hops = 4;
    }

    public static final class Hypothesis {
        public final String kind, key; public final List<String> what; public final String strategy;
        public double p; public String check, why;
        Hypothesis(String strategy, String kind, List<String> what, double p, String why, String key) {
            this.strategy = strategy; this.kind = kind; this.what = what; this.p = p; this.why = why; this.key = key;
        }
    }

    public static final class Result {
        /** confident | check | replan | exhausted */
        public String status;
        public final List<Hypothesis> top = new ArrayList<>();
        public Check next;
        public double gain;
        public final List<String> visited = new ArrayList<>();
        public int hops;
        /** the strategies in the order the arms chose this time */
        public final List<String> order = new ArrayList<>();
        public boolean complete = true;
    }

    /** strategies: belief per strategy for this family (alpha, beta); absent = Beta(1,1). */
    public static Result solve(Case c, Map<String, Kernel.Arm> strategies, Random rnd) {
        Result r = new Result();
        r.hops = Math.max(0, c.hops - 1);
        r.visited.addAll(c.visited);

        /* the arms choose the order (exploring what is uncertain); the mean weighs each strategy's candidates */
        List<double[]> sampled = new ArrayList<>();
        for (int i = 0; i < STRATEGIES.length; i++) sampled.add(new double[] { i, arm(strategies, STRATEGIES[i]).sample(rnd) });
        sampled.sort((a, b) -> Double.compare(b[1], a[1]));
        for (double[] s : sampled) r.order.add(STRATEGIES[(int) s[0]]);

        List<Diagnosis> diags = diagnoses(c, r);
        List<Hypothesis> all = new ArrayList<>();
        for (String s : r.order) {
            double w = arm(strategies, s).mean();
            List<Hypothesis> hs = "analogy".equals(s) ? analogy(c) : "diagnose".equals(s) ? fromDiagnoses(c, diags)
                : "recombine".equals(s) ? recombine(c) : new ArrayList<>();
            double sum = 0; for (Hypothesis h : hs) sum += h.p;
            for (Hypothesis h : hs) { h.p = sum > 0 ? w * h.p / sum : 0; if (!c.visited.contains(h.key)) all.add(h); }
        }
        double total = 0; for (Hypothesis h : all) total += h.p;
        for (Hypothesis h : all) h.p = total > 0 ? h.p / total : 0;
        all.sort((a, b) -> Double.compare(b.p, a.p));
        for (Hypothesis h : all) { if (r.top.size() == 3) break; r.top.add(h); r.visited.add(h.key); }

        /* probe: the check that most reduces uncertainty per cost, among the diagnoses; then one distinguishing check per hypothesis */
        pickCheck(c, diags, r);
        for (int i = 0; i < r.top.size(); i++) r.top.get(i).check = distinguishing(c, r.top, i);

        if (c.hops <= 0) r.status = "exhausted";
        else if (!r.top.isEmpty() && r.top.get(0).p >= CONFIDENT) r.status = "confident";
        else if (r.next != null) r.status = "check";
        else if (!r.top.isEmpty()) r.status = "replan";
        else r.status = "exhausted";
        return r;
    }

    static Kernel.Arm arm(Map<String, Kernel.Arm> m, String s) {
        Kernel.Arm a = m == null ? null : m.get(s);
        return a == null ? new Kernel.Arm(1) : a;
    }

    /* ---------------------------------------------------------------- analogy */

    static List<Hypothesis> analogy(Case c) {
        List<Hypothesis> out = new ArrayList<>();
        for (Analog a : c.analogs) {
            if (a.score <= 0) continue;
            List<String> what = Collections.singletonList(a.id);
            out.add(new Hypothesis("analogy", "analogy", what, a.score, "a similar case was solved before: " + a.title, key(c.family, "analogy", what)));
        }
        return out;
    }

    /* ---------------------------------------------------------------- diagnose (Reiter) */

    static final class Diagnosis { final List<String> parts; double p; Diagnosis(List<String> parts) { this.parts = parts; } }

    /** minimal hitting sets of the conflicts, smallest first, each with its posterior from the components' priors */
    static List<Diagnosis> diagnoses(Case c, Result r) {
        List<Diagnosis> out = new ArrayList<>();
        if (c.conflicts.isEmpty()) return out;
        TreeSet<String> union = new TreeSet<>();
        for (Set<String> s : c.conflicts) union.addAll(s);
        List<String> comps = new ArrayList<>(union);
        int nodes = 0;
        List<Set<String>> found = new ArrayList<>();
        for (int card = 1; card <= MAX_CARD && card <= comps.size(); card++) {
            List<int[]> combos = new ArrayList<>();
            combinations(comps.size(), card, 0, new int[card], 0, combos);
            for (int[] ix : combos) {
                if (++nodes > NODE_BUDGET) { r.complete = false; break; }
                Set<String> set = new LinkedHashSet<>(); for (int i : ix) set.add(comps.get(i));
                boolean superset = false; for (Set<String> f : found) if (set.containsAll(f)) { superset = true; break; }
                if (superset || !hits(set, c.conflicts)) continue;
                found.add(set);
            }
            if (!r.complete) break;
        }
        double sum = 0;
        for (Set<String> f : found) {
            Diagnosis d = new Diagnosis(new ArrayList<>(f));
            double w = 1; for (String x : f) { double q = prior(c, x); w *= q / (1 - q); }
            d.p = w; sum += w; out.add(d);
        }
        for (Diagnosis d : out) d.p = sum > 0 ? d.p / sum : 0;
        out.sort((a, b) -> Double.compare(b.p, a.p));
        return out;
    }

    static double prior(Case c, String comp) {
        Double q = c.priors.get(comp);
        double v = q == null ? PRIOR : q;
        return Math.max(1e-3, Math.min(0.999, v));
    }

    static boolean hits(Set<String> set, List<Set<String>> conflicts) {
        for (Set<String> k : conflicts) { boolean any = false; for (String x : k) if (set.contains(x)) { any = true; break; } if (!any) return false; }
        return true;
    }

    /** every k-subset of 0..n-1 in order, at most NODE_BUDGET + 1 of them (the caller notices the overflow and says incomplete) */
    static void combinations(int n, int k, int from, int[] cur, int depth, List<int[]> out) {
        if (out.size() > NODE_BUDGET) return;
        if (depth == k) { out.add(cur.clone()); return; }
        for (int i = from; i <= n - (k - depth) && out.size() <= NODE_BUDGET; i++) { cur[depth] = i; combinations(n, k, i + 1, cur, depth + 1, out); }
    }

    static List<Hypothesis> fromDiagnoses(Case c, List<Diagnosis> ds) {
        List<Hypothesis> out = new ArrayList<>();
        for (Diagnosis d : ds) out.add(new Hypothesis("diagnose", "fault", d.parts, d.p,
            "explains every failing observation: " + String.join(" + ", d.parts), key(c.family, "fault", d.parts)));
        return out;
    }

    /* ---------------------------------------------------------------- recombine */

    /** two attempts that each got partway and changed different things: both changes together */
    static List<Hypothesis> recombine(Case c) {
        List<Hypothesis> out = new ArrayList<>();
        for (int i = 0; i < c.attempts.size(); i++)
            for (int j = i + 1; j < c.attempts.size(); j++) {
                Attempt a = c.attempts.get(i), b = c.attempts.get(j);
                if (a.progress <= 0 || b.progress <= 0 || a.edits.isEmpty() || b.edits.isEmpty()) continue;
                boolean overlap = false; for (String e : a.edits) if (b.edits.contains(e)) { overlap = true; break; }
                if (overlap) continue;
                List<String> what = new ArrayList<>(); what.add(a.id); what.add(b.id); Collections.sort(what);
                out.add(new Hypothesis("recombine", "combine", what, (a.progress + b.progress) / 2,
                    "each got partway and they changed different places: try both together", key(c.family, "combine", what)));
            }
        return out;
    }

    /* ---------------------------------------------------------------- probe (value of information) */

    static void pickCheck(Case c, List<Diagnosis> ds, Result r) {
        if (c.checks.isEmpty()) return;
        double h0 = entropy(ds), best = -1;
        for (Check k : c.checks) {
            double gain;
            if (ds.size() > 1) {
                /* the check fails when its component is abnormal: split the diagnoses by whether they blame it */
                double pf = 0; List<Diagnosis> fail = new ArrayList<>(), pass = new ArrayList<>();
                for (Diagnosis d : ds) if (d.parts.contains(k.component)) { pf += d.p; fail.add(d); } else pass.add(d);
                gain = h0 - (pf * entropy(renorm(fail)) + (1 - pf) * entropy(renorm(pass)));
            } else {
                /* no diagnoses to split: a check on a component the top hypotheses name is still worth its cost */
                gain = 0; for (Hypothesis h : r.top) if (h.what.contains(k.component)) gain += h.p;
            }
            double score = gain / k.cost;
            if (gain > 1e-9 && score > best) { best = score; r.next = k; r.gain = gain; }
        }
    }

    static List<Diagnosis> renorm(List<Diagnosis> ds) {
        double s = 0; for (Diagnosis d : ds) s += d.p;
        List<Diagnosis> out = new ArrayList<>();
        for (Diagnosis d : ds) { Diagnosis e = new Diagnosis(d.parts); e.p = s > 0 ? d.p / s : 0; out.add(e); }
        return out;
    }

    static double entropy(List<Diagnosis> ds) {
        double h = 0; for (Diagnosis d : ds) if (d.p > 0) h -= d.p * Math.log(d.p) / Math.log(2);
        return h;
    }

    /** a check that names a component of hypothesis i and of no other hypothesis on the list; the cheapest such check */
    static String distinguishing(Case c, List<Hypothesis> top, int i) {
        Check best = null;
        for (Check k : c.checks) {
            if (!top.get(i).what.contains(k.component)) continue;
            boolean other = false; for (int j = 0; j < top.size(); j++) if (j != i && top.get(j).what.contains(k.component)) { other = true; break; }
            if (!other && (best == null || k.cost < best.cost)) best = k;
        }
        return best == null ? null : best.id;
    }

    /* ---------------------------------------------------------------- keys */

    static String key(String family, String kind, List<String> what) {
        List<String> w = new ArrayList<>(what); Collections.sort(w);
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest((family + "|" + kind + "|" + String.join(",", w)).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(); for (int i = 0; i < 12; i++) sb.append(String.format("%02x", h[i]));
            return sb.toString();
        } catch (Exception e) { return family + "|" + kind + "|" + String.join(",", w); }
    }
}
