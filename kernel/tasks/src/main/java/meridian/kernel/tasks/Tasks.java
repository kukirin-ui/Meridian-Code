package meridian.kernel.tasks;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The thread pools of one process, with one owner: this class. Every pool is bounded: a fixed number of threads at once
 * and a bounded line of waiting tasks. A task that finds both full is refused with a clear reason instead of a new
 * thread. Threads are named "<pool>-<n>" and end after {@link #IDLE_SEC} idle seconds, so an idle pool holds none.
 *
 * Sizing: core = max with allowCoreThreadTimeOut, so a pool grows to its limit before tasks wait in line; with a
 * bounded queue a ThreadPoolExecutor otherwise adds threads past the core size only once the line is full (Java's
 * ThreadPoolExecutor documentation). Each pool counts its peak of busy threads, its longest line and its refusals,
 * so its size is read from use on the phone ({@link #stats()}), not guessed.
 *
 * The owner of a pool stops it when its own life ends (a Service's onDestroy, a screen's destroy, a server's close).
 */
public final class Tasks {
    /** an idle thread ends after this long */
    public static final long IDLE_SEC = 30;

    private static final Map<String, Pool> POOLS = new LinkedHashMap<>();

    private Tasks() { }

    /** the pool by this name for its one owner: made on first use with these limits; a pool that was stopped is made
     *  again. The owner stops it ({@link Pool#stop()}) when its own life ends. */
    public static synchronized Pool pool(String name, int threads, int waiting) {
        Pool p = POOLS.get(name);
        if (p == null || p.exec.isShutdown()) { p = new Pool(name, threads, waiting); POOLS.put(name, p); }
        return p;
    }

    /** the same pool for owners that come and go and may overlap (two screens of one app, the old one ending after the
     *  new one started): each take is one holder, and {@link Pool#release()} stops the pool only when the last holder
     *  lets go, so an ending owner never stops the pool a newer one is using */
    public static synchronized Pool take(String name, int threads, int waiting) {
        Pool p = pool(name, threads, waiting);
        p.holders++;
        return p;
    }

    /** every pool of this process: name -> its counts */
    public static synchronized Map<String, Object> stats() {
        Map<String, Object> o = new LinkedHashMap<>();
        for (Pool p : POOLS.values()) o.put(p.name, p.stats());
        return o;
    }

    /** One bounded pool. */
    public static final class Pool {
        public final String name;
        public final int threads, waiting;
        private final Exec exec;
        private int holders;   /* guarded by Tasks.class */
        private final AtomicInteger busy = new AtomicInteger(), peak = new AtomicInteger(), longestLine = new AtomicInteger(),
                refused = new AtomicInteger();

        Pool(String name, int threads, int waiting) {
            if (threads < 1) throw new IllegalArgumentException(name + ": threads >= 1");
            if (waiting < 1) throw new IllegalArgumentException(name + ": waiting >= 1");
            this.name = name; this.threads = threads; this.waiting = waiting;
            final AtomicInteger n = new AtomicInteger();
            ThreadFactory f = r -> { Thread t = new Thread(r, name + "-" + n.incrementAndGet()); t.setDaemon(true); return t; };
            exec = new Exec(this, f);
        }

        /** runs r on this pool; null when it was taken, else why not, in words for the owner (and nothing runs) */
        public String run(Runnable r) {
            try { exec.execute(r); return null; }
            catch (RejectedExecutionException e) { return e.getMessage(); }
        }

        /** the pool for code that takes an ExecutorService; a full pool throws RejectedExecutionException with the reason */
        public ExecutorService executor() { return exec; }

        /** threads now, busy now, peak busy, waiting now, longest line, refused, and the limits */
        public Map<String, Object> stats() {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("threads", (double) exec.getPoolSize()); o.put("busy", (double) busy.get()); o.put("peakBusy", (double) peak.get());
            o.put("waiting", (double) exec.getQueue().size()); o.put("longestLine", (double) longestLine.get());
            o.put("refused", (double) refused.get()); o.put("maxThreads", (double) threads); o.put("maxWaiting", (double) waiting);
            return o;
        }

        /** the owner's life ended: running tasks are interrupted; the tasks still waiting are not run and are given back,
         *  so the owner can tell whoever waits for them */
        public List<Runnable> stop() { return exec.shutdownNow(); }

        /** one holder from {@link Tasks#take} lets go; the last one stops the pool (what was waiting is dropped) */
        public void release() {
            synchronized (Tasks.class) {
                if (holders > 0) holders--;
                if (holders > 0) return;
            }
            exec.shutdownNow();
        }

        public boolean stopped() { return exec.isShutdown(); }
    }

    private static final class Exec extends ThreadPoolExecutor {
        private final Pool p;

        Exec(Pool p, ThreadFactory f) {
            super(p.threads, p.threads, IDLE_SEC, TimeUnit.SECONDS, new ArrayBlockingQueue<>(p.waiting), f, (r, e) -> {
                p.refused.incrementAndGet();
                throw new RejectedExecutionException(e.isShutdown() ? p.name + " has stopped"
                        : p.name + " is full: " + p.threads + " tasks running and " + p.waiting + " waiting. Try again when one ends.");
            });
            this.p = p;
            allowCoreThreadTimeOut(true);
        }

        @Override public void execute(Runnable r) {
            super.execute(r);
            int line = getQueue().size();
            p.longestLine.accumulateAndGet(line, Math::max);
        }

        @Override protected void beforeExecute(Thread t, Runnable r) {
            int b = p.busy.incrementAndGet();
            p.peak.accumulateAndGet(b, Math::max);
        }

        @Override protected void afterExecute(Runnable r, Throwable t) { p.busy.decrementAndGet(); }
    }
}
