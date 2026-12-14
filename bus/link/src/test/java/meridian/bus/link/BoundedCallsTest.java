package meridian.bus.link;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public class BoundedCallsTest {
    @Test public void theSearchLaneNeverGrowsPastTwoThreadsAndFourWaiting() throws Exception {
        ThreadPoolExecutor lane = BoundedCalls.lane("t-search", 1, 2, 4);
        CountDownLatch hold = new CountDownLatch(1);
        try {
            int started = 0;
            for (int i = 0; i < 10; i++) if (BoundedCalls.start(lane, () -> { try { hold.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } })) started++;
            assertEquals(6, started);
            assertTrue(lane.getPoolSize() <= 2);
            assertEquals("busy", BoundedCalls.call(lane, () -> "answer", 100, "busy", "failed"));
        } finally { hold.countDown(); lane.shutdown(); }
        assertTrue(lane.awaitTermination(2, TimeUnit.SECONDS));
    }

    @Test public void aCallInTimeAnswersALateOneIsBusyAndAThrowingOneFailed() throws Exception {
        ThreadPoolExecutor lane = BoundedCalls.lane("t-calls", 1, 2, 4);
        try {
            assertEquals("answer", BoundedCalls.call(lane, () -> "answer", 1000, "busy", "failed"));
            assertEquals("busy", BoundedCalls.call(lane, () -> { Thread.sleep(500); return "late"; }, 50, "busy", "failed"));
            assertEquals("failed", BoundedCalls.call(lane, () -> { throw new IllegalStateException("x"); }, 1000, "busy", "failed"));
        } finally { lane.shutdownNow(); }
    }

    @Test public void idleThreadsEndAndTheyAreDaemons() throws Exception {
        ThreadPoolExecutor lane = BoundedCalls.lane("t-daemon", 1, 1, 1);
        try {
            final boolean[] daemon = new boolean[1];
            assertEquals("ok", BoundedCalls.call(lane, () -> { daemon[0] = Thread.currentThread().isDaemon(); return "ok"; }, 1000, "busy", "failed"));
            assertTrue(daemon[0]);
            assertTrue(lane.allowsCoreThreadTimeOut());
            assertFalse(lane.isShutdown());
        } finally { lane.shutdownNow(); }
    }

    /* NcBridge.bg: a refused job answers busy where it was asked and never runs, on no thread outside the lane */
    @Test public void aRefusedJobNeverRunsAnywhere() throws Exception {
        ThreadPoolExecutor lane = BoundedCalls.lane("t-refuse", 1, 1, 1);
        CountDownLatch hold = new CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger ran = new java.util.concurrent.atomic.AtomicInteger();
        try {
            assertTrue(BoundedCalls.start(lane, () -> { try { hold.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }));
            assertTrue(BoundedCalls.start(lane, ran::incrementAndGet));
            assertFalse(BoundedCalls.start(lane, ran::incrementAndGet));
            assertEquals(1, lane.getPoolSize());
        } finally {
            hold.countDown();
            lane.shutdown();
            assertTrue(lane.awaitTermination(5, TimeUnit.SECONDS));
        }
        assertEquals(1, ran.get());
        assertFalse(BoundedCalls.start(lane, ran::incrementAndGet));   // shut down with the page: refused, never run
        assertEquals(1, ran.get());
    }
}
