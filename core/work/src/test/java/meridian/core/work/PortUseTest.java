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
    @Test
    public void stoppingOnePortDoesNotBlockOtherPorts() throws Exception {
        final PortUse ports = new PortUse();
        final CountDownLatch stopEntered = new CountDownLatch(1);
        final CountDownLatch otherPortDone = new CountDownLatch(1);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(8081, p -> Router.Health.UP, null, () -> {
                stopEntered.countDown();
                try {
                    return otherPortDone.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }));

            assertTrue("stopper must enter stop-port", stopEntered.await(5, TimeUnit.SECONDS));

            Future<?> otherPortWork = pool.submit(() -> {
                assertFalse(ports.isInUse(8080));
                ports.acquire("chat:main", 8080);
                assertTrue(ports.isInUse(8080));
                assertTrue(ports.isInUseByOther(8080, "parallel:other"));
                ports.release("chat:main");
                assertFalse(ports.isInUse(8080));
            });

            otherPortWork.get(2, TimeUnit.SECONDS);
            otherPortDone.countDown();
            assertTrue("stopper must finish cleanly", stopper.get(5, TimeUnit.SECONDS));
            assertFalse(ports.isInUse(8081));
        } finally {
            otherPortDone.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    public void acquireOnStoppingPortWaitsUntilStopFinishes() throws Exception {
        final PortUse ports = new PortUse();
        final CountDownLatch stopEntered = new CountDownLatch(1);
        final CountDownLatch allowStopFinish = new CountDownLatch(1);
        final CountDownLatch acquireStarted = new CountDownLatch(1);
        final CountDownLatch acquired = new CountDownLatch(1);
        final AtomicBoolean stopFinished = new AtomicBoolean(false);
        final AtomicBoolean acquiredAfterStop = new AtomicBoolean(false);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(8081, p -> Router.Health.UP, null, () -> {
                stopEntered.countDown();
                try {
                    assertTrue(allowStopFinish.await(5, TimeUnit.SECONDS));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return false;
                }
                stopFinished.set(true);
                return true;
            }));

            assertTrue(stopEntered.await(5, TimeUnit.SECONDS));

            Future<?> requester = pool.submit(() -> {
                acquireStarted.countDown();
                ports.acquire("chat:req-2", 8081);
                acquiredAfterStop.set(stopFinished.get());
                acquired.countDown();
            });

            assertTrue(acquireStarted.await(5, TimeUnit.SECONDS));
            assertFalse("acquire must wait while stop-port is in progress",
                acquired.await(150, TimeUnit.MILLISECONDS));
            assertFalse("isInUse must not block or report true while stopping", ports.isInUse(8081));

            allowStopFinish.countDown();
            assertTrue(stopper.get(5, TimeUnit.SECONDS));
            requester.get(5, TimeUnit.SECONDS);
            assertTrue(acquired.await(5, TimeUnit.SECONDS));
            assertTrue("acquire must complete only after stop-port finished", acquiredAfterStop.get());
            assertTrue(ports.isInUse(8081));
        } finally {
            allowStopFinish.countDown();
            ports.release("chat:req-2");
            pool.shutdownNow();
        }
    }

    @Test
    public void concurrentStopOnSamePortSkipsDuplicateAndExceptionClearsStopping() throws Exception {
        final PortUse ports = new PortUse();
        final CountDownLatch stopEntered = new CountDownLatch(1);
        final CountDownLatch allowThrow = new CountDownLatch(1);
        final AtomicInteger duplicateProbes = new AtomicInteger();
        final AtomicInteger duplicateStops = new AtomicInteger();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(8081, p -> Router.Health.UP, null, () -> {
                stopEntered.countDown();
                try {
                    assertTrue(allowThrow.await(5, TimeUnit.SECONDS));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                throw new RuntimeException("boom");
            }));

            assertTrue(stopEntered.await(5, TimeUnit.SECONDS));

            Future<Boolean> secondStop = pool.submit(() -> ports.stopIfIdle(8081, p -> {
                duplicateProbes.incrementAndGet();
                return Router.Health.UP;
            }, null, () -> {
                duplicateStops.incrementAndGet();
                return true;
            }));
            assertFalse("second stopIfIdle on already-stopping port must return false",
                secondStop.get(2, TimeUnit.SECONDS));
            assertEquals(0, duplicateProbes.get());
            assertEquals(0, duplicateStops.get());

            allowThrow.countDown();
            try {
                stopper.get(5, TimeUnit.SECONDS);
            } catch (java.util.concurrent.ExecutionException expected) {
                assertEquals("boom", expected.getCause().getMessage());
            }

            // Stopping state must be cleared in finally so acquire does not deadlock.
            ports.acquire("chat:after-boom", 8081);
            assertTrue(ports.isInUse(8081));
        } finally {
            allowThrow.countDown();
            ports.release("chat:after-boom");
            pool.shutdownNow();
        }
    }

    @Test
    public void interruptedAcquireWhileStoppingDoesNotClaimPort() throws Exception {
        final PortUse ports = new PortUse();
        final CountDownLatch stopEntered = new CountDownLatch(1);
        final CountDownLatch allowStopFinish = new CountDownLatch(1);
        final CountDownLatch waiterEntered = new CountDownLatch(1);
        final AtomicBoolean acquireResult = new AtomicBoolean(true);
        final AtomicBoolean interruptPreserved = new AtomicBoolean(false);

        ExecutorService pool = Executors.newFixedThreadPool(1);
        try {
            Future<Boolean> stopper = pool.submit(() -> ports.stopIfIdle(8081, p -> Router.Health.UP, null, () -> {
                stopEntered.countDown();
                try {
                    return allowStopFinish.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }));

            assertTrue(stopEntered.await(5, TimeUnit.SECONDS));
            assertTrue(ports.isStopping(8081));

            Thread waiter = new Thread(() -> {
                waiterEntered.countDown();
                boolean ok = ports.acquire("chat:interrupted", 8081);
                acquireResult.set(ok);
                interruptPreserved.set(Thread.currentThread().isInterrupted());
            });
            waiter.start();
            assertTrue(waiterEntered.await(5, TimeUnit.SECONDS));
            // Give waiter a moment to enter wait() on the monitor.
            Thread.sleep(50);
            waiter.interrupt();
            waiter.join(2000);
            assertFalse("interrupted waiter must exit promptly", waiter.isAlive());
            assertFalse("interrupted acquire must return false", acquireResult.get());
            assertTrue("interrupt flag must be preserved", interruptPreserved.get());
            assertFalse("interrupted acquire must not claim port", ports.isInUse(8081));

            allowStopFinish.countDown();
            assertTrue(stopper.get(5, TimeUnit.SECONDS));
            assertFalse(ports.isStopping(8081));
            assertFalse(ports.isInUse(8081));
        } finally {
            allowStopFinish.countDown();
            ports.release("chat:interrupted");
            pool.shutdownNow();
        }
    }

}
