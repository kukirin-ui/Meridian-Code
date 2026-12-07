package meridian.core.reasoner;

import static org.junit.Assert.assertEquals;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.Test;
import meridian.kernel.bandit.Arm;
import meridian.kernel.json.Json;

/**
 * Differential test: Clean-Meridian's Reasoner.java and Kernel.java, compiled as they are (golden/Golden.java), solved 2000
 * random cases (conflicts, priors, checks, attempts, analogs, learned arms, a second round, no hops left). This station,
 * built on fixer/hitting-sets and kernel/bandit, must give exactly the same answers (golden-reasoner.json): every status,
 * order, explanation, probability and check; only the information gain may differ in its last digits (1e-12), because the
 * entropy is now the shared one.
 */
public class ReasonerSameAsOldTest {
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return (Map<String, Object>) o; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return (List<Object>) o; }
    static double d(Object o) { return ((Number) o).doubleValue(); }
    static List<String> strs(Object o) { List<String> s = new ArrayList<>(); for (Object x : list(o)) s.add((String) x); return s; }

    @Test public void sameAnswers() throws Exception {
        List<Object> cases = list(map(Json.parse(new String(getClass().getResourceAsStream("/golden-reasoner.json").readAllBytes(), StandardCharsets.UTF_8))).get("cases"));
        for (int n = 0; n < cases.size(); n++) {
            Map<String, Object> k = map(cases.get(n)), a = map(k.get("answer")); String at = "case " + n + ": ";
            Reasoner.Case c = new Reasoner.Case(); c.family = (String) k.get("family");
            for (Object s : list(k.get("conflicts"))) c.conflicts.add(new HashSet<>(strs(s)));
            for (Map.Entry<String, Object> e : map(k.get("priors")).entrySet()) c.priors.put(e.getKey(), d(e.getValue()));
            for (Object x : list(k.get("checks"))) { List<Object> v = list(x); c.checks.add(new Reasoner.Check((String) v.get(0), (String) v.get(1), d(v.get(2)))); }
            for (Object x : list(k.get("attempts"))) { List<Object> v = list(x); c.attempts.add(new Reasoner.Attempt((String) v.get(0), new HashSet<>(strs(v.get(1))), d(v.get(2)))); }
            for (Object x : list(k.get("analogs"))) { List<Object> v = list(x); c.analogs.add(new Reasoner.Analog((String) v.get(0), (String) v.get(1), d(v.get(2)))); }
            c.hops = (int) d(k.get("hops"));
            Map<String, Arm> arms = null;
            if (k.get("arms") != null) { arms = new HashMap<>(); for (Map.Entry<String, Object> e : map(k.get("arms")).entrySet()) { List<Object> v = list(e.getValue()); arms.put(e.getKey(), new Arm(d(v.get(0)), d(v.get(1)), 1)); } }
            long seed = Long.parseLong((String) k.get("seed"));
            if (Boolean.TRUE.equals(k.get("again"))) c.visited.addAll(Reasoner.solve(c, arms, new Random(seed)).visited);
            Reasoner.Result r = Reasoner.solve(c, arms, new Random(seed));
            assertEquals(at + "status", a.get("status"), r.status);
            assertEquals(at + "next", a.get("next"), r.next == null ? null : r.next.id);
            /* the entropy is fixer/hitting-sets' (StrictMath, normalised in one step): the gain may differ in its last digits */
            assertEquals(at + "gain", d(a.get("gain")), r.gain, 1e-12);
            assertEquals(at + "hops", (int) d(a.get("hops")), r.hops);
            assertEquals(at + "complete", a.get("complete"), r.complete);
            assertEquals(at + "order", a.get("order"), new ArrayList<Object>(r.order));
            assertEquals(at + "visited", a.get("visited"), new ArrayList<Object>(r.visited));
            List<Object> top = list(a.get("top"));
            assertEquals(at + "top", top.size(), r.top.size());
            for (int i = 0; i < top.size(); i++) {
                Map<String, Object> w = map(top.get(i)); Reasoner.Hypothesis h = r.top.get(i); String hi = at + "#" + i + " ";
                assertEquals(hi + "strategy", w.get("strategy"), h.strategy); assertEquals(hi + "kind", w.get("kind"), h.kind);
                assertEquals(hi + "what", w.get("what"), new ArrayList<Object>(h.what)); assertEquals(hi + "p", d(w.get("p")), h.p, 0);
                assertEquals(hi + "check", w.get("check"), h.check); assertEquals(hi + "why", w.get("why"), h.why); assertEquals(hi + "key", w.get("key"), h.key);
            }
        }
    }
}
