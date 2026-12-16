package com.meridian.shell;

import java.net.HttpURLConnection;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Owns cancellation and the currently active connection for one speed-test run. */
public final class SpeedTestCancellation {
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicReference<HttpURLConnection> active = new AtomicReference<HttpURLConnection>();

    public boolean isCancelled() {
        return cancelled.get();
    }

    /** Registers the connection, closing it immediately if cancellation won the race. */
    public void track(HttpURLConnection connection) throws InterruptedException {
        if (connection == null) throw new IllegalArgumentException("connection");
        if (cancelled.get()) {
            connection.disconnect();
            throw new InterruptedException("Speed test cancelled");
        }
        if (!active.compareAndSet(null, connection)) {
            connection.disconnect();
            throw new IllegalStateException("A speed-test connection is already active");
        }
        if (cancelled.get()) {
            if (active.compareAndSet(connection, null)) connection.disconnect();
            throw new InterruptedException("Speed test cancelled");
        }
    }

    public void clear(HttpURLConnection connection) {
        if (connection != null) active.compareAndSet(connection, null);
    }

    public void check() throws InterruptedException {
        if (cancelled.get() || Thread.currentThread().isInterrupted()) {
            throw new InterruptedException("Speed test cancelled");
        }
    }

    /** Disconnects the active socket; interrupting the worker alone is not sufficient. */
    public void cancel() {
        cancelled.set(true);
        HttpURLConnection connection = active.getAndSet(null);
        if (connection != null) connection.disconnect();
    }
}
