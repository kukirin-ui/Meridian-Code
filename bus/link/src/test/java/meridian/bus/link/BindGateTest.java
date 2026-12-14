package meridian.bus.link;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import org.junit.Test;

public class BindGateTest {
    /** A stand-in for Context.bindService: answers with {@code accept}, then runs {@code onBind} (the platform's callback). */
    static final class FakeHost implements BindGate.Host<Object> {
        final AtomicInteger binds = new AtomicInteger(), unbinds = new AtomicInteger();
        volatile boolean accept = true, alive = true;
        volatile Object dead;
        volatile Consumer<BindGate<Object>> onBind = g -> { };
        BindGate<Object> gate;
        public boolean bind() { binds.incrementAndGet(); if (accept) onBind.accept(gate); return accept; }
        public void unbind() { unbinds.incrementAndGet(); }
        public boolean alive(Object b) { return alive && b != dead; }
    }

    static BindGate<Object> gate(FakeHost h, long ms) { BindGate<Object> g = new BindGate<>(h, ms); h.gate = g; return g; }

    @Test public void aRefusedBindIsUnboundAtOnceAndTriedAgainNextTime() throws Exception {
        FakeHost h = new FakeHost(); h.accept = false;
        BindGate<Object> g = gate(h, 200);
        assertNull(g.get());
        assertEquals(1, h.unbinds.get());
        assertNull(g.get());
        assertEquals(2, h.binds.get());
        assertEquals(2, h.unbinds.get());
    }

    @Test public void aConnectionThatNeverComesIsUnboundAfterTheWait() throws Exception {
        FakeHost h = new FakeHost();
        BindGate<Object> g = gate(h, 50);
        long t0 = System.nanoTime();
        assertNull(g.get());
        assertEquals(1, h.binds.get());
        assertEquals(1, h.unbinds.get());
        assertEquals(true, System.nanoTime() - t0 >= TimeUnit.MILLISECONDS.toNanos(50));
    }

    @Test public void aConnectedBinderIsKeptAndNotBoundAgain() throws Exception {
        FakeHost h = new FakeHost(); Object b = new Object();
        h.onBind = g -> g.connected(b);
        BindGate<Object> g = gate(h, 200);
        assertSame(b, g.get());
        assertSame(b, g.get());
        assertEquals(1, h.binds.get());
        assertEquals(0, h.unbinds.get());
    }

    @Test public void callersAtTheSameTimeShareOneBinding() throws Exception {
        FakeHost h = new FakeHost(); Object b = new Object();
        CountDownLatch go = new CountDownLatch(1);
        h.onBind = g -> new Thread(() -> { try { go.await(); } catch (InterruptedException e) { return; } g.connected(b); }).start();
        BindGate<Object> g = gate(h, 2000);
        ExecutorService ex = Executors.newFixedThreadPool(6);
        try {
            List<Future<Object>> f = new ArrayList<>();
            for (int i = 0; i < 6; i++) f.add(ex.submit(g::get));
            Thread.sleep(100);
            go.countDown();
            for (Future<Object> x : f) assertSame(b, x.get(3, TimeUnit.SECONDS));
        } finally { ex.shutdownNow(); }
        assertEquals(1, h.binds.get());
        assertEquals(0, h.unbinds.get());
    }

    @Test public void aDisconnectKeepsTheRegistrationAndTheReconnectIsUsed() throws Exception {
        FakeHost h = new FakeHost(); Object b1 = new Object(), b2 = new Object();
        h.onBind = g -> g.connected(b1);
        BindGate<Object> g = gate(h, 200);
        assertSame(b1, g.get());
        g.disconnected();
        new Thread(() -> { try { Thread.sleep(50); } catch (InterruptedException e) { return; } g.connected(b2); }).start();
        assertSame(b2, g.get());
        assertEquals(1, h.binds.get());
        assertEquals(0, h.unbinds.get());
    }

    @Test public void aDeadBindingIsReleasedAndTheNextCallBindsAgain() throws Exception {
        FakeHost h = new FakeHost(); Object b = new Object();
        h.onBind = g -> g.connected(b);
        BindGate<Object> g = gate(h, 200);
        assertSame(b, g.get());
        g.died();
        assertEquals(1, h.unbinds.get());
        g.died();
        assertEquals(1, h.unbinds.get());
        assertSame(b, g.get());
        assertEquals(2, h.binds.get());
    }

    @Test public void aBinderThatDiedIsNotHandedOut() throws Exception {
        FakeHost h = new FakeHost(); Object b = new Object();
        h.onBind = g -> g.connected(b);
        BindGate<Object> g = gate(h, 50);
        assertSame(b, g.get());
        h.alive = false;
        assertNull(g.get());
    }

    /* L7: the binder died and onServiceDisconnected has not arrived yet: a caller waits for Android's reconnect and gets
       the new binder, instead of returning at once on the old connection's latch */
    @Test public void aBinderThatDiedBeforeTheDisconnectWaitsForTheReconnect() throws Exception {
        Object b1 = new Object(), b2 = new Object();
        FakeHost h = new FakeHost();
        h.dead = b1;
        h.onBind = g -> g.connected(b1);
        BindGate<Object> g = gate(h, 1000);
        assertNull(g.get());   // b1 is already dead when it arrives: not handed out
        new Thread(() -> { try { Thread.sleep(50); } catch (InterruptedException e) { return; } g.connected(b2); }).start();
        assertSame(b2, g.get());
        assertEquals(1, h.binds.get());
    }
}
