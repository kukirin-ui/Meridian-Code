package meridian.core.work;

import java.util.HashSet;
import java.util.Set;

/**
 * Process-local cancellation state for Core work. A request may arrive before Termux emits the PID needed to signal its
 * process; keeping the request separately closes that race. All transitions are synchronized so a late cancel cannot
 * leave a stale marker after the job has finished.
 */
public final class TermuxCancellation {
    private static final Set<String> ACTIVE = new HashSet<>();
    private static final Set<String> REQUESTED = new HashSet<>();

    private TermuxCancellation() { }

    public static synchronized void begin(String key) {
        if (key == null || key.isEmpty()) return;
        REQUESTED.remove(key);
        ACTIVE.add(key);
    }

    /** Records cancellation only for a job whose lifecycle has begun and has not ended. */
    public static synchronized void cancel(String key) {
        if (key != null && ACTIVE.contains(key)) REQUESTED.add(key);
    }

    public static synchronized boolean requested(String key) {
        return key != null && REQUESTED.contains(key);
    }

    /** Ends the lifecycle and removes its cancellation marker. */
    public static synchronized void finish(String key) {
        if (key == null) return;
        ACTIVE.remove(key);
        REQUESTED.remove(key);
    }
}
