package meridian.bus.link;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Bounded lanes for bridge calls the page waits on. An unbounded pool (Executors.newCachedThreadPool) makes a new thread
 * for every call while the earlier ones are still blocked, so a slow Core grows threads without limit; a ThreadPoolExecutor
 * with a fixed maximum, a bounded queue and AbortPolicy turns the overflow into an answer instead
 * (https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html, "Queuing" and
 * "Rejected tasks").
 */
public final class BoundedCalls {
    private BoundedCalls() { }

    /** core threads, at most max, idle ones end after 30 s, queue places waiting, the rest rejected; daemon threads. */
    public static ThreadPoolExecutor lane(final String name, int core, int max, int queue) {
        ThreadPoolExecutor e = new ThreadPoolExecutor(core, max, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(queue),
                r -> { Thread t = new Thread(r, name); t.setDaemon(true); return t; }, new ThreadPoolExecutor.AbortPolicy());
        e.allowCoreThreadTimeOut(true);
        return e;
    }

    /**
     * Runs the call on the lane and waits up to ms: its answer; {@code busy} when the lane is full or the deadline passed
     * (the call is cancelled if it has not started, else it finishes on its own); {@code failed} when it threw.
     */
    public static <T> T call(ExecutorService lane, Callable<T> c, long ms, T busy, T failed) {
        Future<T> f;
        try { f = lane.submit(c); } catch (RejectedExecutionException full) { return busy; }
        try { return f.get(ms, TimeUnit.MILLISECONDS); }
        catch (TimeoutException late) { f.cancel(false); return busy; }
        catch (InterruptedException stop) { f.cancel(false); Thread.currentThread().interrupt(); return failed; }
        catch (ExecutionException threw) { return failed; }
    }

    /** Starts the job on the lane; false when the lane is full (the caller answers busy). */
    public static boolean start(ExecutorService lane, Runnable job) {
        try { lane.execute(job); return true; } catch (RejectedExecutionException full) { return false; }
    }
}
