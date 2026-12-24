package meridian.bus.link;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * One binding to a service, shared by every caller (CoreAsync's binding to Core's elevation service).
 *
 * <p>Android keeps a binding registered until unbindService, even when bindService answered false, and reconnects it by
 * itself after the service's process died (https://developer.android.com/develop/background-work/services/bound-services,
 * Context.bindService). So there is exactly one registration at a time: {@code bound} is true from the bind call until it is
 * released, a caller that finds it true waits for the connection instead of binding again, and the registration is released
 * when bindService says no, when the connection does not come within the wait, and when the binding died or the service
 * answered without a binder.
 *
 * @param <B> the binder type (android.os.IBinder on the phone)
 */
public final class BindGate<B> {
    /** The platform half: bind and unbind one fixed ServiceConnection, and whether a binder is still alive. */
    public interface Host<B> {
        /** Context.bindService with the one connection; false when Android refused it. */
        boolean bind();
        /** Context.unbindService with the same connection. */
        void unbind();
        /** IBinder.isBinderAlive. */
        boolean alive(B binder);
    }

    private final Host<B> host;
    private final long waitMs;
    private final AtomicBoolean bound = new AtomicBoolean();
    private volatile B binder;
    private volatile CountDownLatch ready = new CountDownLatch(1);

    public BindGate(Host<B> host, long waitMs) {
        this.host = host;
        this.waitMs = waitMs;
    }

    /** The live binder, binding (once, for every caller) and waiting up to waitMs when there is none; null when none came. */
    public B get() throws InterruptedException {
        B b = binder;
        if (b != null) {
            if (host.alive(b)) return b;
            lost(b);   /* died before onServiceDisconnected arrived: wait for Android's reconnect, not for the old latch */
        }
        CountDownLatch wait;
        boolean mine;
        synchronized (this) {
            mine = bound.compareAndSet(false, true);
            if (mine) ready = new CountDownLatch(1);
            wait = ready;
        }
        if (mine) {
            boolean ok;
            try { ok = host.bind(); } catch (RuntimeException e) { ok = false; }
            if (!ok) { release(wait, true); return null; }
        }
        if (!wait.await(waitMs, TimeUnit.MILLISECONDS)) release(wait, false);
        b = binder;
        return b != null && host.alive(b) ? b : null;
    }

    /** ServiceConnection.onServiceConnected. */
    public synchronized void connected(B b) {
        binder = b;
        ready.countDown();
    }

    /** ServiceConnection.onServiceDisconnected: the registration stays and Android reconnects it; callers wait for that. */
    public synchronized void disconnected() {
        binder = null;
        if (ready.getCount() == 0) ready = new CountDownLatch(1);
    }

    /* the same as disconnected(), for the dead binder b only (a newer one that connected meanwhile stays) */
    private synchronized void lost(B b) {
        if (binder == b) disconnected();
    }

    /** ServiceConnection.onBindingDied and onNullBinding: this registration will never deliver, so it is released. */
    public void died() { release(ready, true); }

    /* Releases the registration the caller waited on. A newer registration (another generation of ready) is left alone, and
       so is one that connected meanwhile unless it died (force). */
    private synchronized void release(CountDownLatch generation, boolean force) {
        if (generation != ready) return;
        B b = binder;
        if (!force && b != null && host.alive(b)) return;
        if (!bound.compareAndSet(true, false)) return;
        binder = null;
        try { host.unbind(); } catch (RuntimeException ignored) { java.util.logging.Logger.getLogger("bus.link").log(java.util.logging.Level.WARNING, "the binding was already released", ignored); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        generation.countDown();
    }
}
