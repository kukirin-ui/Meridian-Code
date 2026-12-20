package meridian.care.maintenance;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

import org.junit.Test;

import meridian.kernel.rhythm.Rhythm;

/** The Caretaker's decisions: what runs now, what waits for the owner, what is held back, and the old files it may clear. */
public class CareRunTest {
    static final CareRun.Task MERGE = new CareRun.Task("merge", "Merge near-duplicate cards", 1, 0.7, 0.3, false),
        CACHE = new CareRun.Task("cache", "Clear Core's temporary files", 1, 0.5, 0.1, true),
        IDLE = new CareRun.Task("purge", "Remove old retired records", 0, 0.3, 0.1, false);

    @Test public void stepsInTheMoment() {
        CareRun.Moment calm = new CareRun.Moment(); calm.charging = true;
        String[] why = new String[1];
        assertEquals(CareRun.Step.RUN, CareRun.step(MERGE, CareRun.load(calm), t -> 0.5, calm, false, false, false, 0, why));
        assertEquals(CareRun.Step.WAIT_FOR_OWNER, CareRun.step(CACHE, CareRun.load(calm), t -> 0.5, calm, false, false, false, 0, why));
        assertEquals(CareRun.Step.RUN, CareRun.step(CACHE, CareRun.load(calm), t -> 0.5, calm, false, false, true, 0, why));
        assertEquals(CareRun.Step.NOT_NEEDED, CareRun.step(IDLE, CareRun.load(calm), t -> 0.5, calm, false, false, false, 0, why));
        assertEquals(CareRun.Step.SKIP, CareRun.step(MERGE, 0, t -> 0.5, calm, false, true, false, 0, why));
        assertEquals("autonomy is suspended by the owner", why[0]);
        CareRun.Moment game = new CareRun.Moment(); game.game = true;
        assertEquals(CareRun.Step.SKIP, CareRun.step(MERGE, 0, t -> 0.5, game, true, false, true, 0, why));
        assertEquals("a game is in front", why[0]);
        assertEquals(CareRun.Step.SKIP, CareRun.step(MERGE, 0, t -> 0.5, calm, false, false, false, CareRun.BUDGET_MS + 1, why));
        List<CareRun.Task> o = CareRun.order(Arrays.asList(IDLE, MERGE), 0, t -> 0.5);
        assertEquals("merge", o.get(0).name);
        assertEquals(1.0, CareRun.reward(true, 100, 0.1), 0); assertEquals(0.5, CareRun.reward(true, 60000, 0.1), 0); assertEquals(0.0, CareRun.reward(false, 1, 0), 0);
    }

    @Test public void proofsAndTermuxAnswer() {
        Map<String, Object> p = CareRun.proofFor(CACHE, 3 << 20);
        assertEquals(8, p.size());
        assertTrue(String.valueOf(p.get("expected")).startsWith("3.0 MB"));
        assertEquals(Integer.valueOf(4), CareRun.removedCount("x\nREMOVED 4\n"));
        assertNull(CareRun.removedCount("nothing"));
    }

    @Test public void onlyOldFilesGo() throws Exception {
        File d = Files.createTempDirectory("care").toFile();
        File old = new File(d, "old.tmp"), fresh = new File(d, "new.tmp");
        Files.write(old.toPath(), new byte[100]); Files.write(fresh.toPath(), new byte[50]);
        long now = System.currentTimeMillis();
        old.setLastModified(now - 4 * CareRun.DAY);
        assertEquals(100, CareRun.oldBytes(d, 3, now));
        assertEquals(100, CareRun.clearOld(d, 3, now));
        assertTrue(fresh.exists() && !old.exists());
    }

    @Test public void binsAndPlan() {
        TimeZone utc = TimeZone.getTimeZone("UTC");
        assertEquals(0, CareRun.bin(4 * CareRun.DAY, utc));   /* 1970-01-05 was a Monday */
        double[] m = new double[3];
        CareRun.spread(m, 0, 30 * 60_000L, 90 * 60_000L);
        assertEquals(30, m[0], 0.001); assertEquals(30, m[1], 0.001);
        Map<String, Object> plan = CareRun.plan(new Rhythm(), 10, new CareRun.Moment(), 0.25, false, 4 * CareRun.DAY, utc);
        assertEquals(false, ((Map<?, ?>) plan.get("rest")).get("sure"));
        assertEquals(0.25, plan.get("load"));
    }

    /* TASK1 case 5, expected ALLOW: Core's own scheduled upkeep (the Caretaker's timer, not the owner and not a page)
       decides here and runs through WorkService natively; nothing in this path asks the owner or reads a page's word for
       who is calling. What it holds back is its own rule: a task that removes files waits for the owner. */
    @Test public void task1CoresScheduledUpkeepRunsWithoutATap() {
        CareRun.Moment night = new CareRun.Moment(); night.charging = true; night.screenOn = false;
        String[] why = new String[1];
        assertEquals(CareRun.Step.RUN, CareRun.step(MERGE, CareRun.load(night), t -> 0.5, night, false, false, false, 0, why));
        assertEquals(CareRun.Step.WAIT_FOR_OWNER, CareRun.step(CACHE, CareRun.load(night), t -> 0.5, night, false, false, false, 0, why));
    }
}
