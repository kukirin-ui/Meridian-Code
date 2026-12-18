package meridian.phone.termuxjobs;

import static org.junit.Assert.*;

import java.io.ByteArrayOutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

/** The same rules with real processes: a shell stands in for Termux, answers come back on other threads, out of order. */
public class RealShellTest {
    /** runs each job in sh -c on its own thread and reports back by number, as Termux's result intent does */
    static final class Shell implements TermuxJobs.Termux {
        final Map<Long, Process> live = new ConcurrentHashMap<>(); TermuxJobs jobs;
        @Override public String start(long id, String script) {
            try {
                Process p = new ProcessBuilder("sh", "-c", script).redirectErrorStream(true).start(); live.put(id, p);
                new Thread(() -> {
                    try {
                        ByteArrayOutputStream o = new ByteArrayOutputStream(); p.getInputStream().transferTo(o);
                        int code = p.waitFor(); live.remove(id); jobs.finished(id, o.toString("UTF-8"), "", code, null);
                    } catch (Exception e) { jobs.finished(id, "", "", -1, e.toString()); }
                }).start();
                return null;
            } catch (Exception e) { return e.getMessage(); }
        }
        @Override public void stop(long id) {
            Process p = live.get(id);
            if (p == null) return;
            p.destroy();
            try {
                if (!p.waitFor(500, TimeUnit.MILLISECONDS)) {
                    p.destroyForcibly();
                    p.waitFor(500, TimeUnit.MILLISECONDS);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                p.destroyForcibly();
            }
        }
    }

    static void waitFor(TermuxJobs t, long id, long ms) throws InterruptedException {
        long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(ms);
        while (!t.get(id).ended() && System.nanoTime() < end) { Thread.sleep(20); t.tick(); }
    }

    @Test public void twoSlotsAnswersOutOfOrderAndATimeoutThatStopsOnlyItsOwn() throws Exception {
        Shell sh = new Shell(); TermuxJobs t = new TermuxJobs(sh, System::currentTimeMillis, 2, 10); sh.jobs = t;
        long slow = t.submit("loader", "slow", "sleep 0.6; echo slow-done", 10_000, 0, false);
        long fast = t.submit("reader", "fast", "echo fast-done", 10_000, 0, true);
        long hang = t.submit("bench", "hang", "sleep 30", 1_000, 0, false);   /* waits for a slot, then hits its own limit */
        waitFor(t, fast, 3_000); waitFor(t, slow, 3_000); waitFor(t, hang, 5_000);
        assertEquals("fast-done\n", t.get(fast).out());
        assertEquals("slow-done\n", t.get(slow).out());
        assertTrue(t.get(fast).ok() && t.get(slow).ok());
        assertEquals(TermuxJobs.State.TIMED_OUT, t.get(hang).state());
        assertTrue("the stopped process is really gone", sh.live.isEmpty() || !sh.live.get(hang).isAlive());
    }
}
