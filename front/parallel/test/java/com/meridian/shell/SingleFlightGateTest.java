package com.meridian.shell;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Plain-Java regression test for the non-cancellable DNS single-flight gate. */
public final class SingleFlightGateTest {
    public static void main(String[] args) throws Exception {
        SingleFlightGate gate = new SingleFlightGate();
        require(gate.tryAcquire(), "the idle gate should be acquired");
        require(!gate.tryAcquire(), "a second resolver must be refused while the first is alive");
        gate.release();
        require(gate.tryAcquire(), "the gate should reopen after the resolver actually finishes");
        gate.release();

        final int callers = 48;
        CountDownLatch ready = new CountDownLatch(callers);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch attempted = new CountDownLatch(callers);
        CountDownLatch done = new CountDownLatch(callers);
        AtomicInteger winners = new AtomicInteger();

        for (int i = 0; i < callers; i++) {
            Thread t = new Thread(() -> {
                ready.countDown();
                try {
                    start.await();
                    boolean acquired = gate.tryAcquire();
                    if (acquired) winners.incrementAndGet();
                    attempted.countDown();
                    if (acquired && !attempted.await(5, TimeUnit.SECONDS))
                        throw new AssertionError("all concurrent callers did not reach the gate");
                    if (acquired) gate.release();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(e);
                } finally {
                    done.countDown();
                }
            }, "dns-gate-test-" + i);
            t.start();
        }

        require(ready.await(5, TimeUnit.SECONDS), "callers did not become ready");
        start.countDown();
        require(done.await(10, TimeUnit.SECONDS), "concurrent callers did not finish");
        require(winners.get() == 1, "expected exactly one concurrent DNS owner, got " + winners.get());
        require(!gate.isActive(), "the gate must be released after its owner exits");
        require(gate.tryAcquire(), "the gate must be reusable after contention");
        gate.release();

        System.out.println("PASS SingleFlightGateTest (48 concurrent callers, one owner)");
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
