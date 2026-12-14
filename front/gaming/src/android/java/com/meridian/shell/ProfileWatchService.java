package com.meridian.shell;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;
import java.util.regex.Pattern;

import meridian.hardware.profiles.ProfilePlan;

/**
 * Gaming's profile watcher (ProfileWatchService.smali + the profiles store p.smali).
 * Polls UsageStats every 20 s on the main looper. Brightness, rotation, and screen timeout
 * are Settings.System writes in this process. Game mode is the smali's own shell
 * ({@code cmd game list-modes}, {@code cmd game mode 2} / {@code cmd game mode 1}), not
 * GamePosture.applyCmd() — that builder emits different text (word modes, fps, downscale, refresh, set_dnd).
 */
public final class ProfileWatchService extends Service {
    public static final String ACTION_WATCH_START = "com.meridian.shell.gaming.WATCH_START";
    public static final String ACTION_WATCH_STOP = "com.meridian.shell.gaming.WATCH_STOP";
    public static final String ACTION_BUBBLE_HIDE = "com.meridian.shell.gaming.BUBBLE_HIDE";
    public static final String ACTION_BUBBLE_SHOW = "com.meridian.shell.gaming.BUBBLE_SHOW";

    private static final String PREFS = "game_profiles";
    private static final String KEY_PROFILES = "profiles_json";
    private static final String KEY_WATCH = "watch_on";
    private static final String KEY_ACTIVE = "active_pkg";
    private static final String KEY_PREV = "prev_settings";
    private static final String CHANNEL = "game_profiles";
    private static final int NOTE_ID = 0x2a;
    private static final long POLL_MS = 0x4e20L;
    private static final long USAGE_WINDOW_MS = 0xea60L;
    private static final int EVENT_FOREGROUND = 1;
    private static final Pattern PKG = Pattern.compile("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+$");

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            try {
                tick();
            } catch (Exception ignored) { android.util.Log.w("front.gaming", "the profile tick failed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            handler.postDelayed(this, POLL_MS);
        }
    };
    private Context store;
    private String current = "";

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    @Override public void onCreate() {
        super.onCreate();
        ShellRun.attach(getApplicationContext());
        Context c = this;
        try {
            Context app = getApplicationContext();
            if (app != null) c = app;
        } catch (Throwable ignored) { android.util.Log.w("front.gaming", "the application context was not available", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        store = c;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Game profiles", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Applies a game profile while that game is on screen. Interval 20 s.");
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.createNotificationChannel(channel);
    }

    @Override public void onDestroy() {
        handler.removeCallbacks(poll);
        super.onDestroy();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_WATCH_START : intent.getAction();
        if (ACTION_WATCH_STOP.equals(action)) {
            handler.removeCallbacks(poll);
            restore();
            startService(bubble(ACTION_BUBBLE_HIDE));
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        prefs().edit().putBoolean(KEY_WATCH, true).apply();
        startForeground(NOTE_ID, notification("Watching for game profiles"));
        handler.removeCallbacks(poll);
        handler.post(poll);
        return START_STICKY;
    }

    /** ProfileWatchService.a — one pass. The runnable keeps posting this every 20 s either way. */
    private void tick() {
        if (!prefs().getBoolean(KEY_WATCH, false)) return;
        String pkg = foreground();
        if (pkg.equals(current)) return;
        String prevPkg = current;
        current = pkg;
        if (profile(prevPkg) != null) {
            restore();
            startService(bubble(ACTION_BUBBLE_HIDE));
        }
        if (profile(pkg) != null) {
            apply(pkg);
            if (Settings.canDrawOverlays(store)) {
                Intent show = bubble(ACTION_BUBBLE_SHOW);
                show.putExtra("pkg", pkg);
                startForegroundService(show);
            }
            post("Profile on: ".concat(pkg));
        } else {
            post("Watching for game profiles");
        }
    }

    /** Same query as the smali: events in the last 60 s, last type-1 (move to foreground) package. */
    private String foreground() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService("usagestats");
        String pkg = "";
        if (usm == null) return pkg;
        long now = System.currentTimeMillis();
        UsageEvents events = usm.queryEvents(now - USAGE_WINDOW_MS, now);
        UsageEvents.Event ev = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(ev);
            if (ev.getEventType() == EVENT_FOREGROUND) pkg = ev.getPackageName();
        }
        return pkg == null ? "" : pkg;
    }

    /** p.a — first profiles_json object whose "pkg" equals the argument. */
    private JSONObject profile(String pkg) {
        try {
            String raw = prefs().getString(KEY_PROFILES, "[]");
            if (raw == null || raw.length() == 0) raw = "[]";
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && pkg.equals(o.optString("pkg"))) return o;
            }
        } catch (Exception ignored) { android.util.Log.w("front.gaming", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return null;
    }

    /** p.b */
    private SharedPreferences prefs() {
        return store.getSharedPreferences(PREFS, 0);
    }

    /**
     * The apply block inlined in ProfileWatchService.a (it calls p.a / p.b, it is not a method on p).
     * Looks the profile up again. Brightness / rotation / timeout stay here. Game mode is the smali shell.
     */
    private void apply(String pkg) {
        JSONObject prof = profile(pkg);
        if (prof == null) return;
        try {
            NotificationManager nm = (NotificationManager) store.getSystemService("notification");
            /* the owner's settings are saved once a game (ProfilePlan.keep): after a restart mid-game the screen shows the
               game's values, which must not be saved as the owner's */
            String savedFor = prefs().getString(KEY_ACTIVE, ""), savedPrev = prefs().getString(KEY_PREV, "");
            JSONObject prev;
            if (ProfilePlan.keep(savedFor, pkg) && savedPrev != null && savedPrev.length() > 0) prev = new JSONObject(savedPrev);
            else {
                if (savedFor != null && savedFor.length() > 0 && !savedFor.equals(pkg)) restore();   /* another game's leftovers first */
                prev = new JSONObject();
                rememberDisplay(prev);
                if (nm != null) prev.put("dnd", nm.getCurrentInterruptionFilter());
                prefs().edit().putString(KEY_PREV, prev.toString()).putString(KEY_ACTIVE, pkg).apply();
            }
            /* the screen: the one plan (hardware/profiles ProfilePlan), the same as Core's when connected */
            if (Settings.System.canWrite(store)) {
                Map<String, Integer> plan = ProfilePlan.settings(prof.has("brightness") ? prof.optInt("brightness", ProfilePlan.BRIGHT_DEFAULT) : null,
                    prof.optBoolean("autoBright", false), prof.has("rotate") ? prof.optBoolean("rotate", true) : null,
                    prof.has("timeout") ? prof.optInt("timeout", ProfilePlan.TIMEOUT_DEFAULT) : null);
                for (Map.Entry<String, Integer> e : plan.entrySet()) Settings.System.putInt(store.getContentResolver(), e.getKey(), e.getValue());
            }
            if (prof.optBoolean("dnd", false) && nm != null && nm.isNotificationPolicyAccessGranted()) {
                nm.setInterruptionFilter(2);
            }
            if (Build.VERSION.SDK_INT >= 31 && ShellRun.ready() && PKG.matcher(pkg).matches()) {
                String listed = ShellRun.run(3, "game.modes", new String[] { pkg }, "cmd game list-modes " + pkg);
                if (listed != null && listed.length() > 0
                        && !listed.toLowerCase().contains("unknown command")
                        && !listed.toLowerCase().contains("not found")
                        && !listed.contains("Error:")) {
                    String set = ShellRun.run(3, "game.set", new String[] { pkg, "2" }, "cmd game mode 2 " + pkg);
                    if (set != null && !set.toLowerCase().contains("unknown") && !set.toLowerCase().contains("error")) {
                        prev.put("gameModeSet", true);
                        prefs().edit().putString(KEY_PREV, prev.toString()).apply();
                    }
                }
            }
        } catch (Exception ignored) { android.util.Log.w("front.gaming", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /** the four Settings.System values p.c restores: brightness, autoBright, rotate, timeout */
    private void rememberDisplay(JSONObject prev) throws Exception {
        android.content.ContentResolver cr = store.getContentResolver();
        prev.put("brightness", Settings.System.getInt(cr, "screen_brightness", 0x80));
        prev.put("autoBright", Settings.System.getInt(cr, "screen_brightness_mode", 0));
        prev.put("rotate", Settings.System.getInt(cr, "accelerometer_rotation", 1));
        prev.put("timeout", Settings.System.getInt(cr, "screen_off_timeout", 0x7530));
    }

    /** p.c — put the saved settings back, then drop prev_settings and active_pkg. */
    private void restore() {
        String raw = prefs().getString(KEY_PREV, "");
        if (raw == null || raw.length() == 0) {
            prefs().edit().remove(KEY_ACTIVE).apply();
            return;
        }
        try {
            JSONObject prev = new JSONObject(raw);
            if (Settings.System.canWrite(store)) {
                android.content.ContentResolver cr = store.getContentResolver();
                Settings.System.putInt(cr, "screen_brightness", prev.optInt("brightness", 0x80));
                Settings.System.putInt(cr, "screen_brightness_mode", prev.optInt("autoBright", 0));
                Settings.System.putInt(cr, "accelerometer_rotation", prev.optInt("rotate", 1));
                Settings.System.putInt(cr, "screen_off_timeout", prev.optInt("timeout", 0x7530));
            }
            NotificationManager nm = (NotificationManager) store.getSystemService("notification");
            if (nm != null && nm.isNotificationPolicyAccessGranted() && prev.has("dnd")) {
                nm.setInterruptionFilter(prev.optInt("dnd", 1));
            }
            if (prev.optBoolean("gameModeSet", false) && Build.VERSION.SDK_INT >= 31 && ShellRun.ready()) {
                String active = prefs().getString(KEY_ACTIVE, "");
                if (active != null && PKG.matcher(active).matches()) ShellRun.run(3, "game.set", new String[] { active, "1" }, "cmd game mode 1 ".concat(active));
            }
            prefs().edit().remove(KEY_PREV).remove(KEY_ACTIVE).apply();
        } catch (Exception ignored) { android.util.Log.w("front.gaming", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    private Intent bubble(String action) {
        Intent i = new Intent();
        i.setClassName(this, "com.meridian.shell.GameBubbleService");
        i.setAction(action);
        return i;
    }

    private void post(String text) {
        NotificationManager nm = (NotificationManager) getSystemService("notification");
        if (nm != null) nm.notify(NOTE_ID, notification(text));
    }

    /** ProfileWatchService.b */
    private Notification notification(String text) {
        Intent open = new Intent();
        open.setClassName(this, "com.meridian.shell.MainActivity");
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, 0x4000000);
        return new Notification.Builder(this, CHANNEL)
                .setContentTitle("Meridian Gaming")
                .setContentText(text)
                .setSmallIcon(0x01080039)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

}
