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
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

/** The pool: reads never wait for a write, a connection serves one thread at a time, writes take turns, one lock order. */
public final class PoolTest {
    /** a connection that notes who uses it and fails if two threads use it at once */
    static final class Conn {
        final String id; final AtomicInteger inUse = new AtomicInteger(); final List<String> log = Collections.synchronizedList(new ArrayList<>());
        Conn(String id) { this.id = id; }
    }
    static final AtomicInteger CLASH = new AtomicInteger();
    static final Pool.Runner<Conn> RUN = new Pool.Runner<Conn>() {
        void use(Conn c, String sql) {
            if (c.inUse.incrementAndGet() != 1) CLASH.incrementAndGet();
            try { c.log.add(sql); } finally { c.inUse.decrementAndGet(); }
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
        /* the write holds the writer until the test lets it go; no clock is involved. Reads that waited for the writer
           would never end, and their get() would fail with a timeout; reads that do not wait all end while it is held */
        CountDownLatch writing = new CountDownLatch(1), release = new CountDownLatch(1);
        Future<?> heldWrite = ex.submit(() -> p.write(() -> { writing.countDown(); release.await(); return null; }));
        assertTrue("the write started", writing.await(10, TimeUnit.SECONDS));
        List<Future<?>> reads = new ArrayList<>();
        for (int i = 0; i < 30; i++) reads.add(ex.submit(() -> p.rows("SELECT 1")));
        for (Future<?> f : reads) f.get(10, TimeUnit.SECONDS);
        assertFalse("all 30 reads ended while the write still held the writer", heldWrite.isDone());
        release.countDown();
        heldWrite.get(10, TimeUnit.SECONDS);
        List<Future<?>> mixed = new ArrayList<>();
        for (int i = 0; i < 200; i++) { final int k = i; mixed.add(ex.submit(() -> k % 3 == 0 ? (Object) p.write(() -> { p.exec("UPDATE x"); return p.rows("SELECT 1"); }) : p.rows("SELECT 1"))); }
        for (Future<?> f : mixed) f.get(10, TimeUnit.SECONDS);
        ex.shutdown();
        assertEquals("no connection was used by two threads at once", 0, CLASH.get());
        assertTrue((Long) p.waits().get("calls") > 0);
    }

    /** a connection whose reads can be held inside the runner until the test lets them go */
    static final class Gate {
        final CountDownLatch inside = new CountDownLatch(1), release = new CountDownLatch(1);
    }

    @Test public void aReadWaitsForALentOutReaderInsteadOfFallingBackToTheWriter() throws Exception {
        /* one reader, and a write holding the writer: with every reader lent out the pool's queue is empty, and a read
           must wait for that reader (a read that took the writer instead would wait behind the write, or run on "w") */
        Gate gate = new Gate();
        Pool.Runner<Conn> run = new Pool.Runner<Conn>() {
            @Override public void exec(Conn c, String sql, Object... args) { }
            @Override public List<Map<String, Object>> rows(Conn c, String sql, Object... args) {
                if (sql.equals("SELECT held")) { gate.inside.countDown(); try { gate.release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
                return Collections.singletonList(Collections.singletonMap("on", (Object) c.id));
            }
        };
        Pool<Conn> p = new Pool<>("t6", 1, new Conn("w"), Arrays.asList(new Conn("r1")), run);
        ExecutorService ex = Executors.newFixedThreadPool(3);
        CountDownLatch writing = new CountDownLatch(1), letWriteGo = new CountDownLatch(1);
        Future<?> write = ex.submit(() -> p.write(() -> { writing.countDown(); letWriteGo.await(); return null; }));
        assertTrue(writing.await(10, TimeUnit.SECONDS));
        Future<Object> first = ex.submit(() -> p.rows("SELECT held").get(0).get("on"));
        assertTrue("the first read is inside the only reader", gate.inside.await(10, TimeUnit.SECONDS));
        AtomicReference<Thread> second = new AtomicReference<>();
        Future<Object> later = ex.submit(() -> { second.set(Thread.currentThread()); return p.rows("SELECT 1").get(0).get("on"); });
        /* the second read ends at once on the writer (the old behaviour: it would wait behind the write), or it parks in
           the reader queue (waiting for the lent-out reader), which is what the pool promises */
        while (!later.isDone() && (second.get() == null || second.get().getState() != Thread.State.TIMED_WAITING)) Thread.onSpinWait();
        assertFalse("the second read waits for the reader and does not take the writer", later.isDone());
        gate.release.countDown();
        assertEquals("r1", first.get(10, TimeUnit.SECONDS));
        assertEquals("r1", later.get(10, TimeUnit.SECONDS));
        letWriteGo.countDown();
        write.get(10, TimeUnit.SECONDS);
        ex.shutdown();
    }

    @Test public void readersFollowTheCpusWithinTheirLimits() {
        assertEquals("a 2-core phone still gets the framework's 3", 3, Pool.readerCount(2));
        assertEquals(3, Pool.readerCount(6));
        assertEquals("an 8-core phone: half of the cores", 4, Pool.readerCount(8));
        assertEquals(5, Pool.readerCount(10));
        assertEquals("no more than 6 however many cores", 6, Pool.readerCount(64));
        assertEquals("a nonsense count still gives the least", Pool.MIN_READERS, Pool.readerCount(0));
        assertEquals(Pool.MIN_READERS, Pool.readerCount(-4));
        for (int cpus = 2; cpus <= 64; cpus++) assertTrue(Pool.readerCount(cpus) >= Pool.readerCount(cpus - 1));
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
        CountDownLatch in = new CountDownLatch(1), release = new CountDownLatch(1);
        Future<?> hold = ex.submit(() -> p.write(() -> { in.countDown(); release.await(); return null; }));
        assertTrue(in.await(10, TimeUnit.SECONDS));
        AtomicReference<Thread> waiter = new AtomicReference<>();
        Future<?> waiting = ex.submit(() -> { waiter.set(Thread.currentThread()); p.exec("UPDATE x"); return null; });
        /* only once the second call is parked on the writer's lock does the slow part start: it then waits at least
           SLOW_MS + 20 ms however busy the machine is (a sleep never ends early) */
        while (waiter.get() == null || (waiter.get().getState() != Thread.State.WAITING && waiter.get().getState() != Thread.State.TIMED_WAITING)) Thread.sleep(1);
        Thread.sleep(Pool.SLOW_MS + 20);
        release.countDown();
        waiting.get(10, TimeUnit.SECONDS);
        hold.get(10, TimeUnit.SECONDS);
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
