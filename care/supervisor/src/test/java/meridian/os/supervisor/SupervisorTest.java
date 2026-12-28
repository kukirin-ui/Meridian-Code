package meridian.os.supervisor;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import meridian.os.supervisor.Supervisor.Child;
import meridian.os.supervisor.Supervisor.Decision;
import meridian.os.supervisor.Supervisor.Outcome;
import meridian.os.supervisor.Supervisor.Restart;
import meridian.os.supervisor.Supervisor.State;
import meridian.os.supervisor.Supervisor.Strategy;
import org.junit.Test;

public class SupervisorTest {
    final long[] now = { 0 };
    final List<String> log = new ArrayList<>(), records = new ArrayList<>();
    final Set<String> broken = new HashSet<>();
    final Supervisor.Starter starter = new Supervisor.Starter() {
        @Override public boolean start(String id) { log.add("start " + id); return !broken.contains(id); }
        @Override public void stop(String id) { log.add("stop " + id); }
    };
    final Supervisor.Recorder recorder = (e, s, d, r) -> records.add(e + " " + s + " " + d);

    Supervisor make(Strategy s, Child... c) { return new Supervisor(s, List.of(c), starter, recorder, () -> now[0]); }

    @Test public void restartsUpToTheLimitThenGivesUp() {
        Supervisor sup = make(Strategy.ONE_FOR_ONE, new Child("engine", Restart.PERMANENT, 3, 60_000), new Child("library", Restart.PERMANENT, 3, 60_000));
        assertTrue(sup.startAll().isEmpty());
        long[] waits = new long[3];
        for (int i = 0; i < 3; i++) {
            now[0] += 1000;
            Decision d = sup.exited("engine", false, "killed");
            assertEquals(Outcome.RESTART, d.outcome); assertEquals(List.of("engine"), d.start);
            waits[i] = d.waitMs; assertNull(sup.apply(d)); assertEquals(State.RUNNING, sup.state("engine"));
        }
        assertArrayEquals("the wait doubles", new long[] { 1000, 2000, 4000 }, waits);
        now[0] += 1000;
        assertEquals("a fourth death within the period is one too many", Outcome.GAVE_UP, sup.exited("engine", false, "killed").outcome);
        assertEquals(State.GIVEN_UP, sup.state("engine"));
        assertEquals("the others go on", State.RUNNING, sup.state("library"));
        assertEquals(Outcome.IGNORED, sup.exited("engine", false, "again").outcome);
        assertTrue(records.contains("supervisor.give-up engine given up"));
    }

    @Test public void oldRestartsFallOutOfThePeriod() {
        Supervisor sup = make(Strategy.ONE_FOR_ONE, new Child("a", Restart.PERMANENT, 2, 10_000));
        sup.startAll();
        for (int i = 0; i < 6; i++) {           /* one death every 6 s: never more than 2 within 10 s */
            now[0] += 6000;
            Decision d = sup.exited("a", false, "");
            assertEquals("death " + i, Outcome.RESTART, d.outcome); sup.apply(d);
        }
    }

    @Test public void restartRules() {
        Supervisor sup = make(Strategy.ONE_FOR_ONE, new Child("t", Restart.TRANSIENT, 5, 1000), new Child("once", Restart.TEMPORARY, 5, 1000));
        sup.startAll();
        assertEquals(Outcome.LEFT_STOPPED, sup.exited("t", true, "done").outcome);
        sup.reset("t"); sup.startAll();
        assertEquals("an error restarts a transient one", Outcome.RESTART, sup.exited("t", false, "error").outcome);
        assertEquals(Outcome.LEFT_STOPPED, sup.exited("once", false, "error").outcome);
        assertEquals(State.STOPPED, sup.state("once"));
    }

    @Test public void restForOneTakesTheOnesAfterIt() {
        Supervisor sup = make(Strategy.REST_FOR_ONE, new Child("core", Restart.PERMANENT, 5, 60_000),
            new Child("bridge", Restart.PERMANENT, 5, 60_000), new Child("front", Restart.PERMANENT, 5, 60_000));
        sup.startAll(); log.clear();
        Decision d = sup.exited("bridge", false, "lost Core");
        assertEquals(List.of("front"), d.stop); assertEquals(List.of("bridge", "front"), d.start);
        sup.apply(d);
        assertEquals(List.of("stop front", "start bridge", "start front"), log);
        assertEquals(State.RUNNING, sup.state("core"));
    }

    @Test public void aStartThatFailsIsADeath() {
        Supervisor sup = make(Strategy.ONE_FOR_ONE, new Child("w", Restart.PERMANENT, 1, 60_000));
        broken.add("w");
        List<Decision> first = sup.startAll();
        assertEquals(1, first.size()); assertEquals(Outcome.RESTART, first.get(0).outcome);
        Decision next = sup.apply(first.get(0));
        assertEquals("the limit (1) is used up by the first failed start", Outcome.GAVE_UP, next.outcome);
        broken.clear(); sup.reset("w");
        assertTrue(sup.startAll().isEmpty()); assertEquals(State.RUNNING, sup.state("w"));
    }

    /** S26, 28 December: port 8086 had run for 81 minutes and answered, and stood as "gave up" for good */
    @Test public void aChildSeenAtWorkIsNoLongerGivenUp() {
        Supervisor sup = make(Strategy.ONE_FOR_ONE, new Child("p", Restart.PERMANENT, 1, 60_000));
        sup.startAll();
        assertFalse("a running child needs no news", sup.seen("p"));
        sup.apply(sup.exited("p", false, "late"));
        assertEquals(Outcome.GAVE_UP, sup.exited("p", false, "late").outcome);
        assertTrue(sup.seen("p")); assertEquals(State.RUNNING, sup.state("p"));
        assertEquals("its history is forgotten: the next death is a first one", Outcome.RESTART, sup.exited("p", false, "killed").outcome);
        assertFalse("a name nobody keeps", sup.seen("stranger"));
    }

    @Test public void everyStartAndEveryEndIsABeat() {
        List<String> beats = new ArrayList<>();
        Supervisor sup = new Supervisor(Strategy.ONE_FOR_ONE, List.of(new Child("w", Restart.PERMANENT, 1, 60_000)), starter, recorder,
            (id, ok, ms, note, err) -> beats.add(id + " " + ok + " " + ms + " " + note + " " + err), () -> now[0]);
        sup.startAll();
        now[0] += 5000;
        sup.apply(sup.exited("w", false, "killed"));
        now[0] += 7000;
        sup.exited("w", false, "killed again");
        assertEquals(List.of("w true 0 started null", "w false 5000 null died: killed", "w true 0 restarted null",
                             "w false 7000 null died: killed again"), beats);
    }

    @Test(expected = IllegalArgumentException.class) public void namesAreUnique() {
        make(Strategy.ONE_FOR_ONE, new Child("x", Restart.PERMANENT, 1, 1), new Child("x", Restart.PERMANENT, 1, 1));
    }
}
