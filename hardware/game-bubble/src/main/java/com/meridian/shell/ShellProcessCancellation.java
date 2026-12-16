package com.meridian.shell;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Owns at most one local shell process and terminates it when the requesting operation is cancelled. */
public final class ShellProcessCancellation {
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicReference<Process> active = new AtomicReference<Process>();

    public boolean isCancelled() {
        return cancelled.get();
    }

    public void track(Process process) throws InterruptedException {
        if (process == null) throw new IllegalArgumentException("process");
        if (cancelled.get()) {
            process.destroy();
            throw new InterruptedException("Shell operation cancelled");
        }
        if (!active.compareAndSet(null, process)) {
            process.destroy();
            throw new IllegalStateException("A shell process is already active");
        }
        if (cancelled.get()) {
            if (active.compareAndSet(process, null)) process.destroy();
            throw new InterruptedException("Shell operation cancelled");
        }
    }

    public void clear(Process process) {
        if (process != null) active.compareAndSet(process, null);
    }

    public void cancel() {
        cancelled.set(true);
        Process process = active.getAndSet(null);
        if (process != null) process.destroy();
    }
}
