package meridian.core.reasoner;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.junit.Test;

import meridian.kernel.bandit.Arm;

/** mind.reason's JSON both ways: switched off it says so; a conflict gives a diagnosis; a verdict gives the outcomes to learn. */
public class AdapterTest {
    @SuppressWarnings("unchecked")
    @Test public void solveAndLearn() {
        Map<String, Object> in = new LinkedHashMap<>(); in.put("family", "java-build");
        in.put("conflicts", List.of(List.of("Parser", "Lexer"), List.of("Parser")));
        assertEquals("off", Adapter.solve(in, false, k -> null, null, new Random(1)).get("status"));
        Map<String, Object> r = Adapter.solve(in, true, k -> k.equals("core:fault:Parser|java-build") ? new Arm(9, 1, 0.98) : null, new ArrayList<>(), new Random(1));
        List<Object> top = (List<Object>) r.get("top");
        assertTrue(r.toString(), !top.isEmpty() && ((List<Object>) ((Map<String, Object>) top.get(0)).get("what")).contains("Parser"));
        Map<String, Object> v = new LinkedHashMap<>(); v.put("family", "java-build"); v.put("strategy", "diagnose"); v.put("ok", true); v.put("fault", List.of("Parser")); v.put("normal", List.of("Lexer"));
        List<Map<String, Object>> o = Adapter.learn(v);
        assertEquals(3, o.size()); assertEquals("reason:diagnose", o.get(0).get("action")); assertEquals(0.0, o.get(2).get("reward"));
        try { Adapter.learn(Map.of("family", "f", "strategy", "guess")); throw new AssertionError(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("strategy")); }
    }
}
