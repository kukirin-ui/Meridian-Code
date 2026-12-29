package com.meridian.core;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import java.util.Calendar;
import meridian.core.ledger.Morning;

/**
 * Aurora's morning report: at the first unlock between six and noon, one silent notification with what happened in the night
 * (core/ledger Morning, the Journal's own lines). A quiet night says nothing. Android's own switch for "Aurora's morning"
 * turns it off. A tap opens Health.
 */
final class MorningNotice {
    private MorningNotice() { }
    private static final String CH = "core_morning", KEY = "morning_told";
    private static final int ID = 7432;

    static void start(final Context c) {
        c.registerReceiver(new BroadcastReceiver() {
            @Override public void onReceive(Context x, Intent i) { look(c); }
        }, new IntentFilter(Intent.ACTION_USER_PRESENT));   /* only Android itself sends it */
    }

    private static void look(final Context c) {
        final Calendar t = Calendar.getInstance(); final SharedPreferences p = c.getSharedPreferences("core_morning", Context.MODE_PRIVATE);
        final String today = t.get(Calendar.YEAR) + "-" + t.get(Calendar.DAY_OF_YEAR);
        if (!Morning.due(t.get(Calendar.HOUR_OF_DAY), today, p.getString(KEY, ""))) return;
        p.edit().putString(KEY, today).apply();
        t.set(Calendar.HOUR_OF_DAY, 0); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0);
        final long since = t.getTimeInMillis() - 3600_000L;   /* from eleven in the evening */
        new Thread(() -> {
            try { show(c, Morning.of(com.meridian.core.ledger.CoreJournal.lines(c, 500), since)); }
            catch (Throwable e) { android.util.Log.w("front.core", "the morning report was not made", e); }
        }, "meridian-morning").start();
    }

    private static void show(Context c, Morning.Report r) {
        if (r == null) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CH, "Aurora's morning", NotificationManager.IMPORTANCE_LOW));
        nm.notify(ID, new Notification.Builder(c, CH).setSmallIcon(c.getApplicationInfo().icon).setContentTitle(r.title).setContentText(r.text.split("\n")[0])
            .setStyle(new Notification.BigTextStyle().bigText(r.text)).setAutoCancel(true).setTimeoutAfter(12 * 3600_000L)
            .setContentIntent(PendingIntent.getActivity(c, ID, new Intent(c, CoreActivity.class).setData(android.net.Uri.parse("meridian://open/health")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
    }
}
