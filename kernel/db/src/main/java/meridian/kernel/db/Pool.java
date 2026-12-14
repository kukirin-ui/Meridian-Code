package meridian.kernel.db;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

/**
 * One database file used by many threads at once (2026-12-13): one writer connection and a few reader connections, so a
 * read never waits for a write and one slow job never stops the others. SQLite in WAL mode lets readers and one writer
 * work at the same time; writes take turns. The phone's bundled SQLite connections are not thread-safe, so a connection
 * belongs to one thread at a time: the writer behind a fair lock, each reader borrowed from a queue and given back.
 *
 * Rules:
 * - exec (any statement that may change something) runs on the writer, under its lock.
 * - rows runs on a reader when it only reads (SELECT, WITH ... SELECT, PRAGMA quick_check/integrity_check/table_info),
 *   except while this thread holds the writer (inside write or tx): then on the writer, so it sees its own changes.
 * - write(work) holds the writer for a group of statements that read and then change (no transaction);
 *   tx(work) does the same inside BEGIN IMMEDIATE .. COMMIT.
 * - Waiting is measured: every wait longer than SLOW_MS is counted, with the longest, per database (waits()).
 * - Lock order between databases (Core's four): rank(); taking a lower rank while holding a higher one is refused, so two
 *   databases can never wait on each other.
 *
 * C is the connection type (androidx SQLiteConnection on the phone, a test double in the JVM tests).
 */
public final class Pool<C> {
    /** how a connection runs one statement */
    public interface Runner<C> {
        void exec(C c, String sql, Object... args);
        List<Map<String, Object>> rows(C c, String sql, Object... args);
    }

    public static final long SLOW_MS = 50, LOCK_LIMIT_MS = 10_000;

    /** fewest and most reader connections per database file */
    public static final int MIN_READERS = 3, MAX_READERS = 6;

    /**
     * How many reader connections one file gets on a phone with this many CPUs: half of them, never fewer than 3 (the
     * Android framework's own WAL pool is 4 connections, one primary and 3 more: SQLiteGlobal.getWALConnectionPoolSize,
     * resource db_connection_pool_size 4) and never more than 6. More readers than cores only queue on the CPU, and each
     * connection may hold up to 2000 KiB of page cache (SQLite's default cache_size -2000), four files over.
     */
    public static int readerCount(int cpus) { return Math.max(MIN_READERS, Math.min(MAX_READERS, cpus / 2)); }

    private final String name;
    private final int rank;
    private final C writer;
    private final BlockingQueue<C> readers;
    /** whether any reader connection was given at all; the queue itself is empty whenever every reader is lent out */
    private final boolean hasReaders;
    private final Runner<C> run;
    private final ReentrantLock wlock = new ReentrantLock(true);
    private final AtomicLong slow = new AtomicLong(), longest = new AtomicLong(), total = new AtomicLong();

    /** how many writers of each rank this thread holds (to keep one lock order) */
    private static final ThreadLocal<int[]> HELD = ThreadLocal.withInitial(() -> new int[16]);
    private static final Map<String, Pool<?>> ALL = new ConcurrentHashMap<>();

    /**
     * name: the database's name (knowledge, learning, fixes, ledger); rank: its place in the lock order (lower first);
     * readers: the reader connections (may be empty: then every statement uses the writer).
     */
    public Pool(String name, int rank, C writer, List<C> readers, Runner<C> run) {
        this.name = name; this.rank = rank; this.writer = writer; this.run = run;
        this.hasReaders = !readers.isEmpty();
        this.readers = new ArrayBlockingQueue<>(Math.max(1, readers.size()));
        this.readers.addAll(readers);
        ALL.put(name, this);
    }

    public String name() { return name; }
    public int rank() { return rank; }

    /** a statement that may change something: on the writer */
    public void exec(String sql, Object... args) {
        write(() -> { run.exec(writer, sql, args); return null; });
    }

    /** a query: on a reader when it only reads and this thread holds no writer of this database; else on the writer */
    public List<Map<String, Object>> rows(String sql, Object... args) {
        /* hasReaders, not readers.isEmpty(): the queue is empty while every reader is lent out, and a read that then went to
           the writer would wait behind a long write (a check-then-act race on the queue). A reader that is lent out is
           waited for in poll below, with the limit. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/BlockingQueue.html */
        if (wlock.isHeldByCurrentThread() || !hasReaders || !readOnly(sql)) {
            List<List<Map<String, Object>>> out = new ArrayList<>(1);
            write(() -> { out.add(run.rows(writer, sql, args)); return null; });
            return out.get(0);
        }
        long t0 = System.nanoTime();
        C c;
        try { c = readers.poll(LOCK_LIMIT_MS, TimeUnit.MILLISECONDS); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException(name + ": interrupted while waiting for a reader"); }
        waited(t0);
        if (c == null) throw new IllegalStateException(name + ": no reader free for " + LOCK_LIMIT_MS + " ms");
        try { return run.rows(c, sql, args); } finally { readers.offer(c); }
    }

    /** a group of statements that read and then change, with the writer held throughout (no transaction) */
    public <T> T write(Callable<T> work) {
        take();
        try { return work.call(); }
        catch (RuntimeException e) { throw e; }
        catch (Exception e) { throw new IllegalStateException(e); }
        finally { give(); }
    }

    /** statements that belong together: all of them or none */
    public <T> T tx(Callable<T> work) throws Exception {
        take();
        try {
            run.exec(writer, "BEGIN IMMEDIATE");
            try { T r = work.call(); run.exec(writer, "COMMIT"); return r; }
            catch (Exception e) { try { run.exec(writer, "ROLLBACK"); } catch (Throwable ignored) { java.util.logging.Logger.getLogger("kernel.db").log(java.util.logging.Level.WARNING, "the rollback did not run", ignored); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ } throw e; }
        } finally { give(); }
    }

    /** does this thread hold the writer now */
    public boolean writing() { return wlock.isHeldByCurrentThread(); }

    private void take() {
        int[] held = HELD.get();
        if (!wlock.isHeldByCurrentThread())
            for (int r = rank + 1; r < held.length; r++)
                if (held[r] > 0) throw new IllegalStateException(name + " (rank " + rank + ") asked for while a database of rank " + r + " is held: lock order");
        long t0 = System.nanoTime();
        boolean got;
        try { got = wlock.tryLock(LOCK_LIMIT_MS, TimeUnit.MILLISECONDS); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException(name + ": interrupted while waiting to write"); }
        waited(t0);
        if (!got) throw new IllegalStateException(name + ": the writer was busy for " + LOCK_LIMIT_MS + " ms");
        if (wlock.getHoldCount() == 1 && rank >= 0 && rank < held.length) held[rank]++;
    }

    private void give() {
        int[] held = HELD.get();
        if (wlock.getHoldCount() == 1 && rank >= 0 && rank < held.length) held[rank]--;
        wlock.unlock();
    }

    private void waited(long t0) {
        long ms = (System.nanoTime() - t0) / 1_000_000;
        total.incrementAndGet();
        if (ms >= SLOW_MS) { slow.incrementAndGet(); longest.accumulateAndGet(ms, Math::max); }
    }

    /** this database's waits: {name, calls, slow (over SLOW_MS), longestMs} */
    public Map<String, Object> waits() {
        Map<String, Object> o = new java.util.LinkedHashMap<>();
        o.put("name", name); o.put("calls", total.get()); o.put("slow", slow.get()); o.put("longestMs", longest.get());
        return o;
    }

    /** every pool's waits, in rank order */
    public static List<Map<String, Object>> allWaits() {
        List<Pool<?>> ps = new ArrayList<>(ALL.values());
        ps.sort((a, b) -> Integer.compare(a.rank, b.rank));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Pool<?> p : ps) out.add(p.waits());
        return out;
    }

    /** a statement that only reads: SELECT, WITH (without a writing word), or a read-only PRAGMA */
    public static boolean readOnly(String sql) {
        String s = sql == null ? "" : sql.trim().toUpperCase(Locale.ROOT);
        if (s.startsWith("SELECT")) return true;
        if (s.startsWith("WITH")) return !s.matches("(?s).*\\b(INSERT|UPDATE|DELETE|REPLACE)\\b.*");
        return s.startsWith("PRAGMA QUICK_CHECK") || s.startsWith("PRAGMA INTEGRITY_CHECK") || s.startsWith("PRAGMA TABLE_INFO");
    }
}
