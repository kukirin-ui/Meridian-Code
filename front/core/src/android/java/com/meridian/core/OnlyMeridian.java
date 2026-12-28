package com.meridian.core;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import com.meridian.core.elevation.Elevation;
import com.meridian.core.elevation.ElevationResult;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Only Meridian (Workstation mode kept up). The mode stops the other apps once; what is opened after that stayed, so on the
 * owner's phone the mode was on and 68 % of the memory was taken (S26, 28 December). While Meridian is used, Core looks
 * once a minute and stops them again (phone/elevation mode.keep: never the app in front, one that plays sound, the keyboard,
 * the phone, alarms, a VPN).
 * By itself: the mode goes on when a Meridian app comes to the front or a model runs, and everything is put back as it was
 * a quarter of an hour after Meridian was last used. That is the owner's choice; it stands to on for one who had switched
 * the mode on by hand, and off for everybody else: other people's apps are not stopped without being asked.
 */
final class OnlyMeridian {
    private OnlyMeridian() { }

    private static final String TAG = "core.only", CORE = "com.meridian.core";
    static final long EVERY_S = 60, REST_MS = 15 * 60_000L;
    /** the app the owner talks to an agent in while Online is on: stopping it would close that talk */
    static final String TALK = "com.anthropic.claude,com.openai.chatgpt";
    private static ScheduledExecutorService lane;
    private static long usedAt;
    private static volatile String last = "";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("only-meridian", Context.MODE_PRIVATE); }
    static boolean byItself(Context c) { return prefs(c).getBoolean("auto", false); }
    /** what the last look did, for the page */
    static String last() { return last; }

    static synchronized void start(final Context app) {
        if (lane != null) return;
        lane = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "meridian-only"); t.setDaemon(true); return t; });
        lane.scheduleWithFixedDelay(() -> { try { look(app); } catch (Throwable e) { Log.w(TAG, "a look failed", e); } }, 45, EVERY_S, TimeUnit.SECONDS);
    }

    /** the owner's choice; off also puts back what the mode did by itself */
    static void byItself(Context c, boolean on, String messaging) {
        SharedPreferences.Editor e = prefs(c).edit().putBoolean("auto", on); if (messaging != null) e.putString("messaging", messaging); e.apply();
    }

    private static void look(Context c) throws Exception {
        if (Elevation.get(c).liveState() != 2) return;   /* no helper: nothing can be stopped, the page says so */
        long now = System.currentTimeMillis();
        String front = com.meridian.core.work.Front.app(c);
        boolean used = front != null && front.startsWith("com.meridian.") || com.meridian.core.online.OnlineApi.on()
            || com.meridian.core.mem.CoreGovernor.governor().holdingRamMb() > meridian.hardware.memoryguard.Governor.SMALL_MB;
        if (used) usedAt = now;
        SharedPreferences p = prefs(c);
        if (!used) {
            if (p.getBoolean("mine", false) && now - usedAt > REST_MS && op(c, "mode.restore").contains("OFF")) { p.edit().putBoolean("mine", false).apply(); last = "Meridian was not used: the other apps are as they were"; }
            return;
        }
        String out = op(c, "mode.keep", com.meridian.core.online.OnlineApi.on() ? TALK : "");
        if (out.startsWith("OFF")) {
            if (p.getBoolean("auto", false) && op(c, "mode.apply", p.getString("messaging", "")).contains("ACTIVE")) { p.edit().putBoolean("mine", true).apply(); last = "the other apps were stopped"; }
            return;
        }
        if (!p.contains("auto")) p.edit().putBoolean("auto", true).apply();   /* switched on by hand before: he wants it */
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("KEPT (\\d+)(.*)").matcher(out);
        if (m.find() && !"0".equals(m.group(1))) { last = m.group(1) + " stopped again:" + m.group(2); Log.i(TAG, last); }
    }

    private static String op(Context c, String op, String... args) {
        ElevationResult r = Elevation.get(c).runOp(CORE, op, args);
        return r == null || r.stdout == null ? "" : r.stdout.trim();
    }
}
