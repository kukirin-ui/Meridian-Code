package meridian.library.mind;

import meridian.library.testdb.PyDb;
import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** mind.rank: the system's one Thompson sampling (kernel/bandit), on the arms mind.outcome teaches. */
public final class MindRankTest {
    PyDb db; Mind mind; final AtomicLong clock = new AtomicLong(1_765_000_000_000L), seq = new AtomicLong();

    @Before public void setUp() throws Exception { db = new PyDb(); mind = new Mind(db, clock::incrementAndGet, () -> String.format("%013d", seq.incrementAndGet())); }
    @After public void tearDown() { db.close(); }

    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> ranked(Map<String, Object> r) { return (List<Map<String, Object>>) r.get("ranked"); }

    @Test public void theArmThatWorksIsPickedMostAndTheOutcomesTeachIt() {
        for (int i = 0; i < 30; i++) {
            mind.outcome(m("action", "search:ddg", "reward", 1.0), "nullcloud");
            mind.outcome(m("action", "search:brave", "reward", 0.0), "nullcloud");
        }
        Random rnd = new Random(7); int ddg = 0;
        for (int i = 0; i < 200; i++) if ("search:ddg".equals(ranked(mind.rank(m("actions", Arrays.asList("search:brave", "search:ddg")), "nullcloud", rnd)).get(0).get("action"))) ddg++;
        assertTrue("ddg first in " + ddg + " of 200", ddg > 190);
        Map<String, Object> top = ranked(mind.rank(m("actions", Arrays.asList("search:ddg")), "nullcloud", rnd)).get(0);
        assertEquals(30L, top.get("n")); assertTrue((Double) top.get("mean") > 0.9);
    }

    @Test public void anUnknownArmSamplesFromThePriorAndTheContextKeepsArmsApart() {
        Random rnd = new Random(11); double sum = 0;
        for (int i = 0; i < 400; i++) sum += (Double) ranked(mind.rank(m("actions", Arrays.asList("kanswer"), "ctx", "question|hi|VERIFIED", "prior", Arrays.asList(1, 2)), "chat", rnd)).get(0).get("p");
        assertEquals("Beta(1,2) has mean 1/3", 1.0 / 3, sum / 400, 0.05);
        for (int i = 0; i < 20; i++) mind.outcome(m("action", "kanswer", "ctx", "question|hi|VERIFIED", "reward", 1.0), "chat");
        assertEquals(20L, ranked(mind.rank(m("actions", Arrays.asList("kanswer"), "ctx", "question|hi|VERIFIED"), "chat", rnd)).get(0).get("n"));
        assertEquals(0L, ranked(mind.rank(m("actions", Arrays.asList("kanswer"), "ctx", "diagnose|hi|VERIFIED"), "chat", rnd)).get(0).get("n"));
    }

    @Test public void aLearnerRanksOnlyItsOwnArms() {
        try { mind.rank(m("learner", "chat", "actions", Arrays.asList("x")), "nullcloud", new Random(1)); fail(); } catch (IllegalArgumentException expected) { }
        try { mind.rank(m("actions", Arrays.asList()), "chat", new Random(1)); fail(); } catch (IllegalArgumentException expected) { }
    }

    /** a made-up phone: 200 bugs, 4 in 10 easy (any way asks well enough), the rest pass with each way's own chance; three
     *  ways may be tried on each. learn: knowledge.choose's order (after 6 results), told every verdict; else always the first three. */
    private int[] solved(double[] chance, boolean learn, long seed, String ctx) {
        List<String> ways = Arrays.asList("patch:0.2", "patch:0.7", "patch:1", "patch:0.4", "patch:0.85");
        Random world = new Random(seed), rnd = new Random(seed + 1); int fixed = 0, tries = 0;
        for (int bug = 0; bug < 200; bug++) {
            boolean easy = world.nextDouble() < 0.4; double[] luck = new double[ways.size()]; for (int w = 0; w < luck.length; w++) luck[w] = world.nextDouble();
            List<String> order = ways;
            if (learn) {
                List<Map<String, Object>> r = ranked(mind.rank(m("actions", ways, "ctx", ctx, "prior", Arrays.asList(1, 1)), "parallel", rnd)); long n = 0; order = new java.util.ArrayList<>();
                for (Map<String, Object> x : r) { n += (Long) x.get("n"); order.add((String) x.get("action")); }
                if (n < 6) order = ways;
            }
            for (String way : order.subList(0, 3)) {
                int w = ways.indexOf(way); boolean pass = luck[w] < (easy ? 0.8 : chance[w]); tries++;
                if (learn) mind.outcome(m("action", way, "ctx", ctx, "reward", pass ? 1.0 : 0.0), "parallel");
                if (pass) { fixed++; break; }
            }
        }
        return new int[] { fixed, tries };
    }

    @Test public void learningTheOrderHelpsAModelTheDefaultsDoNotFitAndCostsLittleWhereTheyDo() {
        double[][] models = { { 0.05, 0.05, 0.05, 0.05, 0.35 }, { 0.35, 0.15, 0.05, 0.05, 0.05 } };   /* best with 0.85, which the defaults never try; best with 0.2, which they try first */
        int[][] all = new int[2][4];
        for (int s = 0; s < 6; s++) for (int k = 0; k < 2; k++) {
            int[] a = solved(models[k], false, 100 + s, ""), b = solved(models[k], true, 100 + s, "m" + k + "-" + s);
            all[k][0] += a[0]; all[k][1] += b[0]; all[k][2] += a[1]; all[k][3] += b[1];
        }
        String said = "of 1200 bugs fixed, defaults / learned: " + all[0][0] + " / " + all[0][1] + " (tries " + all[0][2] + " / " + all[0][3] + "); where the defaults fit: " + all[1][0] + " / " + all[1][1] + " (tries " + all[1][2] + " / " + all[1][3] + ")";
        System.out.println(said);
        assertTrue(said, all[0][1] > all[0][0] * 1.15);
        assertTrue(said, all[1][1] > all[1][0] * 0.95);
    }
}
