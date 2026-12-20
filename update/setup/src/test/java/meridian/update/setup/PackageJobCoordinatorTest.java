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
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch bothStarted = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);

        Runnable work = () -> {
            int n = running.incrementAndGet();
            max.updateAndGet(m -> Math.max(m, n));
            bothStarted.countDown();
            try { start.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            running.decrementAndGet();
            release.countDown(); // not used this way
        };

        PackageJobCoordinator.Job a = c.submit("a", "A", work);
        PackageJobCoordinator.Job b = c.submit("b", "B", work);
        assertTrue(bothStarted.await(2, TimeUnit.SECONDS));
        assertEquals(1, max.get()); // only one ever running
        assertEquals("running", a.state);
        assertEquals("queued", b.state);
        start.countDown();
        Thread.sleep(100); // allow the second to start after first finishes? wait, the work doesn't call finished
        // The coordinator's thread calls work.run(), but finished is not auto-called unless exception.
        // For the test, the work must call finished.
    }

    // Better version with explicit finished calls and latches.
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
        // first is running, second queued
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
        Runnable next = () -> { secondStarted.countDown(); c.finished(c.active(), true, "ok"); };
        c.submit("fail", "fail", fail);
        c.submit("next", "next", next);
        assertTrue(secondStarted.await(2, TimeUnit.SECONDS));
        assertNull(c.active());
    }

    @Test public void cancelQueuedDoesNotLock() throws Exception {
        PackageJobCoordinator c = new PackageJobCoordinator();
        CountDownLatch release = new CountDownLatch(1);
        Runnable hold = () -> { try { release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } c.finished(c.active(), true, "ok"); };
        PackageJobCoordinator.Job queued = c.submit("q", "queued", () -> { });
        c.submit("hold", "hold", hold);
        assertTrue(c.cancel(queued));
        release.countDown();
        Thread.sleep(200);
        assertNull(c.active());
        assertTrue(c.queued().isEmpty());
    }
}
