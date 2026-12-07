package meridian.core.reasoner;

import meridian.kernel.bandit.Arm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Random;

import org.junit.Test;

/** Clean-Meridian's own ReasonerTest, unchanged but for the names: the Core Reasoner: three explanations and the check that tells them apart, never the same idea twice. */
public class ReasonerTest {

    static Reasoner.Case termuxCase() {
        Reasoner.Case c = new Reasoner.Case();
        c.family = "python:ImportError";
        /* two failing observations: the import (blames the module, pip or python) and the build (blames pip or clang) */
        c.conflicts.add(new HashSet<>(Arrays.asList("module", "pip", "python")));
        c.conflicts.add(new HashSet<>(Arrays.asList("pip", "clang")));
        c.priors.put("pip", 0.3);   /* pip broke on this phone before */
        c.checks.add(new Reasoner.Check("pip-check", "pip", 1));
        c.checks.add(new Reasoner.Check("clang-version", "clang", 1));
        c.checks.add(new Reasoner.Check("python-import", "module", 2));
        return c;
    }

    @Test public void explainsChecksAndNeverRepeats() {
        Reasoner.Result r = Reasoner.solve(termuxCase(), null, new Random(1));
        /* {pip} alone explains both failures and has the strongest prior: it leads, and it is a minimal diagnosis */
        assertEquals(Arrays.asList("pip"), r.top.get(0).what);
        assertEquals("fault", r.top.get(0).kind);
        assertTrue(r.top.size() <= 3);
        double sum = 0; for (Reasoner.Hypothesis h : r.top) { sum += h.p; assertFalse("no superset of {pip}", h.what.contains("pip") && h.what.size() > 1); }
        assertTrue(sum <= 1.0001);
        /* the check on pip splits the diagnoses best */
        assertNotNull(r.next);
        assertEquals("pip-check", r.next.id);
        assertEquals("pip-check", r.top.get(0).check);
        assertEquals(3, r.hops);

        /* the next round with what was offered marked as tried: none of it comes back */
        Reasoner.Case again = termuxCase();
        again.visited.addAll(r.visited); again.hops = r.hops;
        Reasoner.Result r2 = Reasoner.solve(again, null, new Random(1));
        for (Reasoner.Hypothesis h : r2.top) assertFalse("repeated " + h.what, r.visited.contains(h.key));

        /* out of hops: it says so, and still names what it has */
        Reasoner.Case last = termuxCase(); last.hops = 0;
        assertEquals("exhausted", Reasoner.solve(last, null, new Random(1)).status);
    }

    @Test public void recombinesPartialFixesAndLearnsWhichStrategyPays() {
        Reasoner.Case c = new Reasoner.Case();
        c.family = "c:segfault";
        c.attempts.add(new Reasoner.Attempt("a", new HashSet<>(Arrays.asList("main.c:12")), 0.5));
        c.attempts.add(new Reasoner.Attempt("b", new HashSet<>(Arrays.asList("util.c:40")), 0.4));
        c.attempts.add(new Reasoner.Attempt("c", new HashSet<>(Arrays.asList("main.c:12")), 0.6));   /* overlaps a: not combined with it */
        c.analogs.add(new Reasoner.Analog("card-7", "null check before strlen", 0.9));
        Reasoner.Result r = Reasoner.solve(c, null, new Random(3));
        boolean ab = false, ac = false;
        for (Reasoner.Hypothesis h : r.top) { if (h.what.equals(Arrays.asList("a", "b"))) ab = true; if (h.what.equals(Arrays.asList("a", "c"))) ac = true; }
        assertTrue("a + b offered", ab);
        assertFalse("a + c overlap", ac);

        /* recombine kept failing here and analogy kept winning: the analogy leads now */
        Map<String, Arm> arms = new HashMap<>();
        Arm an = new Arm(1), re = new Arm(1);
        for (int i = 0; i < 20; i++) { an.update(1); re.update(0); }
        arms.put("analogy", an); arms.put("recombine", re);
        Reasoner.Result r2 = Reasoner.solve(c, arms, new Random(3));
        assertEquals("analogy", r2.top.get(0).strategy);
        assertEquals("analogy", r2.order.get(0));
    }
}
