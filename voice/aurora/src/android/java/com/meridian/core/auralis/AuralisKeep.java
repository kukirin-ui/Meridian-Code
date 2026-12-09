package com.meridian.core.auralis;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.util.Log;

import meridian.voice.aurora.EarsKeep;

/**
 * Aurora's ears come back by themselves (EarsKeep decides; this does it). "wanted" is set when listening starts and cleared
 * only by your Stop. Android ending Core's process (an update, a reboot, memory) leaves it set, so: Core in front: the ears
 * start again at once; another family app in front: it sends Core's PendingIntent while it is visible; Core in the
 * background: a quiet notification, a tap starts them. Never a microphone started from the background. The old AuralisKeep.kt.
 */
public final class AuralisKeep {
    private AuralisKeep() { }
    static final int NOTE = 7312;

    static android.content.SharedPreferences prefs(Context c) { return c.getSharedPreferences("auralis", Context.MODE_PRIVATE); }
    public static boolean wanted(Context c) { return prefs(c).getBoolean("listen", false); }
    public static void setWanted(Context c, boolean on) { prefs(c).edit().putBoolean("listen", on).apply(); if (on) cancelNote(c); }
    public static boolean permission(Context c) { return c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    /** the service started with op "resume" (a tap on the notification, another family app's PendingIntent) */
    public static PendingIntent pending(Context c) {
        return PendingIntent.getForegroundService(c.getApplicationContext(), 3, new Intent(c.getApplicationContext(), AuralisService.class).putExtra("op", "resume"),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** what to do now; visible: Core has a screen in front. Returns the act done. */
    public static EarsKeep.Act resume(Context c, boolean visible, String why) {
        EarsKeep.Act act = EarsKeep.decide(wanted(c), AuralisService.running(), permission(c), visible);
        if (act == EarsKeep.Act.START) {
            try { c.startForegroundService(new Intent(c, AuralisService.class).putExtra("op", "resume")); }
            catch (Throwable t) { Log.w("Auralis", "ears not started again (" + why + "): " + t); note(c); }
        } else if (act == EarsKeep.Act.NOTIFY) note(c);
        return act;
    }

    /** the quiet notification: her ears are off after an update or a restart; a tap turns them on */
    public static void note(Context c) {
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm == null) return;
            nm.createNotificationChannel(new NotificationChannel("auralis", "Aurora's ears", NotificationManager.IMPORTANCE_LOW));
            Notification n = new Notification.Builder(c, "auralis").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("Aurora")
                .setContentText("Her ears are off after an update or a restart. Tap to hear \"Aurora\" again.")
                .setContentIntent(pending(c)).setAutoCancel(true).setOnlyAlertOnce(true).build();
            nm.notify(NOTE, n);
        } catch (Throwable t) { Log.w("Auralis", "restore note: " + t); }
    }

    public static void cancelNote(Context c) { try { NotificationManager nm = c.getSystemService(NotificationManager.class); if (nm != null) nm.cancel(NOTE); } catch (Throwable ignored) { } }
}
