package com.meridian.shell;

/**
 * Serializes one speed-test worker and invalidates a result after the UI or shell stops waiting.
 * Cancellation invalidates publication; `hardware/net-speed` disconnects the active HTTP request.
 * The worker slot remains occupied until cleanup finishes, preventing overlapping network tests.
 */
public final class SpeedRunGate {
    private long generation;
    private boolean busy;
    private boolean cancelled;

    /** Returns a run token, or -1 while an earlier worker is still active. */
    public synchronized long begin() {
        if (busy) return -1L;
        busy = true;
        cancelled = false;
        generation++;
        return generation;
    }

    public synchronized boolean isCurrent(long run) {
        return busy && !cancelled && run == generation;
    }

    /** Invalidates the current result once; the worker must still call finish(). */
    public synchronized boolean cancel() {
        if (!busy || cancelled) return false;
        cancelled = true;
        generation++;
        return true;
    }

    /** Frees the worker slot and says whether its result may still be published. */
    public synchronized boolean finish(long run) {
        boolean publish = busy && !cancelled && run == generation;
        busy = false;
        cancelled = false;
        return publish;
    }
}
