package meridian.bus.organism;

import static org.junit.Assert.*;

import java.util.List;
import org.junit.Test;

public final class RegistryTest {
    static final Registry R = new Registry();

    @Test public void everyFunctionOnceAndEveryNeedExists() {
        assertTrue(R.all().size() > 100);
        for (Registry.Node n : R.all()) { assertFalse(n.id, n.name.isEmpty()); R.needs(n.id); }   // no loops anywhere
        try { new Registry(new String[][] { row("a/x", ""), row("a/x", "") }); fail(); } catch (IllegalStateException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        try { new Registry(new String[][] { row("a/x", "a/y") }); fail(); } catch (IllegalStateException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        try { new Registry(new String[][] { row("a/x", "a/y"), row("a/y", "a/x") }).needs("a/x"); fail(); } catch (IllegalStateException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
    }
    static String[] row(String id, String deps) { return new String[] { id, id, "service", "built", "core", "on-demand", "0", "", deps, "" }; }

    @Test public void coreKnowsWhereEachRunsWhatItNeedsAndWhoNeedsIt() {
        assertEquals("core", R.node("engine/fit").home); assertEquals("parallel", R.node("fixer/sbfl").home);
        assertEquals("processor", R.node("engine/router").category);
        assertTrue(R.category("processor").stream().anyMatch(n -> n.id.equals("engine/router")));
        assertTrue(R.category("storage").stream().anyMatch(n -> n.id.equals("library/mind")));
        boolean corePort = false, chatPort = false;
        for (Registry.Node n : R.all()) {
            if (!n.id.startsWith("ports/")) continue;
            if ("core".equals(n.home)) corePort = true;
            if ("chat".equals(n.home)) chatPort = true;
        }
        assertTrue(corePort); assertTrue(chatPort);
        List<Registry.Node> need = R.needs("engine/proven-settings");
        assertTrue(need.stream().anyMatch(n -> n.id.equals("library/mind")) && need.stream().anyMatch(n -> n.id.equals("engine/fit")));
        assertTrue(R.usedBy("library/mind").stream().anyMatch(n -> n.id.equals("engine/bench-runner")));
        assertNull("the tune path is built end to end", R.blockedBy("engine/proven-settings"));
        Registry half = new Registry(new String[][] { row("a/x", ""), { "a/y", "a/y", "service", "planned", "core", "on-demand", "0", "", "a/x", "" }, row("a/z", "a/y") });
        assertEquals("a/y", half.blockedBy("a/z")); assertEquals("a/y", half.blockedBy("a/y")); assertNull(half.blockedBy("a/x"));
        assertEquals("", new Registry(new String[][] { row("a/x", "") }).node("a/x").category);
    }
}
