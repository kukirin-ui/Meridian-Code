package com.meridian.core.refresh;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.List;
import java.util.function.BiConsumer;

/**
 * Core was updated (MY_PACKAGE_REPLACED) or the phone started (BOOT_COMPLETED): the Caretaker's jobs come back, the
 * release's knowledge and the maintenance look are refreshed, and what else Core resumes after a start (Aurora's ears,
 * offered back with a quiet notice) runs from onBoot. Only the system sends these (exported="false").
 */
public final class RefreshReceiver extends BroadcastReceiver {
    private static final List<BiConsumer<Context, String>> BOOT = new java.util.concurrent.CopyOnWriteArrayList<>();
    /** what Core resumes after a start or an update; why is "boot" or "update" */
    public static void onBoot(BiConsumer<Context, String> r) { BOOT.add(r); }

    @Override public void onReceive(Context c, Intent i) {
        final String a = i == null ? "" : String.valueOf(i.getAction());
        final boolean update = Intent.ACTION_MY_PACKAGE_REPLACED.equals(a);
        if (!update && !Intent.ACTION_BOOT_COMPLETED.equals(a)) return;
        final Context app = c.getApplicationContext();
        final PendingResult done = goAsync();
        new Thread(() -> {
            try {
                com.meridian.core.care.Caretaker.schedule(app);
                Refresh.run(app, update ? "update" : "boot", update);
                for (BiConsumer<Context, String> r : BOOT) try { r.accept(app, update ? "update" : "boot"); } catch (Throwable t) { android.util.Log.w("MeridianRefresh", "after " + a, t); }
            } catch (Throwable t) { android.util.Log.w("MeridianRefresh", "after " + a, t); }
            finally { done.finish(); }
        }, "meridian-refresh-rx").start();
    }
}
