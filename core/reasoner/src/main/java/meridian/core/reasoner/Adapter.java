package meridian.core.reasoner;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;

import meridian.kernel.bandit.Arm;

/**
 * mind.reason, between the family's JSON and the Reasoner (the old Core Mind.reason, as plain Java):
 *   {op:"solve", family, text?, conflicts?:[[component...]...], checks?:[{id, component, cost?}],
 *    attempts?:[{id, edits:[...], progress 0..1}], visited?:[key...], hops?}
 *     -> {ok, status, top:[{kind, what, p, check, why, strategy, key}], next:{id, component, gain}?, visited, hops, order, complete}
 *     With Core's helper switched off: {ok, off:true, status:"off", top:[]}; the caller skips the step and says so.
 *   {op:"learn", family, strategy, ok, fault?:[component...], normal?:[component...], evidence?}
 *     -> the outcomes Core records: the strategy rewarded, which components fail in this family.
 * arms: the learner's stored arm for a key ("core:fault:COMP|FAMILY", "core:reason:STRATEGY|FAMILY"), null when none;
 * analogs: the trusted hits for text (id, title, score, trust).
 */
public final class Adapter {
    private Adapter() { }

    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }
    static String str(Map<String, Object> m, String k) { Object v = m.get(k); return v instanceof String ? (String) v : v == null ? "" : String.valueOf(v); }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : new ArrayList<>(); }
    static double round(double d) { return Math.round(d * 1000) / 1000.0; }

    public static String family(Map<String, Object> in) {
        String f = clip(str(in, "family"), 64);
        if (f.isEmpty()) throw new IllegalArgumentException("family is required");
        return f;
    }

    /** the outcomes to record for a verdict: {learner:"core", action, ctx, reward, evidence?} */
    public static List<Map<String, Object>> learn(Map<String, Object> in) {
        String family = family(in), st = str(in, "strategy");
        if (!java.util.Arrays.asList(Reasoner.STRATEGIES).contains(st)) throw new IllegalArgumentException("unknown strategy " + st);
        List<Map<String, Object>> out = new ArrayList<>();
        out.add(outcome("reason:" + st, family, Boolean.TRUE.equals(in.get("ok")) ? 1 : 0, clip(str(in, "evidence"), 200)));
        for (Object f : list(in.get("fault"))) out.add(outcome("fault:" + clip(String.valueOf(f), 100), family, 1, ""));
        for (Object f : list(in.get("normal"))) out.add(outcome("fault:" + clip(String.valueOf(f), 100), family, 0, ""));
        return out;
    }
    static Map<String, Object> outcome(String action, String ctx, double reward, String evidence) {
        Map<String, Object> o = new LinkedHashMap<>(); o.put("learner", "core"); o.put("action", action); o.put("ctx", ctx); o.put("reward", reward);
        if (!evidence.isEmpty()) o.put("evidence", evidence);
        return o;
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> solve(Map<String, Object> in, boolean helperOn, Function<String, Arm> arms, List<Map<String, Object>> hits, Random rnd) {
        String family = family(in);
        Map<String, Object> out = new LinkedHashMap<>(); out.put("ok", true);
        if (!helperOn) { out.put("off", true); out.put("status", "off"); out.put("top", new ArrayList<>()); out.put("why", "Core's Reasoner is switched off"); return out; }
        Reasoner.Case c = new Reasoner.Case();
        c.family = family;
        c.hops = in.get("hops") instanceof Number ? ((Number) in.get("hops")).intValue() : 4;
        Set<String> comps = new TreeSet<>();
        for (Object k : list(in.get("conflicts"))) {
            List<Object> l = list(k); if (l.isEmpty()) continue;
            Set<String> set = new LinkedHashSet<>(); for (Object x : l) set.add(clip(String.valueOf(x), 100));
            c.conflicts.add(set); comps.addAll(set);
        }
        for (String comp : comps) { Arm a = arms.apply("core:fault:" + comp + "|" + family); if (a != null) c.priors.put(comp, a.mean()); }
        for (Object o : list(in.get("checks"))) {
            if (!(o instanceof Map)) continue; Map<String, Object> k = (Map<String, Object>) o;
            c.checks.add(new Reasoner.Check(clip(str(k, "id"), 100), clip(str(k, "component"), 100), k.get("cost") instanceof Number ? ((Number) k.get("cost")).doubleValue() : 1));
        }
        for (Object o : list(in.get("attempts"))) {
            if (!(o instanceof Map)) continue; Map<String, Object> a = (Map<String, Object>) o;
            Set<String> ed = new LinkedHashSet<>(); for (Object e : list(a.get("edits"))) ed.add(clip(String.valueOf(e), 200));
            c.attempts.add(new Reasoner.Attempt(clip(str(a, "id"), 100), ed, a.get("progress") instanceof Number ? ((Number) a.get("progress")).doubleValue() : 0));
        }
        for (Object v : list(in.get("visited"))) c.visited.add(String.valueOf(v));
        /* analogy: proven fixes and cards this phone trusts (VERIFIED or OBSERVED), similarity scaled to the best hit */
        double max = 0;
        if (hits != null) for (Map<String, Object> h : hits) max = Math.max(max, h.get("score") instanceof Number ? ((Number) h.get("score")).doubleValue() : 0);
        if (hits != null) for (Map<String, Object> h : hits) {
            String t = str(h, "trust");
            if (max > 0 && ("VERIFIED".equals(t) || "OBSERVED".equals(t)))
                c.analogs.add(new Reasoner.Analog(str(h, "id"), clip(str(h, "title"), 120), ((Number) h.get("score")).doubleValue() / max));
        }
        Map<String, Arm> strat = new HashMap<>();
        for (String st : Reasoner.STRATEGIES) { Arm a = arms.apply("core:reason:" + st + "|" + family); if (a != null) strat.put(st, a); }
        Reasoner.Result r = Reasoner.solve(c, strat, rnd);
        List<Object> top = new ArrayList<>();
        for (Reasoner.Hypothesis h : r.top) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("kind", h.kind); o.put("strategy", h.strategy); o.put("what", new ArrayList<Object>(h.what)); o.put("p", round(h.p)); o.put("why", h.why); o.put("key", h.key);
            if (h.check != null) o.put("check", h.check);
            top.add(o);
        }
        out.put("status", r.status); out.put("top", top); out.put("visited", new ArrayList<Object>(r.visited)); out.put("hops", (double) r.hops);
        out.put("order", new ArrayList<Object>(r.order)); out.put("complete", r.complete);
        if (r.next != null) { Map<String, Object> n = new LinkedHashMap<>(); n.put("id", r.next.id); n.put("component", r.next.component); n.put("gain", round(r.gain)); out.put("next", n); }
        return out;
    }
}
