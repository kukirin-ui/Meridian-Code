package com.meridian.shell;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * A process-local, non-blocking single-flight gate. The owner releases it when its uncancellable operation actually ends,
 * not when the caller's wait times out.
 */
final class SingleFlightGate {
    private final AtomicBoolean active = new AtomicBoolean(false);

    boolean tryAcquire() { return active.compareAndSet(false, true); }

    void release() { active.set(false); }

    boolean isActive() { return active.get(); }
}
