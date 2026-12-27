package com.meridian.core.work;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import android.os.SystemClock;
import android.util.Log;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import meridian.bus.ports.AskDesk;
import meridian.bus.ports.PortRules;

/**
 * The engines of an app that is closed: Core binds the app's EngineService (front/shell), which starts its engine page without
 * a screen, holds it while an ask needs it and KEEP_MS longer, so the next question finds it warm, and then lets go: Android ends
 * the app's process by itself. BIND_IMPORTANT: the app is as needed as Core, which works in the foreground meanwhile.
 */
public final class EngineHost implements AskDesk.Host {
    private static final String TAG = "MeridianEngines", SERVICE = "com.meridian.shell.EngineService";
    /** front/shell EngineService.ALIVE: int which page answers, String why none can */
    private static final int ALIVE = IBinder.FIRST_CALL_TRANSACTION;
    static final long KEEP_MS = 60_000, CONNECT_MS = 6_000, LOOK_MS = 2_000;

    private static final class Held implements ServiceConnection {
        final CountDownLatch there = new CountDownLatch(1);
        volatile IBinder binder; volatile boolean ended; volatile String why = "";
        int uses, first = -1, last = -1; long looked;
        public void onServiceConnected(ComponentName n, IBinder b) { binder = b; there.countDown(); }
        public void onServiceDisconnected(ComponentName n) { ended = true; there.countDown(); }
        public void onBindingDied(ComponentName n) { ended = true; there.countDown(); }
        public void onNullBinding(ComponentName n) { ended = true; there.countDown(); }
        /** the page that answers now; the first look is the one the others are compared with */
        void look() {
            IBinder b = binder; if (b == null) return;
            looked = SystemClock.elapsedRealtime();
            Parcel in = Parcel.obtain(), out = Parcel.obtain();
            try { if (b.transact(ALIVE, in, out, 0)) { out.readException(); last = out.readInt(); if (first < 0) first = last; String w = out.readString(); why = w == null ? "" : w; } }
            catch (android.os.RemoteException | RuntimeException e) { ended = true; }
            finally { in.recycle(); out.recycle(); }
        }
    }
    private final Context ctx;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, Held> held = new HashMap<>();

    private static volatile EngineHost me;
    public EngineHost(Context c) { ctx = c.getApplicationContext(); me = this; }
    /** its engines are used now by an ask of another app */
    static boolean busy(String app) { EngineHost h = me; if (h == null) return false; synchronized (h) { Held x = h.held.get(app); return x != null && x.uses > 0; } }

    @Override public synchronized boolean join(String app) {
        Held h = held.get(app); if (h == null) return false;
        h.look();
        if (h.ended || h.last != h.first || !h.why.isEmpty()) { if (h.uses == 0) let(app, h); return false; }
        h.uses++; return true;
    }

    @Override public String open(String app) {
        String pkg = PortRules.pkgOf(app); if (pkg == null) return "";
        Held h = new Held();
        synchronized (this) {
            Held old = held.get(app); if (old != null) let(app, old);   /* one whose page was gone */
            try { if (!ctx.bindService(new Intent().setClassName(pkg, SERVICE), h, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT)) { unbind(h); return "Its engines cannot start without its screen: it is not installed, or older than Core."; } }
            catch (SecurityException e) { Log.w(TAG, "Android refused the engines of " + app, e); return "Android did not let Core start its engines."; }
            h.uses = 1; held.put(app, h);
        }
        try { if (Looper.myLooper() != Looper.getMainLooper() && !h.there.await(CONNECT_MS, TimeUnit.MILLISECONDS)) Log.w(TAG, app + " is slow to start its engines"); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        synchronized (this) {
            h.look();
            if (h.why.isEmpty() && !h.ended) return null;
            String why = h.why.isEmpty() ? "Its engines did not start." : h.why;
            let(app, h); return why;
        }
    }

    @Override public synchronized boolean lost(String app) {
        Held h = held.get(app); if (h == null) return true;
        if (!h.ended && SystemClock.elapsedRealtime() - h.looked > LOOK_MS) h.look();
        return h.ended || h.last != h.first;
    }

    @Override public synchronized void done(String app) {
        final Held h = held.get(app); if (h == null || --h.uses > 0) return;
        if (h.ended || h.last != h.first) { let(app, h); return; }
        final long at = h.looked = SystemClock.elapsedRealtime();
        ui.postDelayed(() -> { synchronized (EngineHost.this) { if (held.get(app) == h && h.uses <= 0 && h.looked == at) let(app, h); } }, KEEP_MS);
    }

    private void let(String app, Held h) { if (held.get(app) == h) held.remove(app); unbind(h); }
    private void unbind(Held h) { try { ctx.unbindService(h); } catch (IllegalArgumentException e) { Log.w(TAG, "it was let go already", e); } }
}
