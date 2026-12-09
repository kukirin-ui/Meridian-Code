// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisKeep.kt, whole file (lines 1-61)
package com.meridian.core.auralis

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log

/*
 * 3.0.15: Aurora's ears come back by themselves (EarsKeep decides; this does it). "wanted" is set when listening starts
 * and cleared only by your Stop (Core, the Voice studio, the notification's Stop listening). Android ending Core's process
 * (an update, a reboot, memory) leaves it set, so:
 *   - Core in front (HubActivity.onResume): the ears start again at once;
 *   - another family app in front: it asks Core for a PendingIntent (provider op "resume") and sends it while it is
 *     visible, the exemption Android documents for a while-in-use foreground service started for another app;
 *   - Core in the background (MY_PACKAGE_REPLACED, BOOT_COMPLETED: Refresh): a quiet notification; a tap starts them
 *     (a notification tap is an exemption too). Never a microphone started from the background: Android forbids it.
 */
object AuralisKeep {
    private const val NOTE = 7312
    private fun prefs(c: Context) = c.getSharedPreferences("auralis", Context.MODE_PRIVATE)

    @JvmStatic fun wanted(c: Context) = prefs(c).getBoolean("listen", false)
    @JvmStatic fun setWanted(c: Context, on: Boolean) { prefs(c).edit().putBoolean("listen", on).apply(); if (on) cancelNote(c) }
    @JvmStatic fun permission(c: Context) = c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /** the service started with op "resume" (a tap on the notification, another family app's PendingIntent) */
    @JvmStatic fun pending(c: Context): PendingIntent = PendingIntent.getForegroundService(c.applicationContext, 3,
        Intent(c.applicationContext, AuralisService::class.java).putExtra("op", "resume"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** what to do now; visible: Core has a screen in front. Returns the act done (NONE, START, NOTIFY). */
    @JvmStatic fun resume(c: Context, visible: Boolean, why: String): EarsKeep.Act {
        val act = EarsKeep.decide(wanted(c), AuralisService.running(), permission(c), visible)
        when (act) {
            EarsKeep.Act.START -> runCatching { c.startForegroundService(Intent(c, AuralisService::class.java).putExtra("op", "resume")) }
                .onFailure { Log.w("Auralis", "ears not started again ($why): $it"); note(c) }
            EarsKeep.Act.NOTIFY -> note(c)
            EarsKeep.Act.NONE -> { }
        }
        return act
    }

    /** the quiet notification: her ears are off after an update or a restart; a tap turns them on */
    @JvmStatic fun note(c: Context) {
        try {
            val nm = c.getSystemService(NotificationManager::class.java) ?: return
            nm.createNotificationChannel(NotificationChannel("auralis", "Aurora's ears", NotificationManager.IMPORTANCE_LOW))
            val n = Notification.Builder(c, "auralis").setSmallIcon(app.meridian.core.R.drawable.ic_stat_meridian).setContentTitle("Aurora")
                .setContentText("Her ears are off after an update or a restart. Tap to hear \"Aurora\" again.")
                .setContentIntent(pending(c)).setAutoCancel(true).setOnlyAlertOnce(true).build()
            nm.notify(NOTE, n)
        } catch (t: Throwable) { Log.w("Auralis", "restore note: $t") }
    }

    @JvmStatic fun cancelNote(c: Context) { runCatching { c.getSystemService(NotificationManager::class.java)?.cancel(NOTE) } }
}
