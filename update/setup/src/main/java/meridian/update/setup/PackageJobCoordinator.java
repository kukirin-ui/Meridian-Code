package meridian.update.setup;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/**
 * Serializes Setup package-management jobs so at most one runs at a time.
 * Subsequent requests are queued and start only after the active job completes (success or failure).
 * Cancellation of a queued job removes it; cancellation of the active job is left to the job itself,
 * which must still call finished() so the next can proceed.
 * The observable state never reports more than one job as executing.
 */
public final class PackageJobCoordinator {
    public static final class Job {
        public final String id;
        public final String label;
        final Runnable work;
        public volatile String state = "queued"; // queued, running, done, failed, cancelled
        public volatile String detail;

        Job(String id, String label, Runnable work) {
            this.id = id;
            this.label = label;
            this.work = work;
        }
    }

    private final ConcurrentLinkedQueue<Job> queue = new ConcurrentLinkedQueue<>();
    private final AtomicReference<Job> active = new AtomicReference<>();
    private final Consumer<Job> onStateChange; // optional notifier for UI

    public PackageJobCoordinator() { this(null); }
    public PackageJobCoordinator(Consumer<Job> onStateChange) { this.onStateChange = onStateChange; }

    /** Submit a package job. Returns the Job for tracking. Never starts more than one concurrently. */
    public synchronized Job submit(String id, String label, Runnable work) {
        Job j = new Job(id, label, work);
        queue.add(j);
        note(j);
        tryStartNext();
        return j;
    }

    /** Cancel a job. If queued, it is removed and marked cancelled. If running, marked cancelled (job must still finish). */
    public synchronized boolean cancel(Job j) {
        if (j == null) return false;
        if (j == active.get()) {
            j.state = "cancelled";
            note(j);
            return true;
        }
        if (queue.remove(j)) {
            j.state = "cancelled";
            note(j);
            return true;
        }
        return false;
    }

    /** Called by the job when it finishes (success or failure). Releases the coordinator. */
    public synchronized void finished(Job j, boolean success, String detail) {
        if (j == null || j != active.get()) return;
        j.state = success ? "done" : "failed";
        j.detail = detail;
        note(j);
        active.set(null);
        tryStartNext();
    }

    private void tryStartNext() {
        if (active.get() != null) return;
        Job next = queue.poll();
        if (next == null) return;
        active.set(next);
        next.state = "running";
        note(next);
        // Run on a background thread so submit returns immediately; the job itself calls finished.
        new Thread(() -> {
            try {
                next.work.run();
            } catch (Throwable t) {
                finished(next, false, t.getMessage());
            }
        }, "setup-package-" + next.id).start();
    }

    private void note(Job j) {
        if (onStateChange != null) try { onStateChange.accept(j); } catch (Throwable ignored) { }
    }

    /** Current active job, or null. */
    public Job active() { return active.get(); }

    /** Snapshot of queued jobs (not including active). */
    public List<Job> queued() { return new ArrayList<>(queue); }

    /** True if any package job is running or queued. */
    public boolean busy() { return active.get() != null || !queue.isEmpty(); }

    /** True if a job with this id is currently running or queued. */
    public synchronized boolean hasJob(String id) {
        if (id == null) return false;
        Job cur = active.get();
        if (cur != null && id.equals(cur.id)) return true;
        for (Job j : queue) if (id.equals(j.id)) return true;
        return false;
    }
}
