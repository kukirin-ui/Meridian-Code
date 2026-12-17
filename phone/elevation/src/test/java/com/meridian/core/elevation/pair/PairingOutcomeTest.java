package com.meridian.core.elevation.pair;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

/** JVM regression tests for cancellation/success ordering in PairingSession. */
public final class PairingOutcomeTest {
    @Test public void cancellationWinsBeforeSocketCompletion() {
        PairingOutcome outcome = new PairingOutcome();
        assertTrue(outcome.cancel());
        assertFalse(outcome.succeed());
        assertFalse(outcome.isPaired());
        assertTrue(outcome.isCancelled());
    }

    @Test public void completedSuccessCannotBeRewrittenByLaterCancellation() {
        PairingOutcome outcome = new PairingOutcome();
        assertTrue(outcome.succeed());
        assertFalse(outcome.cancel());
        assertTrue(outcome.isPaired());
        assertFalse(outcome.isCancelled());
    }

    @Test public void failureIsTerminalAndNeverBecomesSuccess() {
        PairingOutcome outcome = new PairingOutcome();
        assertTrue(outcome.fail());
        assertFalse(outcome.succeed());
        assertFalse(outcome.cancel());
        assertFalse(outcome.isPaired());
    }

    @Test public void cancellationAndSuccessRaceHasExactlyOneWinner() throws Exception {
        for (int i = 0; i < 500; i++) {
            PairingOutcome outcome = new PairingOutcome();
            CountDownLatch start = new CountDownLatch(1);
            AtomicBoolean cancelled = new AtomicBoolean();
            AtomicBoolean succeeded = new AtomicBoolean();
            Thread cancel = new Thread(() -> { await(start); cancelled.set(outcome.cancel()); });
            Thread success = new Thread(() -> { await(start); succeeded.set(outcome.succeed()); });
            cancel.start(); success.start(); start.countDown();
            cancel.join(); success.join();
            assertTrue("exactly one terminal transition wins", cancelled.get() ^ succeeded.get());
            assertTrue(outcome.isCancelled() ^ outcome.isPaired());
        }
    }

    private static void await(CountDownLatch latch) {
        try { latch.await(); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new AssertionError(e); }
    }
}
