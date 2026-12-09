// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/RefreshReceiver.java, whole file (lines 1-30)
package com.meridian.core.mind;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 3.0.15: Core was updated (MY_PACKAGE_REPLACED) or the phone started (BOOT_COMPLETED). The release's knowledge and the
 * maintenance look are refreshed (Refresh), and when you had Aurora listening, a quiet notification offers her ears back
 * (Android does not let a microphone start from here; AuralisKeep). Only the system sends these (exported="false").
 */
public final class RefreshReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        final String a = i == null ? "" : String.valueOf(i.getAction());
        final boolean update = Intent.ACTION_MY_PACKAGE_REPLACED.equals(a);
        if (!update && !Intent.ACTION_BOOT_COMPLETED.equals(a)) return;
        final Context app = c.getApplicationContext();
        final PendingResult done = goAsync();
        new Thread(() -> {
            try {
                /* 3.0.32: the Caretaker's jobs come back after a restart or an update without opening Core */
                Caretaker.schedule(app);
                Refresh.run(app, update ? "update" : "boot", update);
                com.meridian.core.auralis.AuralisKeep.resume(app, false, update ? "update" : "boot");
            } catch (Throwable t) { android.util.Log.w("MeridianRefresh", "after " + a, t); }
            finally { done.finish(); }
        }, "meridian-refresh-rx").start();
    }
}
