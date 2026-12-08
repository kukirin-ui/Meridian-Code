package meridian.phone.termuxjobs;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import meridian.phone.termuxjobs.TermuxJobs.Job;
import meridian.phone.termuxjobs.TermuxJobs.State;
import org.junit.Test;

public class TermuxJobsTest {
    final long[] now = { 1_000 };
    final List<String> calls = new ArrayList<>();
    String refuse = null;
    final TermuxJobs.Termux fake = new TermuxJobs.Termux() {
        @Override public String start(long id, String script) { calls.add("start " + id); return refuse; }
        @Override public void stop(long id) { calls.add("stop " + id); }
    };
    TermuxJobs jobs(int slots, int queue) { return new TermuxJobs(fake, () -> now[0], slots, queue); }

    /** Chat's 3.0.39 bug: a short job ends, another caller's long job starts; nothing of one may reach or stop the other */
    @Test public void anAnswerGoesOnlyToItsOwnJobAndALimitStopsOnlyItsOwn() {
        TermuxJobs t = jobs(1, 10);
        long a = t.submit("port-window", "", "tail -n 80 log", 2_000, 0, true);
        assertTrue(t.finished(a, "A-out", "", 0, null));
        long b = t.submit("loader", "starting the model on 8082", "sh start.sh", 900_000, 0, false);
        now[0] += 5_000; t.tick();   /* far past a's limit */
        assertEquals("a's limit stops nothing: a has ended", List.of("start 1", "start 2"), calls);
        assertEquals(State.RUNNING, t.get(b).state());
        assertFalse("a second answer for a is dropped, it never lands on b", t.finished(a, "late", "", 0, null));
        assertEquals(State.RUNNING, t.get(b).state());
        assertTrue(t.finished(b, "B-out", "", 0, null));
        assertEquals("A-out", t.get(a).out()); assertEquals("B-out", t.get(b).out());
        assertTrue(t.get(a).ok() && t.get(b).ok());
    }

    @Test public void aFullSlotIsALineNotAnError() {
        TermuxJobs t = jobs(1, 10);
        long a = t.submit("chat", "speed test", "llama-bench", 60_000, 0, false);
        long b = t.submit("chat", "finding models", "find", 60_000, 0, false);
        long c = t.submit("core", "starting the search model", "sh search-up.sh", 60_000, 5, false);
        assertEquals(State.RUNNING, t.get(a).state());
        assertEquals("higher priority first, then oldest", List.of(c, b), ids(t.queued()));
        assertEquals("Termux: speed test · 0 s (2 waiting)", t.now());
        t.finished(a, "", "", 0, null);
        assertEquals(State.RUNNING, t.get(c).state());
        t.finished(c, "", "", 0, null);
        assertEquals(State.RUNNING, t.get(b).state());
        assertEquals(List.of("start 1", "start 3", "start 2"), calls);
    }

    @Test public void onlyTheOwnerStopsAJob() {
        TermuxJobs t = jobs(1, 10);
        long a = t.submit("chat", "build", "cmake", 60_000, 0, false), b = t.submit("chat", "x", "y", 60_000, 0, false);
        assertFalse("another app cannot stop it", t.cancel("parallel", a));
        assertEquals(State.RUNNING, t.get(a).state());
        assertTrue(t.cancel("chat", b));
        assertEquals("a waiting job leaves the line without touching Termux", List.of("start 1"), calls);
        assertTrue(t.cancel("chat", a));
        assertEquals(List.of("start 1", "stop 1"), calls);
        assertEquals(State.CANCELLED, t.get(a).state());
        assertFalse("an answer after a stop is dropped", t.finished(a, "x", "", 143, null));
    }

    @Test public void aJobPastItsOwnLimitIsStoppedAndTheNextStarts() {
        TermuxJobs t = jobs(1, 10);
        long a = t.submit("chat", "hang", "sleep 999", 3_000, 0, false), b = t.submit("chat", "next", "echo", 3_000, 0, false);
        now[0] += 2_000; t.tick();
        assertEquals(State.RUNNING, t.get(a).state());
        now[0] += 1_500; t.tick();
        assertEquals(State.TIMED_OUT, t.get(a).state());
        assertTrue(t.get(a).why(), t.get(a).why().contains("3 s"));
        assertEquals(State.RUNNING, t.get(b).state());
        assertEquals(List.of("start 1", "stop 1", "start 2"), calls);
    }

    @Test public void slotsLimitsAndRefusals() {
        TermuxJobs t = jobs(2, 1);
        long a = t.submit("x", "", "a", 1, 0, false), b = t.submit("x", "", "b", 1, 0, false), c = t.submit("x", "", "c", 1, 0, false);
        long d = t.submit("x", "", "d", 1, 0, false);
        assertEquals(2, t.running().size());
        assertEquals(State.QUEUED, t.get(c).state());
        assertEquals("one waiting is the most", State.REFUSED, t.get(d).state());
        assertEquals("a limit below a second is a second", 1_000, t.get(a).timeoutMs);
        refuse = "permission"; t.finished(a, "", "", 0, null);
        assertEquals(State.FAILED, t.get(c).state());
        assertTrue(t.get(c).why().contains("permission"));
        assertEquals(State.RUNNING, t.get(b).state());
    }

    @Test public void exitCodesAndTermuxErrorsSayWhy() {
        TermuxJobs t = jobs(1, 10);
        long a = t.submit("x", "", "a", 9_000, 0, false); t.finished(a, "", "", 143, null);
        assertTrue(t.get(a).why().contains("SIGTERM"));
        assertFalse(t.get(a).ok());
        long b = t.submit("x", "", "b", 9_000, 0, false); t.finished(b, "", "", -1, "plugin not allowed");
        assertEquals(State.FAILED, t.get(b).state());
        long c = t.submit("x", "", "c", 9_000, 0, false);
        StringBuilder big = new StringBuilder(); for (int i = 0; i < 50_000; i++) big.append('x'); big.append("\nexit 0\n");
        t.finished(c, big.toString(), "", 0, null);
        assertEquals("the end of the output is kept", TermuxJobs.CAP, t.get(c).out().length());
        assertTrue(t.get(c).out().endsWith("exit 0\n"));
    }

    @Test public void quietJobsAreNotShownAndEveryChangeIsTold() {
        TermuxJobs t = jobs(1, 10); List<String> seen = new ArrayList<>();
        t.listen(j -> seen.add(j.id + " " + j.state()));
        long a = t.submit("port-window", "log", "tail", 9_000, 0, true);
        assertEquals("", t.now());
        now[0] += 4_000; t.finished(a, "", "", 0, null);
        assertEquals(List.of("1 QUEUED", "1 RUNNING", "1 DONE"), seen);
    }

    @Test public void endedJobsAreKeptUpToALimit() {
        TermuxJobs t = jobs(1, 10); t.keep(5);
        for (int i = 0; i < 12; i++) { long id = t.submit("x", "", "s", 9_000, 0, false); t.finished(id, "", "", 0, null); }
        assertEquals(5, t.all().size());
        assertNotNull("the newest stay", t.get(12));
    }

    static List<Long> ids(List<Job> l) { List<Long> o = new ArrayList<>(); for (Job j : l) o.add(j.id); return o; }
}
