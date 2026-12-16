package com.meridian.core;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.provider.Settings;
import com.meridian.core.elevation.Elevation;

/**
 * Pairing Core with Wireless debugging. Android closes the "Pair device with pairing code" window as soon as another app
 * takes the focus, so a code typed inside Core's page cannot work: Settings is opened at Wireless debugging, and the six
 * digits are typed into this notification instead, so Settings stays in front and its window stays open. Carried over
 * from the old Core (Clean-Meridian hub/PairNotify and CoreRuntime.openWirelessDebugging); the pairing itself is
 * phone/elevation's Elevation.pair.
 */
public final class PairNotify {
    private PairNotify() { }

    static final String CH = "meridian_pairing", ACTION = "com.meridian.core.PAIR_CODE", KEY = "code";
    static final int ID = 7341;
    private static boolean registered;
    private static volatile boolean busy;

    /** told when a pairing ends (Core's page shows it); may be null */
    public interface Listener { void onResult(boolean ok, String detail); }
    public static volatile Listener listener;

    private static NotificationManager nm(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    /**
     * The Pair button: Developer options at Wireless debugging, and the notification with the code field. Returns "" when
     * Settings opened as asked, otherwise a sentence for the owner. Samsung closes Developer options at once, with no
     * error, while they are switched off, which made the button look dead: that case is checked first and said.
     */
    public static String start(Context c) {
        Context a = c.getApplicationContext();
        boolean devOn;
        try { devOn = Settings.Global.getInt(a.getContentResolver(), Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1; }
        catch (Exception e) { devOn = true; }
        if (!devOn) {
            if (!open(a, new Intent(Settings.ACTION_DEVICE_INFO_SETTINGS))) open(a, new Intent(Settings.ACTION_SETTINGS));
            return "Developer options are off. Open About phone › Software information, tap Build number 7 times, then tap Pair again.";
        }
        if (!register(a)) return "Core could not register the pairing notification reply. Restart Core and try again.";
        if (!show(a, "Meridian pairing", "In Wireless debugging tap \"Pair device with pairing code\". Then pull this shade down, tap Enter code and type the 6 digits. Settings stays open.", true)) {
            return "Core could not show the pairing notification. Enable Meridian Core notifications and its Pairing channel, then tap Pair again.";
        }
        if (open(a, new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).putExtra(":settings:fragment_args_key", "toggle_adb_wireless"))) return "";
        if (open(a, new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS))) return "";
        open(a, new Intent(Settings.ACTION_SETTINGS));
        return "This phone did not open Developer options. Open Settings › Developer options › Wireless debugging by hand; the code goes into the notification.";
    }

    private static boolean open(Context a, Intent i) {
        try { a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e) { return false; }
    }

    private static boolean channel(Context a) {
        try {
            NotificationManager manager = nm(a);
            if (manager == null) return false;
            NotificationChannel ch = new NotificationChannel(CH, "Pairing", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Type the Wireless debugging pairing code here");
            manager.createNotificationChannel(ch);
            return true;
        } catch (Throwable t) {
            android.util.Log.e("front.core", "pairing notification channel could not be created", t);
            return false;
        }
    }

    /** shows or updates the notification; ask = with the code field */
    static boolean show(Context c, String title, String text, boolean ask) {
        Context a = c.getApplicationContext();
        if (!channel(a) || !register(a)) return false;
        NotificationManager manager = nm(a);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        NotificationChannel current = manager.getNotificationChannel(CH);
        if (current != null && current.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        Notification.Builder b = new Notification.Builder(a, CH)
            .setSmallIcon(icon(a))
            .setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_STATUS).setAutoCancel(!ask).setOngoing(ask).setTimeoutAfter(ask ? 10 * 60 * 1000L : 15 * 1000L);
        if (ask) {
            PendingIntent pi = PendingIntent.getBroadcast(a, 1, new Intent(ACTION).setPackage(a.getPackageName()),
                PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);   /* mutable: Android adds the typed reply */
            RemoteInput ri = new RemoteInput.Builder(KEY).setLabel("6-digit pairing code").build();
            b.addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(a, icon(a)), "Enter code", pi)
                .addRemoteInput(ri).setAllowGeneratedReplies(false).build());
        }
        try {
            manager.notify(ID, b.build());
            return true;
        } catch (Throwable t) {
            android.util.Log.e("front.core", "pairing notification could not be shown", t);
            return false;
        }
    }

    private static synchronized boolean register(final Context a) {
        if (registered) return true;
        BroadcastReceiver r = new BroadcastReceiver() {
            @Override public void onReceive(Context ctx, Intent intent) {
                String code = "";
                try {
                    Bundle res = RemoteInput.getResultsFromIntent(intent);
                    CharSequence cs = res == null ? null : res.getCharSequence(KEY);
                    code = cs == null ? "" : cs.toString().replaceAll("[^0-9]", "");
                } catch (Throwable t) { }
                if (code.length() != 6) { show(a, "Meridian pairing", "That was not 6 digits. Type the code shown in \"Pair with device\".", true); return; }
                pair(a, code);
            }
        };
        try {
            IntentFilter filter = new IntentFilter(ACTION);
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                a.registerReceiver(r, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                /* The four-argument overload predates API 33; the signature permission keeps older releases private. */
                a.registerReceiver(r, filter, "com.meridian.permission.CORE", null);
            }
            registered = true;
            return true;
        } catch (Throwable t) {
            android.util.Log.e("front.core", "pairing reply receiver could not be registered", t);
            return false;
        }
    }

    static void pair(final Context a, String code) {
        if (busy) return;
        busy = true;
        show(a, "Meridian pairing", "Pairing with code " + code + "… keep the \"Pair with device\" window open.", false);
        try {
            Elevation.get(a).pair(code, (ok, detail) -> {
                busy = false;
                String d = detail == null ? "" : detail;
                if (ok) show(a, "Meridian paired ✓", "Connecting the helper. You can close Settings now.", false);
                else show(a, "Meridian pairing failed", (d.length() > 0 ? d + ". " : "") + "Check the code (a new one appears each time you open \"Pair with device\") and type it again.", true);
                Listener l = listener;
                if (l != null) l.onResult(ok, d);
            });
        } catch (Throwable t) {
            busy = false;
            show(a, "Meridian pairing failed", t + ". Try again.", true);
        }
    }

    /** The build does not generate R, so the icon is found by name; the app icon if it is missing. */
    private static int icon(Context c) {
        int id = c.getResources().getIdentifier("ic_stat_meridian", "drawable", c.getPackageName());
        return id != 0 ? id : c.getApplicationInfo().icon;
    }
}
