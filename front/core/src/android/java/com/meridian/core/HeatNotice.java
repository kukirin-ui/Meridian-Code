package com.meridian.core;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import java.util.List;

import meridian.hardware.memoryguard.Heat;

/**
 * The owner hears it when Heat Guard stops work he waits for, also with Meridian closed: one notification with the
 * temperature and where the work goes on by itself. It goes away the moment the work goes on. A phone that is warm while
 * nothing works says nothing.
 */
final class HeatNotice {
    private HeatNotice() { }
    private static final String CH = "core_heat";
    private static final int ID = 7431;

    /** Heat Guard's listener: work was stopped or goes on */
    static void heard(Context c, List<Heat.Change> changes, Heat guard) {
        for (Heat.Change x : changes) com.meridian.core.ledger.CoreJournal.write(c, meridian.core.ledger.Journal.NOTE, "heat guard " + x.work, null, x.held ? "paused" : "goes on",
            x.held ? guard.why(x.work) : x.work.label + " goes on: the phone has cooled.", null);
        for (Heat.Change x : changes) if (!x.held) { if (!any(guard)) off(c); return; }
        for (String app : meridian.core.settings.Suite.APPS) if (!com.meridian.core.work.WorkService.worksFor(app).isEmpty()) { show(c, changes.get(0).work, guard); return; }
    }
    /** a job came to a closed gate and waits */
    static void waits(Context c, Heat.Work w, Heat guard) { show(c, w, guard); }

    private static boolean any(Heat g) { for (Heat.Work w : Heat.Work.values()) if (g.held(w)) return true; return false; }
    private static NotificationManager nm(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }
    private static void off(Context c) { try { nm(c).cancel(ID); } catch (Throwable t) { android.util.Log.w("front.core", "the heat notice was not taken back", t); } }

    private static void show(Context c, Heat.Work w, Heat guard) {
        try {
            nm(c).createNotificationChannel(new NotificationChannel(CH, "Heat Guard", NotificationManager.IMPORTANCE_DEFAULT));
            String text = guard.why(w); if (text.isEmpty()) return;
            nm(c).notify(ID, new Notification.Builder(c, CH).setSmallIcon(c.getApplicationInfo().icon)
                .setContentTitle(w.label + ": paused, the phone is hot").setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setOnlyAlertOnce(true).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, ID, new Intent(c, CoreActivity.class).setData(android.net.Uri.parse("meridian://open/heat")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .build());
        } catch (Throwable t) { android.util.Log.w("front.core", "the heat notice was not shown", t); }
    }
}
