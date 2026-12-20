package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.Test;

import meridian.engine.router.Router;

/**
 * Deterministic concurrency tests for the race between CorePorts.stopIfIdle's IN_USE check and stop-port.
 * A request that arrives between the IN_USE check and stop-port must never lose its port.
 */
public final class PortUseTest {

    @Test
    public void requestArrivingBetweenInUseCheckAndStopNeverLosesItsPort() throws Exception {
        final PortUse ports = new PortUse();
        final int port = 8082;
        final CountDownLatch probeEntered = new CountDownLatch(1);
        final CountDownLatch requestAcquired = new CountDownLatch(1);
        final AtomicInteger stopCalls = new AtomicInteger();

        Router.Probe probe = p -> {
            probeEntered.countDown();
            try {
                assertTrue("request thread must acquire before probe finishes",
                    requestAcquired.await(5, TimeUnit.SECONDS));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException(e);
            }
            return Router.Health.UP;
        };

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(port, probe, null, () -> {
                stopCalls.incrementAndGet();
                return true;
            }));

            assertTrue("stopper must pass initial IN_USE check and reach probe",
                probeEntered.await(5, TimeUnit.SECONDS));

            // Request arrives after stopIfIdle saw IN_USE == false, before stop-port runs.
            ports.acquire("chat:req-1", port);
            requestAcquired.countDown();

            boolean stopped = stopper.get(5, TimeUnit.SECONDS);
            assertFalse("stopIfIdle must abort when a request claimed the port before stop-port", stopped);
            assertEquals("stop-port must never be invoked for an in-use port", 0, stopCalls.get());
            assertTrue("request must still hold its port", ports.isInUse(port));
        } finally {
            ports.release("chat:req-1");
            pool.shutdownNow();
        }
    }

    @Test
    public void concurrentAcquireAndStopIfIdleNeverStopsWhileRequestHoldsPort() throws Exception {
        final PortUse ports = new PortUse();
        final int port = 8082;
        final int rounds = 200;
        final ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < rounds; i++) {
                final String jobKey = "chat:round-" + i;
                final CyclicBarrier start = new CyclicBarrier(2);
                final AtomicBoolean requestHolding = new AtomicBoolean(false);
                final AtomicBoolean stoppedWhileHeld = new AtomicBoolean(false);

                Future<Boolean> stopper = pool.submit(() -> {
                    start.await(5, TimeUnit.SECONDS);
                    return ports.stopIfIdle(port, p -> Router.Health.UP, null, () -> {
                        if (requestHolding.get()) stoppedWhileHeld.set(true);
                        return true;
                    });
                });

                Future<?> requester = pool.submit(() -> {
                    try {
                        start.await(5, TimeUnit.SECONDS);
                        ports.acquire(jobKey, port);
                        requestHolding.set(true);
                        Thread.yield();
                        requestHolding.set(false);
                        ports.release(jobKey);
                    } catch (Exception e) {
                        throw new RuntimeException(e);
                    }
                });

                stopper.get(5, TimeUnit.SECONDS);
                requester.get(5, TimeUnit.SECONDS);
                assertFalse("stop-port fired while request held port in round " + i, stoppedWhileHeld.get());
                assertFalse("port must be clean after round " + i, ports.isInUse(port));
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    public void idleUpPortIsStoppedOnce() {
        PortUse ports = new PortUse();
        AtomicInteger stopCalls = new AtomicInteger();
        boolean stopped = ports.stopIfIdle(8082, p -> Router.Health.UP, null, () -> {
            stopCalls.incrementAndGet();
            return true;
        });
        assertTrue(stopped);
        assertEquals(1, stopCalls.get());
    }

    @Test
    public void alreadyInUsePortSkipsProbeAndStop() {
        PortUse ports = new PortUse();
        ports.acquire("chat:active", 8082);
        AtomicInteger probeCalls = new AtomicInteger();
        AtomicInteger stopCalls = new AtomicInteger();
        boolean stopped = ports.stopIfIdle(8082, p -> {
            probeCalls.incrementAndGet();
            return Router.Health.UP;
        }, null, () -> {
            stopCalls.incrementAndGet();
            return true;
        });
        assertFalse(stopped);
        assertEquals(0, probeCalls.get());
        assertEquals(0, stopCalls.get());
        ports.release("chat:active");
    }

    @Test
    public void busyOnAnotherPortDoesNotBlockStoppingIdlePort() {
        PortUse ports = new PortUse();
        ports.acquire("chat:main", 8080);
        AtomicInteger stopCalls = new AtomicInteger();
        boolean stopped = ports.stopIfIdle(8082, p -> Router.Health.UP, null, () -> {
            stopCalls.incrementAndGet();
            return true;
        });
        assertTrue(stopped);
        assertEquals(1, stopCalls.get());
        assertTrue(ports.isInUse(8080));
        ports.release("chat:main");
    }

    @Test
    public void downPortCallsOnDownWithoutInvokingStop() {
        PortUse ports = new PortUse();
        AtomicInteger onDownCalls = new AtomicInteger();
        AtomicInteger stopCalls = new AtomicInteger();
        boolean stopped = ports.stopIfIdle(8082, p -> Router.Health.DOWN, onDownCalls::incrementAndGet, () -> {
            stopCalls.incrementAndGet();
            return true;
        });
        assertTrue(stopped);
        assertEquals(1, onDownCalls.get());
        assertEquals(0, stopCalls.get());
    }

    @Test
    public void busyOrLoadingProbeDoesNotStopPort() {
        PortUse ports = new PortUse();
        AtomicInteger stopCalls = new AtomicInteger();
        assertFalse(ports.stopIfIdle(8082, p -> Router.Health.BUSY, null, () -> {
            stopCalls.incrementAndGet();
            return true;
        }));
        assertFalse(ports.stopIfIdle(8082, p -> Router.Health.LOADING, null, () -> {
            stopCalls.incrementAndGet();
            return true;
        }));
        assertEquals(0, stopCalls.get());
    }

    @Test
    public void multipleRequestsOnSamePortKeepItBusyUntilAllRelease() {
        PortUse ports = new PortUse();
        ports.acquire("chat:1", 8082);
        ports.acquire("parallel:2", 8082);
        assertTrue(ports.isInUseByOther(8082, "chat:1"));
        ports.release("chat:1");
        assertTrue(ports.isInUse(8082));
        assertFalse(ports.isInUseByOther(8082, "parallel:2"));
        assertFalse(ports.stopIfIdle(8082, p -> Router.Health.UP, null, () -> true));
        ports.release("parallel:2");
        assertFalse(ports.isInUse(8082));
        assertTrue(ports.stopIfIdle(8082, p -> Router.Health.UP, null, () -> true));
    }

    @Test
    public void requestArrivingDuringDownProbeSkipsOnDownAndStop() throws Exception {
        final PortUse ports = new PortUse();
        final int port = 8082;
        final CountDownLatch probeEntered = new CountDownLatch(1);
        final CountDownLatch requestAcquired = new CountDownLatch(1);
        final AtomicInteger onDownCalls = new AtomicInteger();
        final AtomicInteger stopCalls = new AtomicInteger();

        Router.Probe probe = p -> {
            probeEntered.countDown();
            try {
                assertTrue(requestAcquired.await(5, TimeUnit.SECONDS));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException(e);
            }
            return Router.Health.DOWN;
        };

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(port, probe, onDownCalls::incrementAndGet, () -> {
                stopCalls.incrementAndGet();
                return true;
            }));
            assertTrue(probeEntered.await(5, TimeUnit.SECONDS));
            ports.acquire("chat:req-down", port);
            requestAcquired.countDown();

            assertFalse(stopper.get(5, TimeUnit.SECONDS));
            assertEquals(0, onDownCalls.get());
            assertEquals(0, stopCalls.get());
        } finally {
            ports.release("chat:req-down");
            pool.shutdownNow();
        }
    }
}
