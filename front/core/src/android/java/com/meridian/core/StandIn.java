package com.meridian.core;

import android.content.ContentProviderClient;
import android.content.Context;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import com.meridian.core.data.StandbyProvider;
import com.meridian.core.supervisor.CoreSupervisor;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Core's side of the pair: every five minutes it asks its stand-in for an answer (asking also starts one that ended) and hands
 * it a sign of life of this process, so the stand-in wakes Core when Android ends it. An answer that stays away is
 * said by the Board from the time of the last one (care/supervisor SupervisorProbe); nothing here judges.
 */
final class StandIn {
    private StandIn() { }
    private static final Binder SIGN = new Binder();
    private static ScheduledExecutorService lane;

    static synchronized void start(final Context c) {
        if (lane != null) return;
        lane = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "meridian-stand-in"); t.setDaemon(true); return t; });
        CoreSupervisor.standIn(0);   /* counted from now */
        lane.scheduleWithFixedDelay(() -> ask(c), 20, 300, TimeUnit.SECONDS);
    }

    private static void ask(Context c) {
        long t0 = SystemClock.uptimeMillis();
        Bundle x = new Bundle(); x.putBinder("core", SIGN);
        try (ContentProviderClient p = c.getContentResolver().acquireUnstableContentProviderClient(Uri.parse("content://" + StandbyProvider.AUTHORITY))) {
            if (p != null && p.call("watch", null, x) != null) CoreSupervisor.standIn(SystemClock.uptimeMillis() - t0);
        } catch (Exception e) { Log.w("MeridianStandIn", "the stand-in did not answer", e); }
    }
}
