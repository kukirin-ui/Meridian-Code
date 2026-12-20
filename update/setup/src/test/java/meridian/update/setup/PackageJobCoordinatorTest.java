package meridian.update.setup;

import static org.junit.Assert.*;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.Test;

/** Deterministic tests for package-job serialization. No real package manager. */
public class PackageJobCoordinatorTest {
    @Test public void twoConcurrentRequestsNeverRunTogether() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        AtomicInteger running = new AtomicInteger();
        AtomicInteger max = new AtomicInteger();
        CountDownLatch firstCanFinish = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        CountDownLatch bothDone = new CountDownLatch(2);

        Runnable first = () -> {
            int n = running.incrementAndGet();
            max.updateAndGet(m -> Math.max(m, n));
            try { firstCanFinish.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            running.decrementAndGet();
            c.finished(c.active(), true, "ok");
            bothDone.countDown();
        };
        Runnable second = () -> {
            int n = running.incrementAndGet();
            max.updateAndGet(m -> Math.max(m, n));
            secondStarted.countDown();
            running.decrementAndGet();
            c.finished(c.active(), true, "ok");
            bothDone.countDown();
        };

        PackageJobCoordinator.Job a = c.submit("a", "A", first);
        PackageJobCoordinator.Job b = c.submit("b", "B", second);
        // only first is running
        Thread.sleep(50); // let the first thread start
        assertEquals(1, running.get());
        assertEquals("running", a.state);
        assertEquals("queued", b.state);
        firstCanFinish.countDown();
        assertTrue(secondStarted.await(2, TimeUnit.SECONDS));
        assertEquals(1, max.get());
        assertTrue(bothDone.await(2, TimeUnit.SECONDS));
        assertNull(c.active());
    }

    @Test public void serializationWithExplicitCompletion() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        AtomicInteger concurrent = new AtomicInteger();
        AtomicInteger maxConcurrent = new AtomicInteger();
        CountDownLatch firstCanFinish = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        CountDownLatch allDone = new CountDownLatch(2);

        Runnable first = () -> {
            int n = concurrent.incrementAndGet();
            maxConcurrent.updateAndGet(m -> Math.max(m, n));
            try { firstCanFinish.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            concurrent.decrementAndGet();
            c.finished(c.active(), true, "ok");
            allDone.countDown();
        };
        Runnable second = () -> {
            int n = concurrent.incrementAndGet();
            maxConcurrent.updateAndGet(m -> Math.max(m, n));
            secondStarted.countDown();
            concurrent.decrementAndGet();
            c.finished(c.active(), true, "ok");
            allDone.countDown();
        };

        c.submit("1", "one", first);
        c.submit("2", "two", second);
        Thread.sleep(50);
        assertEquals(1, concurrent.get());
        firstCanFinish.countDown();
        assertTrue(secondStarted.await(2, TimeUnit.SECONDS));
        assertEquals(1, maxConcurrent.get());
        assertTrue(allDone.await(2, TimeUnit.SECONDS));
        assertNull(c.active());
    }

    @Test public void nextStartsAfterFailure() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        CountDownLatch secondStarted = new CountDownLatch(1);
        Runnable fail = () -> { c.finished(c.active(), false, "boom"); };
        /* the latch opens after the job has finished, not before: the test reads active() only once nothing runs
           (counting down first raced the finish, and failed on a slow run, 2026-12-20) */
        Runnable next = () -> { c.finished(c.active(), true, "ok"); secondStarted.countDown(); };
        c.submit("fail", "fail", fail);
        c.submit("next", "next", next);
        assertTrue(secondStarted.await(2, TimeUnit.SECONDS));
        assertNull(c.active());
    }

    @Test public void cancelQueuedDoesNotLock() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch holdStarted = new CountDownLatch(1);
        Runnable hold = () -> {
            holdStarted.countDown();
            try { release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            c.finished(c.active(), true, "ok");
        };
        c.submit("hold", "hold", hold);
        assertTrue(holdStarted.await(2, TimeUnit.SECONDS));
        PackageJobCoordinator.Job toCancel = c.submit("to-cancel", "to-cancel", () -> { c.finished(c.active(), true, "should-not-run"); });
        assertEquals("queued", toCancel.state);
        assertTrue(c.cancel(toCancel));
        assertEquals("cancelled", toCancel.state);
        release.countDown();
        Thread.sleep(100);
        assertNull(c.active());
        assertTrue(c.queued().isEmpty());
    }

    @Test public void thirdRequestIsQueued() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger started = new AtomicInteger();
        Runnable hold = () -> {
            started.incrementAndGet();
            try { release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            c.finished(c.active(), true, "ok");
        };
        c.submit("1", "one", hold);
        c.submit("2", "two", hold);
        c.submit("3", "three", hold);
        Thread.sleep(50);
        assertEquals(1, started.get());
        assertEquals(2, c.queued().size());
        release.countDown();
        Thread.sleep(200);
        assertNull(c.active());
        assertTrue(c.queued().isEmpty());
    }

    @Test public void hasJobTracksActiveQueuedFinishedAndCancelled() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch setupStarted = new CountDownLatch(1);
        assertFalse(c.hasJob("setup"));
        assertFalse(c.hasJob("tools"));
        assertFalse(c.hasJob(null));

        c.submit("setup", "Termux setup", () -> {
            setupStarted.countDown();
            try { release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            c.finished(c.active(), true, "done");
        });
        assertTrue(setupStarted.await(2, TimeUnit.SECONDS));
        assertTrue("active setup job is reported", c.hasJob("setup"));
        assertFalse("unrelated id is not reported", c.hasJob("tools"));

        PackageJobCoordinator.Job queued = c.submit("tools", "Tools", () -> c.finished(c.active(), true, "ok"));
        assertTrue("queued tools job is reported", c.hasJob("tools"));
        assertTrue(c.cancel(queued));
        assertFalse("cancelled queued job is no longer reported", c.hasJob("tools"));

        release.countDown();
        Thread.sleep(100);
        assertFalse("finished setup job is no longer reported", c.hasJob("setup"));
    }
}
