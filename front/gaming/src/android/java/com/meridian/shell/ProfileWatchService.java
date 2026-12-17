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
import android.os.HandlerThread;
import android.os.IBinder;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;
import java.util.regex.Pattern;

import meridian.hardware.profiles.ProfilePlan;

/**
 * Gaming's profile watcher (ProfileWatchService.smali + the profiles store p.smali).
 * Polls UsageStats every 20 s on a dedicated HandlerThread. Brightness, rotation, and screen timeout
 * are Settings.System writes in this process. Game mode is the smali's own shell
 * ({@code cmd game list-modes}, {@code cmd game mode 2} and restoration of the saved mode), not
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
    private static final long BOOTSTRAP_WINDOW_MS = 3L * 24L * 60L * 60L * 1000L;
    private static final long EVENT_OVERLAP_MS = 1000L;
    private static final int EVENT_FOREGROUND = 1;
    private static final int EVENT_BACKGROUND = 2;
    private static final int EVENT_STOPPED = 23;
    private static final int EVENT_DEVICE_SHUTDOWN = 26;
    private static final Pattern PKG = Pattern.compile("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+$");

    /** True while the original owner settings still need a successful restore. */
    public static boolean pendingRestore(Context context) {
        try {
            android.content.SharedPreferences p = context.getSharedPreferences(PREFS, 0);
            /* The owner snapshot is expected to exist while a profile is active. It is pending
               restoration only after Watch has been turned off and before restore() clears it. */
            return !p.getBoolean(KEY_WATCH, false) && p.getString(KEY_PREV, "").length() > 0;
        } catch (RuntimeException e) { return true; }
    }

    private HandlerThread watcherThread;
    private Handler handler;
    private final UsageForegroundState foregroundState = new UsageForegroundState();
    private long eventCursor;
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            try {
                tick();
            } catch (Exception ignored) { android.util.Log.w("front.gaming", "the profile tick failed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            if (prefs().getBoolean(KEY_WATCH, false)) handler.postDelayed(this, POLL_MS);
        }
    };
    private Context store;
    private String current = "";
    private final Runnable restorePending = new Runnable() {
        @Override public void run() {
            if (prefs().getBoolean(KEY_WATCH, false)) {
                handler.removeCallbacks(this);
                handler.post(poll);
                return;
            }
            if (!restore()) {
                startForeground(NOTE_ID, notification("Profile restore pending: grant the required Android access"));
                handler.postDelayed(this, POLL_MS);
                return;
            }
            try { startService(bubble(ACTION_BUBBLE_HIDE)); }
            catch (RuntimeException e) { android.util.Log.w("front.gaming", "the game bubble could not be hidden", e); }
            stopForeground(true);
            stopSelf();
        }
    };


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
        watcherThread = new HandlerThread("gaming-profile-watch");
        watcherThread.start();
        handler = new Handler(watcherThread.getLooper());
    }

    @Override public void onDestroy() {
        if (handler != null) {
            handler.removeCallbacks(poll);
            handler.removeCallbacks(restorePending);
        }
        if (watcherThread != null) watcherThread.quitSafely();
        super.onDestroy();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        /* A sticky restart after Stop must finish restoring the owner's settings, not silently
           turn profile watching back on. The saved snapshot is the durable retry signal. */
        if (intent == null && !prefs().getBoolean(KEY_WATCH, false)) {
            startForeground(NOTE_ID, notification("Restoring game settings"));
            handler.removeCallbacks(poll);
            handler.removeCallbacks(restorePending);
            handler.post(restorePending);
            return START_STICKY;
        }
        String action = intent == null ? ACTION_WATCH_START : intent.getAction();
        if (ACTION_WATCH_STOP.equals(action)) {
            prefs().edit().putBoolean(KEY_WATCH, false).apply();
            handler.removeCallbacks(poll);
            handler.removeCallbacks(restorePending);
            handler.post(restorePending);
            return START_STICKY;
        }
        prefs().edit().putBoolean(KEY_WATCH, true).apply();
        startForeground(NOTE_ID, notification("Watching for game profiles"));
        handler.removeCallbacks(restorePending);
        handler.removeCallbacks(poll);
        handler.post(poll);
        return START_STICKY;
    }

    /** ProfileWatchService.a — one pass. The runnable reposts only while watching remains enabled. */
    private void tick() {
        if (!prefs().getBoolean(KEY_WATCH, false)) return;
        String pkg = foreground();
        if (pkg == null) return; // UsageStats can return null while the user is locked; do not guess or undo a live profile.
        JSONObject next = profile(pkg);
        String savedFor = prefs().getString(KEY_ACTIVE, "");
        if (ProfileWatchState.needsRestore(savedFor, pkg, next != null)) {
            if (!restore()) {
                post("Profile restore waiting for required access");
                return; // Keep the original snapshot; never overwrite it with another game's settings.
            }
            try { startService(bubble(ACTION_BUBBLE_HIDE)); }
            catch (RuntimeException e) { android.util.Log.w("front.gaming", "the game bubble could not be hidden", e); }
        }
        if (pkg.equals(current)) return;
        if (next != null) {
            if (!apply(pkg)) {
                post("Profile apply pending: retrying");
                return; // Do not mark the package current until its profile application completes.
            }
            current = pkg;
            if (Settings.canDrawOverlays(store)) {
                Intent show = bubble(ACTION_BUBBLE_SHOW);
                show.putExtra("pkg", pkg);
                try { startForegroundService(show); }
                catch (RuntimeException e) { android.util.Log.w("front.gaming", "the game bubble could not be shown", e); }
            }
            post("Profile on: ".concat(pkg));
        } else {
            current = pkg;
            post("Watching for game profiles");
        }
    }

    /**
     * Rebuild the active activity set on the first pass, then consume only new events on later polls.
     * The old 60-second query forgot a game after its single RESUMED event aged out of that window.
     */
    private String foreground() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService("usagestats");
        if (usm == null) return null;
        long now = System.currentTimeMillis();
        long begin = eventCursor > 0 ? Math.max(0L, eventCursor - EVENT_OVERLAP_MS)
            : Math.max(0L, now - BOOTSTRAP_WINDOW_MS);
        UsageEvents events = usm.queryEvents(begin, now);
        if (events == null) return null;
        UsageEvents.Event ev = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(ev);
            int type = ev.getEventType();
            String pkg = ev.getPackageName();
            String activity = ev.getClassName();
            if (type == EVENT_DEVICE_SHUTDOWN) {
                // Android explicitly says to treat all activities as stopped at device shutdown.
                foregroundState.clear();
            } else if (type == EVENT_FOREGROUND) foregroundState.resumed(pkg, activity);
            else if (type == EVENT_BACKGROUND || type == EVENT_STOPPED) foregroundState.paused(pkg, activity);
        }
        eventCursor = now;
        return foregroundState.foreground();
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
    private boolean apply(String pkg) {
        JSONObject prof = profile(pkg);
        if (prof == null) return false;
        try {
            NotificationManager nm = (NotificationManager) store.getSystemService("notification");
            /* Preflight every requested permission before restoring or applying any profile. If the
               next game cannot be configured, keep the currently active profile intact and retry. */
            Map<String, Integer> plan = ProfilePlan.settings(prof.has("brightness") ? prof.optInt("brightness", ProfilePlan.BRIGHT_DEFAULT) : null,
                prof.optBoolean("autoBright", false), prof.has("rotate") ? prof.optBoolean("rotate", true) : null,
                prof.has("timeout") ? prof.optInt("timeout", ProfilePlan.TIMEOUT_DEFAULT) : null);
            if (!plan.isEmpty() && !Settings.System.canWrite(store)) return false;
            if (prof.optBoolean("dnd", false) && (nm == null || !nm.isNotificationPolicyAccessGranted())) return false;
            /* the owner's settings are saved once a game (ProfilePlan.keep): after a restart mid-game the screen shows the
               game's values, which must not be saved as the owner's */
            String savedFor = prefs().getString(KEY_ACTIVE, ""), savedPrev = prefs().getString(KEY_PREV, "");
            JSONObject prev;
            if (ProfilePlan.keep(savedFor, pkg) && savedPrev != null && savedPrev.length() > 0) prev = new JSONObject(savedPrev);
            else {
                if (savedFor != null && savedFor.length() > 0 && !savedFor.equals(pkg) && !restore()) return false;
                prev = new JSONObject();
                rememberDisplay(prev);
                prev.put("displaySet", false);
                prev.put("dndSet", false);
                if (nm != null) prev.put("dnd", nm.getCurrentInterruptionFilter());
                prefs().edit().putString(KEY_PREV, prev.toString()).putString(KEY_ACTIVE, pkg).apply();
            }
            /* the screen: the one plan (hardware/profiles ProfilePlan), the same as Core's when connected */
            if (!plan.isEmpty()) {
                prev.put("displaySet", true);
                prefs().edit().putString(KEY_PREV, prev.toString()).apply();
                for (Map.Entry<String, Integer> e : plan.entrySet()) {
                    if (!Settings.System.putInt(store.getContentResolver(), e.getKey(), e.getValue()))
                        throw new IllegalStateException("A profile setting was not applied");
                }
            }
            if (prof.optBoolean("dnd", false)) {
                prev.put("dndSet", true);
                prefs().edit().putString(KEY_PREV, prev.toString()).apply();
                nm.setInterruptionFilter(2);
            }
            if (Build.VERSION.SDK_INT >= 31 && ShellRun.ready() && PKG.matcher(pkg).matches()
                    && !prev.optBoolean("gameModeSet", false)) {
                String listed = ShellRun.run(3, "game.modes", new String[] { pkg }, "cmd game list-modes " + pkg);
                if (listed != null && listed.length() > 0
                        && !listed.toLowerCase().contains("unknown command")
                        && !listed.toLowerCase().contains("not found")
                        && !listed.contains("Error:")) {
                    String previousMode = GameModeSnapshot.currentMode(listed);
                    if (previousMode.length() > 0) {
                        prev.put("gameMode", previousMode);
                        prev.put("gameModeSet", true);
                        prefs().edit().putString(KEY_PREV, prev.toString()).apply();
                        String set = ShellRun.run(3, "game.set", new String[] { pkg, "2" }, "cmd game mode 2 " + pkg);
                        if (set == null || set.toLowerCase().contains("unknown") || set.toLowerCase().contains("error")
                                || set.toLowerCase().contains("not found") || set.toLowerCase().contains("not supported")) {
                            prev.remove("gameModeSet");
                            prev.remove("gameMode");
                            prefs().edit().putString(KEY_PREV, prev.toString()).apply();
                        }
                    }
                }
            }
            return true;
        } catch (Exception ignored) {
            android.util.Log.w("front.gaming", "the game profile could not be fully applied; it will be retried", ignored);
            return false;
        }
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
    private boolean restore() {
        String raw = prefs().getString(KEY_PREV, "");
        if (raw == null || raw.length() == 0) {
            prefs().edit().remove(KEY_ACTIVE).apply();
            return true;
        }
        try {
            JSONObject prev = new JSONObject(raw);
            boolean restoreDisplay = prev.optBoolean("displaySet", prev.has("brightness")); // Missing flag means a pre-fix snapshot.
            boolean restoreDnd = prev.optBoolean("dndSet", false);
            if (!prev.has("dndSet")) {
                String savedFor = prefs().getString(KEY_ACTIVE, "");
                JSONObject oldProfile = profile(savedFor);
                restoreDnd = oldProfile != null && oldProfile.optBoolean("dnd", false);
            }
            boolean restoreGameMode = prev.optBoolean("gameModeSet", false) && Build.VERSION.SDK_INT >= 31;
            NotificationManager nm = (NotificationManager) store.getSystemService("notification");
            String active = prefs().getString(KEY_ACTIVE, "");

            // Never discard the owner's snapshot if Android currently refuses a setting we need to put back.
            if (restoreDisplay && !Settings.System.canWrite(store)) return false;
            if (restoreDnd && (nm == null || !nm.isNotificationPolicyAccessGranted())) return false;
            if (restoreGameMode && (!ShellRun.ready() || active == null || !PKG.matcher(active).matches())) return false;

            if (restoreDisplay) {
                android.content.ContentResolver cr = store.getContentResolver();
                boolean ok = true;
                ok &= Settings.System.putInt(cr, "screen_brightness", prev.optInt("brightness", 0x80));
                ok &= Settings.System.putInt(cr, "screen_brightness_mode", prev.optInt("autoBright", 0));
                ok &= Settings.System.putInt(cr, "accelerometer_rotation", prev.optInt("rotate", 1));
                ok &= Settings.System.putInt(cr, "screen_off_timeout", prev.optInt("timeout", 0x7530));
                if (!ok) return false;
            }
            if (restoreDnd) nm.setInterruptionFilter(prev.optInt("dnd", 1));
            if (restoreGameMode) {
                String previousMode = GameModeSnapshot.restoreMode(prev.optString("gameMode", "standard"));
                String result = ShellRun.run(3, "game.set", new String[] { active, previousMode },
                    "cmd game mode ".concat(previousMode).concat(" ").concat(active));
                if (result == null || result.toLowerCase().contains("unknown") || result.toLowerCase().contains("error")
                        || result.toLowerCase().contains("not found") || result.toLowerCase().contains("not supported")) return false;
            }
            prefs().edit().remove(KEY_PREV).remove(KEY_ACTIVE).apply();
            return true;
        } catch (Exception ignored) {
            android.util.Log.w("front.gaming", "the saved profile could not be restored; keeping its snapshot", ignored);
            return false;
        }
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
        PendingIntent pi = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL)
                .setContentTitle("Meridian Gaming")
                .setContentText(text)
                .setSmallIcon(0x01080039)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

}
