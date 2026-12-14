package com.meridian.core.work;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import meridian.bus.ports.PortRules;

/**
 * Task leases. Only Core works in the background. An app with a long task (Parallel's Auto feed, a diagnosis) asks for a
 * lease; Core attaches to the app's Lease service with BIND_IMPORTANT, so Android keeps the app alive and does not freeze
 * it while Core (in the foreground) needs it. The notification says which app works and on what. A lease lasts three
 * minutes unless the app renews it, so an app that stopped or crashed never keeps a lease. The old WorkService's part.
 */
final class Leases {
    private Leases() { }

    static final Map<String, Object[]> TASKS = new ConcurrentHashMap<>();   // app: { until, why, connection }
    private static final Handler H = new Handler(Looper.getMainLooper());

    static void lease(final Context c, String app, boolean on, String why, final Runnable after) {
        String pkg = PortRules.pkgOf(app);
        if (pkg == null || "core".equals(app)) return;
        if (!on) { drop(c, app); return; }
        Object[] t = TASKS.get(app);
        if (t == null) {
            ServiceConnection sc = new ServiceConnection() {
                public void onServiceConnected(ComponentName n, IBinder b) { }
                public void onServiceDisconnected(ComponentName n) { }
            };
            boolean bound = false;
            try { bound = c.bindService(new Intent().setClassName(pkg, "com.meridian.port.Lease"), sc, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT); } catch (Throwable ignored) { /* bindService threw, so bound stays false and the lines below record that the lease did not attach. https://developer.android.com/reference/android/content/Context#bindService(android.content.Intent,%20android.content.ServiceConnection,%20int) */ }
            if (!bound) { try { c.unbindService(sc); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } Log.w("MeridianWork", "lease: could not attach to " + pkg); return; }
            t = new Object[] { 0L, "", sc };
            TASKS.put(app, t);
        }
        t[0] = System.currentTimeMillis() + 180000L;
        t[1] = why == null ? "" : why;
        final Context ac = c;
        H.removeCallbacksAndMessages(null);
        H.postDelayed(new Runnable() { public void run() {
            long now = System.currentTimeMillis();
            for (Map.Entry<String, Object[]> e : TASKS.entrySet()) if ((Long) e.getValue()[0] < now) drop(ac, e.getKey());
            if (!TASKS.isEmpty()) H.postDelayed(this, 30000);
            if (after != null) after.run();
        } }, 30000);
    }

    static void drop(Context c, String app) {
        Object[] t = TASKS.remove(app);
        if (t != null) try { c.unbindService((ServiceConnection) t[2]); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
    }

    static String text() {
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, Object[]> e : TASKS.entrySet()) {
            String a = e.getKey(), w = String.valueOf(e.getValue()[1]);
            if (b.length() > 0) b.append(" · ");
            b.append(Character.toUpperCase(a.charAt(0))).append(a.substring(1)).append(w.length() > 0 ? ": " + w : " keeps working");
        }
        return b.toString();
    }
}
