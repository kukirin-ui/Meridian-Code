package meridian.kernel.db;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

/** The pool: reads never wait for a write, a connection serves one thread at a time, writes take turns, one lock order. */
public final class PoolTest {
    /** a connection that notes who uses it and fails if two threads use it at once */
    static final class Conn {
        final String id; final AtomicInteger inUse = new AtomicInteger(); final List<String> log = Collections.synchronizedList(new ArrayList<>());
        volatile long holdMs;
        Conn(String id) { this.id = id; }
    }
    static final AtomicInteger CLASH = new AtomicInteger();
    static final Pool.Runner<Conn> RUN = new Pool.Runner<Conn>() {
        void use(Conn c, String sql) {
            if (c.inUse.incrementAndGet() != 1) CLASH.incrementAndGet();
            try { c.log.add(sql); if (c.holdMs > 0) Thread.sleep(c.holdMs); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            finally { c.inUse.decrementAndGet(); }
        }
        @Override public void exec(Conn c, String sql, Object... args) { use(c, sql); }
        @Override public List<Map<String, Object>> rows(Conn c, String sql, Object... args) { use(c, sql); return Collections.singletonList(Collections.singletonMap("on", (Object) c.id)); }
    };

    static Pool<Conn> pool(String name, int rank, Conn w, Conn... r) { return new Pool<>(name, rank, w, Arrays.asList(r), RUN); }

    @Test public void readsGoToReadersWritesToTheWriterAndAThreadInsideAWriteSeesItsOwnWork() {
        Conn w = new Conn("w"), r1 = new Conn("r1");
        Pool<Conn> p = pool("t1", 1, w, r1);
        assertEquals("r1", p.rows("SELECT 1").get(0).get("on"));
        assertEquals("w", p.rows("INSERT INTO x VALUES (1) RETURNING 1").get(0).get("on"));
        p.write(() -> { assertEquals("w", p.rows("SELECT 1").get(0).get("on")); return null; });
        p.exec("UPDATE x SET a=1");
        assertTrue(w.log.contains("UPDATE x SET a=1"));
        assertTrue(Pool.readOnly("  select a from b") && Pool.readOnly("WITH t AS (SELECT 1) SELECT * FROM t") && Pool.readOnly("PRAGMA quick_check"));
        assertFalse(Pool.readOnly("WITH t AS (SELECT 1) DELETE FROM x") || Pool.readOnly("PRAGMA journal_mode=WAL") || Pool.readOnly("VACUUM"));
    }

    @Test public void aLongWriteDoesNotStopReadsAndNoConnectionIsSharedByTwoThreads() throws Exception {
        CLASH.set(0);
        Conn w = new Conn("w"), r1 = new Conn("r1"), r2 = new Conn("r2"), r3 = new Conn("r3");
        Pool<Conn> p = pool("t2", 1, w, r1, r2, r3);
        ExecutorService ex = Executors.newFixedThreadPool(8);
        /* the baseline: the same 30 reads with the writer free, on this machine under its load now */
        long baseMs = timeReads(ex, p);
        /* a write held ten times that long (at least 600 ms): every read must end while it still holds the writer */
        final long holdMs = Math.max(600, baseMs * 10 + 200);
        CountDownLatch writing = new CountDownLatch(1);
        Future<?> slowWrite = ex.submit(() -> p.write(() -> { writing.countDown(); Thread.sleep(holdMs); return null; }));
        writing.await();
        long readMs = timeReads(ex, p);
        assertFalse("30 reads took " + readMs + " ms (" + baseMs + " ms with the writer free) and waited for a " + holdMs
                + " ms write", slowWrite.isDone());
        slowWrite.get(holdMs + 5000, TimeUnit.MILLISECONDS);
        List<Future<?>> mixed = new ArrayList<>();
        for (int i = 0; i < 200; i++) { final int k = i; mixed.add(ex.submit(() -> k % 3 == 0 ? (Object) p.write(() -> { p.exec("UPDATE x"); return p.rows("SELECT 1"); }) : p.rows("SELECT 1"))); }
        for (Future<?> f : mixed) f.get(10, TimeUnit.SECONDS);
        ex.shutdown();
        assertEquals("no connection was used by two threads at once", 0, CLASH.get());
        assertTrue((Long) p.waits().get("calls") > 0);
    }

    private static long timeReads(ExecutorService ex, Pool<Conn> p) throws Exception {
        long t0 = System.nanoTime();
        List<Future<?>> reads = new ArrayList<>();
        for (int i = 0; i < 30; i++) reads.add(ex.submit(() -> p.rows("SELECT 1")));
        for (Future<?> f : reads) f.get(5, TimeUnit.SECONDS);
        return (System.nanoTime() - t0) / 1_000_000;
    }

    @Test public void theLockOrderIsKeptAcrossDatabases() {
        Pool<Conn> learning = pool("learning", 1, new Conn("l")), knowledge = pool("knowledge", 2, new Conn("k")), ledger = pool("ledger", 3, new Conn("g"));
        /* learning -> knowledge -> ledger: allowed, and the same again inside */
        learning.write(() -> knowledge.write(() -> ledger.write(() -> knowledge.write(() -> 1))));
        /* ledger first, then knowledge: refused at once, never a wait on each other */
        try { ledger.write(() -> knowledge.write(() -> 1)); fail(); }
        catch (IllegalStateException e) { assertTrue(e.getMessage(), e.getMessage().contains("lock order")); }
        /* after the refusal nothing stays held: the order starts again from nothing */
        knowledge.write(() -> ledger.write(() -> 1));
    }

    @Test public void slowWaitsAreCountedForHealth() throws Exception {
        Conn w = new Conn("w");
        Pool<Conn> p = pool("t4", 1, w);
        ExecutorService ex = Executors.newFixedThreadPool(2);
        CountDownLatch in = new CountDownLatch(1);
        Future<?> hold = ex.submit(() -> p.write(() -> { in.countDown(); Thread.sleep(150); return null; }));
        in.await();
        ex.submit(() -> p.exec("UPDATE x")).get(5, TimeUnit.SECONDS);
        hold.get();
        ex.shutdown();
        Map<String, Object> wt = p.waits();
        assertTrue(wt.toString(), (Long) wt.get("slow") >= 1 && (Long) wt.get("longestMs") >= Pool.SLOW_MS);
        assertTrue(Pool.allWaits().stream().anyMatch(m -> "t4".equals(m.get("name"))));
    }

    @Test public void aTransactionCommitsOrRollsBackOnTheWriter() throws Exception {
        Conn w = new Conn("w");
        Pool<Conn> p = pool("t5", 1, w, new Conn("r"));
        p.tx(() -> { p.exec("INSERT a"); return null; });
        try { p.tx(() -> { p.exec("INSERT b"); throw new Exception("no"); }); fail(); } catch (Exception expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        assertEquals(Arrays.asList("BEGIN IMMEDIATE", "INSERT a", "COMMIT", "BEGIN IMMEDIATE", "INSERT b", "ROLLBACK"), w.log);
    }
}
