package com.meridian.core.data;

import android.content.ContentProvider;
import android.content.ContentProviderClient;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.RemoteException;
import android.os.SystemClock;
import android.util.Log;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import meridian.bus.ports.PortRules;
import meridian.bus.ports.Standby;

/**
 * Core's stand-in (the owner, 27 December: as in a hospital, something holds the patient while the main machine starts).
 * It is a small process of Core's own app (":standby") with none of Core's engines, so it is up in a moment. While Core's
 * own process is ended, starting or hanging, the apps' shared data goes through here: the same rules, the same
 * database file, so nothing has to be carried over afterwards. What only Core's engines can do (a method with a point in its
 * name, the Mind's own namespaces) is refused here and waits for Core. It wakes Core, and writes down how long that took
 * and what it carried (namespace "standby"; Core's Health tells the owner).
 */
public final class StandbyProvider extends ContentProvider {
    public static final String AUTHORITY = "com.meridian.core.standby";
    private static final String PERM = "com.meridian.permission.FAMILY_PREFS";
    private static final AtomicBoolean WAKING = new AtomicBoolean();
    private static final AtomicInteger READS = new AtomicInteger(), WRITES = new AtomicInteger();

    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String ns, Bundle x) {
        if (getContext().checkCallingOrSelfPermission(PERM) != PackageManager.PERMISSION_GRANTED) throw new SecurityException("FAMILY_PREFS needed");
        if ("warm".equals(method)) { Bundle b = new Bundle(); b.putBoolean("ok", true); return b; }
        if ("watch".equals(method)) {
            if (!getContext().getPackageName().equals(getCallingPackage())) throw new SecurityException("Core only");
            watch(x == null ? null : x.getBinder("core")); Bundle b = new Bundle(); b.putBoolean("ok", true); return b;
        }
        String app; try { app = PortRules.appOf(getCallingPackage()); } catch (SecurityException e) { app = null; }
        if (app == null || !Standby.may(method, ns)) return null;
        if (Standby.reads(method)) READS.incrementAndGet(); else WRITES.incrementAndGet();
        wake();
        return FamilyDataProvider.handle(getContext(), method, ns, x, app);
    }

    /* Core and its stand-in watch each other: Core asks here every five minutes and hands in a sign of life. Android itself says when
       the process behind it ends; nothing is polled here */
    private static final java.util.ArrayDeque<Long> WOKEN = new java.util.ArrayDeque<>();
    private android.os.IBinder core;
    private synchronized void watch(android.os.IBinder b) {
        if (b == null || b == core) return;
        try { b.linkToDeath(() -> ended(b), 0); core = b; } catch (RemoteException e) { ended(b); }
    }
    private void ended(android.os.IBinder b) {
        synchronized (this) { if (core == b) core = null; if (!Standby.mayWake(WOKEN, SystemClock.elapsedRealtime())) { Log.w("MeridianStandby", "Core ended for the fourth time in ten minutes: it is left alone"); return; } }
        Log.i("MeridianStandby", "Core's process ended: it is woken"); wake();
    }

    /** Core's process is started by asking it something; how long it was away is measured from the first call that came here */
    private void wake() {
        if (!WAKING.compareAndSet(false, true)) return;
        final long from = SystemClock.elapsedRealtime(), at = System.currentTimeMillis();
        Thread t = new Thread(() -> {
            try {
                for (int i = 0; i < 60; i++) {
                    Bundle x = new Bundle(), b = null; x.putString("k", "ping");
                    try (ContentProviderClient c = getContext().getContentResolver().acquireUnstableContentProviderClient(Uri.parse("content://" + FamilyDataProvider.AUTHORITY))) {
                        if (c != null) b = c.call("get", "meta", x);
                    } catch (RemoteException | RuntimeException e) { Log.w("MeridianStandby", "Core is not up yet", e); }
                    if (b != null) {
                        String v = Standby.record(at, SystemClock.elapsedRealtime() - from, READS.getAndSet(0), WRITES.getAndSet(0));
                        FamilyDataProvider.write(getContext(), Standby.NS, "last", v); Log.i("MeridianStandby", v); return;
                    }
                    SystemClock.sleep(500);
                }
            } finally { WAKING.set(false); }
        }, "meridian-standby-wake");
        t.setDaemon(true); t.start();
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
