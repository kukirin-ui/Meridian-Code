package com.meridian.core.work;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import java.util.Map;

import meridian.core.work.WakeCmd;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Core opens the family app a piece of work was sent to (the old Core work/Wake.java; AppWake now, apart from
 * engine/residency's Wake, which starts model servers). Only Core runs all the time; the other apps stay closed to
 * keep memory free and open when there is work for them. A message on an app's cmd port with wake: true (sent through Core,
 * the only way apps talk) makes Core open that app, unless it is already on screen; the app takes the message itself. The
 * answer goes back the same way, and with release: true Core closes the app that did the work again, once the asking app is
 * back, but only an app Core opened for it (WakeCmd.mayClose): an app the owner opened stays open.
 *
 * How it opens: Core's helper runs "am start" as the shell (Android does not let apps start screens from the background);
 * without the helper, Android's own start (works while Core may start screens); when the app is still not in front after
 * that, a notice the owner taps opens it. Every open and close is in Core's activity log.
 */
public final class AppWake {
    private AppWake() { }

    private static final Map<String, Long> lastOpen = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> openedByCore = new ConcurrentHashMap<>();
    static final String CH = "meridian-wake";

    /** app: who gets the work ("parallel"); pkg its package; from: who sent it; kind: the message kind */
    public static void open(final Context c, final String app, final String pkg, final String from, final String kind) {
        if (app == null || pkg == null || "core".equals(app)) return;
        long now = System.currentTimeMillis();
        Long t = lastOpen.get(app);
        if (t != null && now - t < WakeCmd.QUIET_MS) return;
        lastOpen.put(app, now);
        final Context ac = c.getApplicationContext();
        new Thread(() -> {
            try {
                if (pkg.equals(Front.app(ac))) return;   /* on screen: it sees the message itself */
                String cmd = WakeCmd.open(pkg, kind, from);
                Elev.Result r = cmd == null ? null : Elev.run(ac, cmd);
                if (r != null && r.ok && WakeCmd.started(r.code, r.out, r.err)) { openedByCore.put(app, true); log(ac, "open " + app + " for " + kind + " from " + from + " (helper)"); return; }
                Intent i = ac.getPackageManager().getLaunchIntentForPackage(pkg);
                if (i == null) { log(ac, "open " + app + ": not installed"); return; }
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("meridian.wake", WakeCmd.safe(kind)).putExtra("meridian.from", WakeCmd.safe(from));
                try { ac.startActivity(i); } catch (Throwable ignored) { android.util.Log.w("core.work", "the screen did not open", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                Thread.sleep(1500);
                if (pkg.equals(Front.app(ac))) { openedByCore.put(app, true); log(ac, "open " + app + " for " + kind + " (Android)"); return; }
                notice(ac, app, i, from);
                log(ac, "open " + app + ": asked the owner (notice), the helper is not running");
            } catch (Throwable e) { log(ac, "open " + app + " failed: " + e); }
        }, "meridian-wake").start();
    }

    /** the app that did the work, after its answer went out (release: true): closed when Core opened it and it is not in front */
    public static void release(final Context c, final String app, final String pkg) {
        final Context ac = c.getApplicationContext();
        new Thread(() -> {
            try {
                Thread.sleep(WakeCmd.RELEASE_AFTER_MS);
                boolean front = WakeCmd.mayBeInFront(pkg, Front.app(ac));
                if (front) openedByCore.remove(app);   /* the owner uses it now: from here on it is his */
                if (!WakeCmd.mayClose(app, Boolean.TRUE.equals(openedByCore.get(app)), front)) return;
                String cmd = WakeCmd.close(pkg);
                Elev.Result r = cmd == null ? null : Elev.run(ac, cmd);
                openedByCore.remove(app);
                log(ac, "close " + app + " after its work" + (r != null && r.ok ? "" : " (the helper is not running: Android closes it when memory is needed)"));
            } catch (Throwable ignored) { android.util.Log.w("core.work", "an entry was not removed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }, "meridian-release").start();
    }

    private static void notice(Context c, String app, Intent open, String from) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CH, "Work between the apps", NotificationManager.IMPORTANCE_HIGH));
            String name = app.substring(0, 1).toUpperCase(java.util.Locale.ROOT) + app.substring(1);
            Notification n = new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.ic_menu_send)
                .setContentTitle(name + " has work from " + (from == null || from.isEmpty() ? "the family" : from))
                .setContentText("Tap to open " + name + ". Start Core's helper to let Core open it by itself.")
                .setContentIntent(PendingIntent.getActivity(c, app.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setAutoCancel(true).build();
            nm.notify(4400 + Math.abs(app.hashCode() % 50), n);
        } catch (Throwable ignored) { android.util.Log.w("core.work", "the notification channel was not created", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /* the family's event log (evr.log), as Core */
    private static void log(Context c, String what) {
        try {
            android.os.Bundle b = new android.os.Bundle();
            b.putString("v", new org.json.JSONObject().put("what", ("Core " + what).substring(0, Math.min(200, ("Core " + what).length()))).put("level", "info").toString());
            com.meridian.core.data.FamilyDataProvider.handle(c, "log", "port.evr.log", b);
        } catch (Throwable ignored) { android.util.Log.w("core.work", "the wake was not handled", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }
}
