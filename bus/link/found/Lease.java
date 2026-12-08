// found: clean-meridian@5cc46d7 shared/java/port/com/meridian/port/Lease.java, whole file (lines 1-27)
package com.meridian.port;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;

/**
 * 3.0.00: a task lease. Only Core works in the background; when an app has a long task (Parallel's Auto feed, a diagnosis),
 * it asks Core for a lease (MeridianWork.lease). Core, whose work service is in the foreground, attaches to this service
 * (bindService, BIND_IMPORTANT): Android then keeps the app alive and does not freeze it, because Core needs it. While the
 * lease is held the app's page is not told it is hidden when you leave it (MainActivity.mfPause asks held()), so its work
 * keeps its pace. The lease ends with the task, or by itself when the app stops renewing it (Core drops it after three
 * minutes). This service does nothing else; only Core can attach to it (permission com.meridian.permission.CORE).
 */
public final class Lease extends Service {
    private static volatile boolean held;
    private static volatile long until;

    /** the page asks: keep working when the app is left? */
    public static boolean held() { return held && System.currentTimeMillis() < until; }

    static void set(boolean on) { held = on; until = on ? System.currentTimeMillis() + 180000L : 0; }

    @Override public IBinder onBind(Intent i) { return new Binder(); }
}
