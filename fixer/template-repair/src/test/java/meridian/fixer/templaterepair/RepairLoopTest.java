package meridian.fixer.templaterepair;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.templates.Priors;

/** the repair loop's own rules (the audit of 24.12.) */
public class RepairLoopTest {
    private static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    private static ErrorFacts.Loc loc(int n) {
        return ErrorFacts.locations("File \"a.py\", line " + n, Arrays.asList(new meridian.fixer.program.Program.File("a.py", Collections.nCopies(60, "x")))).get(0);
    }

    @Test public void anExitOfAnyNumberTypeIsAnExit() {
        TemplateRepair.Reach r = TemplateRepair.reach(m("pass", false, "exit", 0, "err", "a warning", "out", "a\nb"), "a\nc");
        assertEquals("it ran to its end: no crash", 2, r.cls);
        assertTrue(String.valueOf(TemplateRepair.errorFrom(m("exit", 0L, "out", "x", "phase", "run"), "y").get("text")).startsWith("exit 0, but"));
    }
    @Test public void aLinePutInAboveIsNoProgress() {
        TemplateRepair.Reach s = TemplateRepair.reach(m("pass", false, "exit", 1.0, "err", "boom"), "x");
        ErrorFacts.Loc was = loc(9), one = loc(10), two = loc(12);
        assertFalse(TemplateRepair.progress(s, s, was, one, 3, 1));
        assertTrue(TemplateRepair.progress(s, s, was, two, 3, 1));
        assertTrue("a change below moves nothing", TemplateRepair.progress(s, s, was, one, 40, 1));
    }
    @Test public void aNumberBeyondAllIsNotNear() {
        double d = TemplateRepair.lineSim("x " + "9".repeat(400), "x " + "8".repeat(400));
        assertFalse(Double.isNaN(d)); assertEquals(0.45, d, 1e-9);
    }
    @Test public void whatWasLearnedSurvivesAnyStore() {
        Priors p = Priors.fromJson("{\"python|diff\":{\"operator\":[1,2],\"args\":[\"x\"],\"type\":5},\"__cards\":7}");
        assertEquals(1.0, p.learnedWeight("python", "diff", "operator"), 1e-9); assertEquals(1.0, p.learnedWeight("python", "diff", "args"), 1e-9);
        p.learn("python", "diff", "operator", Double.NaN); p.learn("python", "diff", "args", 1); p.learn("python", "diff", "type", 1); p.counted("c");
        assertEquals(1.0, p.learnedWeight("python", "diff", "operator"), 1e-9); assertEquals(3, p.learned().size());
        Priors q = new Priors(m("python|diff", m("operator", Arrays.<Object>asList(1, 2)))); assertEquals(1.0, q.learnedWeight("python", "diff", "operator"), 1e-9);
        assertEquals(Collections.emptyList(), new Priors().learned());
    }
}
