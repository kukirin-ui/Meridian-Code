package meridian.core.work;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Cancellation can precede Termux's PID notification; lifecycle cleanup must also prevent stale requests. */
public final class TermuxCancellationTest {
    @Test public void cancellationBeforePidIsRememberedUntilJobEnds() {
        String key = "chat:before-pid";
        TermuxCancellation.begin(key);
        TermuxCancellation.cancel(key);
        assertTrue(TermuxCancellation.requested(key));
        TermuxCancellation.finish(key);
        assertFalse(TermuxCancellation.requested(key));
    }

    @Test public void cancellationAfterFinishCannotLeaveStaleMarker() {
        String key = "chat:finished";
        TermuxCancellation.begin(key);
        TermuxCancellation.finish(key);
        TermuxCancellation.cancel(key);
        assertFalse(TermuxCancellation.requested(key));
    }

    @Test public void aNewJobWithSameKeyStartsClean() {
        String key = "chat:reused";
        TermuxCancellation.begin(key);
        TermuxCancellation.cancel(key);
        TermuxCancellation.finish(key);
        TermuxCancellation.begin(key);
        assertFalse(TermuxCancellation.requested(key));
        TermuxCancellation.finish(key);
    }
}
