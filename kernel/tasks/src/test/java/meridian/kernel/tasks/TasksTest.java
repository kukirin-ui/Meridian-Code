package meridian.kernel.tasks;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public class TasksTest {
    private static double n(Map<String, Object> m, String k) { return (Double) m.get(k); }

    @Test public void growsToItsLimitBeforeTasksWait() throws Exception {
        Tasks.Pool p = Tasks.pool("test.grow", 3, 2);
        CountDownLatch hold = new CountDownLatch(1), started = new CountDownLatch(3);
        Set<String> names = ConcurrentHashMap.newKeySet();
        for (int i = 0; i < 3; i++) {
            assertNull(p.run(() -> { names.add(Thread.currentThread().getName()); started.countDown(); await(hold); }));
        }
        assertTrue("three threads run at once, none waits", started.await(5, TimeUnit.SECONDS));
        assertEquals(Set.of("test.grow-1", "test.grow-2", "test.grow-3"), names);
        assertNull(p.run(() -> { })); assertNull(p.run(() -> { }));
        assertEquals(2.0, n(p.stats(), "waiting"), 0);
        String why = p.run(() -> { });
        assertNotNull("a sixth task is refused, no new thread", why);
        assertTrue(why, why.contains("test.grow is full: 3 tasks running and 2 waiting"));
        Map<String, Object> s = p.stats();
        assertEquals(3.0, n(s, "threads"), 0); assertEquals(3.0, n(s, "peakBusy"), 0);
        assertEquals(2.0, n(s, "longestLine"), 0); assertEquals(1.0, n(s, "refused"), 0);
        hold.countDown();
        p.stop();
    }

    @Test public void theExecutorRefusesWithTheSameReason() {
        Tasks.Pool p = Tasks.pool("test.exec", 1, 1);
        CountDownLatch hold = new CountDownLatch(1);
        p.executor().execute(() -> await(hold));
        p.executor().execute(() -> { });
        try { p.executor().execute(() -> { }); throw new AssertionError("not refused"); }
        catch (java.util.concurrent.RejectedExecutionException e) { assertTrue(e.getMessage(), e.getMessage().startsWith("test.exec is full")); }
        hold.countDown();
        p.stop();
    }

    @Test public void aStoppedPoolSaysSoAndIsMadeAgainOnNextUse() {
        Tasks.Pool p = Tasks.pool("test.stop", 2, 2);
        assertSame("one pool per name", p, Tasks.pool("test.stop", 2, 2));
        p.stop();
        assertTrue(p.stopped());
        assertEquals("test.stop has stopped", p.run(() -> { }));
        Tasks.Pool again = Tasks.pool("test.stop", 2, 2);
        assertTrue(again != p && !again.stopped());
        assertTrue(Tasks.stats().containsKey("test.stop"));
        again.stop();
    }

    @Test public void anOwnerThatEndsLateDoesNotStopThePoolANewerOneUses() {
        Tasks.Pool first = Tasks.take("test.screens", 2, 2);
        Tasks.Pool second = Tasks.take("test.screens", 2, 2);   /* the new screen started before the old one ended */
        assertSame(first, second);
        first.release();                                        /* the old screen ends */
        assertNull("the new screen's pool still takes work", second.run(() -> { }));
        second.release();
        assertTrue("the last holder stops it", second.stopped());
        Tasks.Pool again = Tasks.take("test.screens", 2, 2);
        assertTrue(again != first && !again.stopped());
        again.release();
    }

    @Test public void stopGivesBackTheTasksThatNeverRan() throws Exception {
        Tasks.Pool p = Tasks.pool("test.back", 1, 2);
        CountDownLatch hold = new CountDownLatch(1), running = new CountDownLatch(1);
        assertNull(p.run(() -> { running.countDown(); await(hold); }));
        assertTrue(running.await(10, TimeUnit.SECONDS));
        Runnable a = () -> { }, b = () -> { };
        assertNull(p.run(a)); assertNull(p.run(b));
        java.util.List<Runnable> back = p.stop();
        assertEquals(java.util.List.of(a, b), back);
        hold.countDown();
    }

    @Test(expected = IllegalArgumentException.class) public void aPoolHasAtLeastOneThread() { Tasks.pool("test.zero", 0, 1); }

    private static void await(CountDownLatch l) {
        try { l.await(10, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }
}
