package com.meridian.port;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.List;

/**
 * 3.0.00: why an app of the family stopped, in the app itself (the Flight recorder, "Waiting for you"), from what Android
 * and the app's own code know. Nothing is guessed:
 *   - a crash in the app's Java code: the handler writes the exception and its stack to a file before Android ends the app;
 *   - the app ended for any other reason (out of memory, not responding, a crash in native code, a signal): Android 11+
 *     keeps the reason, its own description and the memory the app used (ApplicationExitInfo); it is read at the next start;
 *   - the page alone stopped (the WebView's renderer): Android says whether it crashed or was stopped by the system.
 * Each record goes to Core's shared data, namespace "crash", key "<app>:<time>", so every app's Deck shows it. A record Core
 * cannot take yet stays in the file and goes at the next start. Normal ends (you closed it, an update) are not recorded,
 * nor an end in the background the app was not visible for (Android clears background apps routinely).
 * Started from Port.attach (Chat, Gaming, Parallel, NullCloud) and HubActivity (Core).
 */
public final class Crash {
    private static final Uri CORE = Uri.parse("content://com.meridian.core.data");
    private static final String FILE = "meridian-crash.json", PREFS = "meridian-crash";
    private static volatile boolean started;

    public static void start(final Context c0) {
        if (started || c0 == null) return;
        started = true;
        final Context c = c0.getApplicationContext() != null ? c0.getApplicationContext() : c0;
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            public void uncaughtException(Thread t, Throwable e) {
                try {
                    JSONObject o = new JSONObject();
                    long at = System.currentTimeMillis();
                    String why = "crashed in its Java code: " + e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + clip(e.getMessage(), 200) : "");
                    o.put("app", app(c)); o.put("at", at); o.put("kind", "java");
                    o.put("what", why);
                    o.put("thread", t != null ? t.getName() : "");
                    o.put("stack", stack(e));
                    o.put("saved", Download.text(c, CrashFile.name(app(c), at), version(c, e, why)));
                    write(new File(c.getFilesDir(), FILE), o.toString());
                    if (o.optBoolean("saved")) c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("stackAt", at).commit();   /* now: the process ends */
                } catch (Throwable ignored) { android.util.Log.w("care.health", "the crash was not saved", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                if (prev != null) prev.uncaughtException(t, e);   /* Android ends the app as it always does */
            }
        });
        new Thread(new Runnable() { public void run() { report(c); } }, "meridian-crash").start();
    }

    /** the page stopped while the app lives on: what Android says about it */
    /* 3.0.10: the page's renderer is gone (Android stopped it for memory, or it crashed). A dead WebView can never be used
       again (Android's rule): loading the page into it again, as the four apps did, leaves a frozen screen. The same boundary
       as Core's (HubNavigation): recorded, the dead WebView removed and destroyed, the screen started over with a new one;
       a third time within 120 s stops the loop and shows a native Safe Mode screen (no WebView, no JavaScript) with
       "Try again" and "Close". Returns true: the app lives on. */
    private static final long WINDOW_MS = 120_000L;
    private static long goneAt = 0L;
    private static int goneCount = 0;
    public static boolean recover(final WebView w, RenderProcessGoneDetail d) {
        pageGone(w, d);
        final android.app.Activity a = w != null && w.getContext() instanceof android.app.Activity ? (android.app.Activity) w.getContext() : null;
        final boolean again;
        synchronized (Crash.class) {
            long now = System.currentTimeMillis();
            if (goneAt == 0L || now - goneAt > WINDOW_MS) goneCount = 0;
            goneAt = now; goneCount++;
            again = goneCount <= 2;
        }
        try { if (w != null && w.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) w.getParent()).removeView(w); } catch (Throwable ignored) { /* removeView throws if the view is not attached; it is already gone. https://developer.android.com/reference/android/view/ViewManager#removeView(android.view.View) */ }
        try { if (w != null) w.destroy(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        if (a == null) return true;
        new android.os.Handler(android.os.Looper.getMainLooper()).post(new Runnable() { public void run() {
            if (again) { try { a.recreate(); return; } catch (Throwable ignored) { android.util.Log.w("care.health", "the screen was not rebuilt", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
            safeMode(a);
        } });
        return true;
    }
    private static void safeMode(final android.app.Activity a) {
        try {
            android.widget.LinearLayout root = new android.widget.LinearLayout(a);
            root.setOrientation(android.widget.LinearLayout.VERTICAL);
            root.setGravity(android.view.Gravity.CENTER);
            root.setPadding(48, 48, 48, 48);
            root.setBackgroundColor(android.graphics.Color.rgb(7, 9, 16));
            android.widget.TextView t = new android.widget.TextView(a);
            t.setText("SAFE MODE"); t.setTextColor(android.graphics.Color.WHITE); t.setTextSize(20f); t.setPadding(0, 0, 0, 18);
            root.addView(t);
            android.widget.TextView m = new android.widget.TextView(a);
            m.setText("This screen stopped several times in a row, most likely because the phone ran short of memory. The app is still running; it does not restart the screen again by itself, so it cannot get stuck in a loop.");
            m.setTextColor(android.graphics.Color.rgb(205, 212, 225)); m.setTextSize(15f); m.setPadding(0, 0, 0, 24);
            root.addView(m);
            android.widget.Button retry = new android.widget.Button(a);
            retry.setText("Try again");
            retry.setOnClickListener(new android.view.View.OnClickListener() { public void onClick(android.view.View v) {
                synchronized (Crash.class) { goneCount = 0; goneAt = 0L; }
                try { a.recreate(); } catch (Throwable ignored) { android.util.Log.w("care.health", "the screen was not rebuilt", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            } });
            root.addView(retry);
            android.widget.Button close = new android.widget.Button(a);
            close.setText("Close");
            close.setOnClickListener(new android.view.View.OnClickListener() { public void onClick(android.view.View v) { a.finish(); } });
            root.addView(close);
            a.setContentView(root);
        } catch (Throwable ignored) { android.util.Log.w("care.health", "the screen was not rebuilt", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    public static void pageGone(WebView w, RenderProcessGoneDetail d) { pageGone(w, d, null); }

    /** 3.0.30 guard: what the app's memory guard knew at that moment (Core: MemoryGovernor.forRecord()), kept as "guard". */
    public static void pageGone(WebView w, RenderProcessGoneDetail d, JSONObject guard) {
        try {
            if (w == null) return;
            Context c = w.getContext().getApplicationContext();
            boolean crashed = d != null && d.didCrash();
            JSONObject o = new JSONObject();
            o.put("app", app(c)); o.put("at", System.currentTimeMillis()); o.put("kind", "page");
            /* 3.0.16: read as "<App> had its page ..." in the Flight recorder; with the phone's free memory at that moment,
               so a page Android ended to free memory is told apart from a page that broke */
            o.put("what", crashed ? "had its page crash (the WebView's renderer crashed)"
                                  : "had its page ended by Android (the WebView's renderer; Android says it did not crash)");
            o.put("renderer", crashed ? "crashed" : "killed");
            if (d != null) o.put("priority", d.rendererPriorityAtExit());
            if (guard != null) o.put("guard", guard);
            try {
                android.app.ActivityManager am = (android.app.ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
                android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo(); am.getMemoryInfo(mi);
                o.put("freeMB", mi.availMem >> 20); o.put("totalMB", mi.totalMem >> 20); o.put("lowMemory", mi.lowMemory);
            } catch (Throwable ignored) { android.util.Log.w("care.health", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            if (!send(c, o)) write(new File(c.getFilesDir(), FILE), o.toString());
        } catch (Throwable ignored) { android.util.Log.w("care.health", "the application context was not available", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /* at the start: the crash file from last time, then what Android kept about how the app ended */
    private static void report(Context c) {
        try {
            File f = new File(c.getFilesDir(), FILE);
            JSONObject java = null;
            if (f.exists()) { try { java = new JSONObject(read(f)); } catch (Throwable ignored) { android.util.Log.w("care.health", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            long seen = p.getLong("seen", 0), newest = seen;
            if (Build.VERSION.SDK_INT >= 30) {
                ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
                List<ApplicationExitInfo> ex = am != null ? am.getHistoricalProcessExitReasons(c.getPackageName(), 0, 8) : null;
                if (ex != null) for (ApplicationExitInfo x : ex) {
                    long at = x.getTimestamp(); if (at <= seen) continue;
                    if (at > newest) newest = at;
                    String why = reason(x.getReason(), x.getDescription());
                    if (why == null || CrashFile.tidied(x.getDescription())) continue;                                    /* a normal end */
                    boolean shown = x.getImportance() <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_PERCEPTIBLE;
                    boolean crash = x.getReason() == ApplicationExitInfo.REASON_CRASH;
                    if (!shown && !crash && x.getReason() != ApplicationExitInfo.REASON_CRASH_NATIVE && x.getReason() != ApplicationExitInfo.REASON_ANR) continue;
                    JSONObject o = new JSONObject();
                    o.put("app", app(c)); o.put("at", at); o.put("kind", "exit");
                    o.put("what", why);
                    if (x.getDescription() != null) o.put("android", clip(x.getDescription(), 300));
                    o.put("visible", shown);
                    if (x.getPss() > 0) o.put("pssMB", x.getPss() / 1024);
                    if (x.getRss() > 0) o.put("rssMB", x.getRss() / 1024);
                    if (crash && java != null && Math.abs(java.optLong("at") - at) < 60000) {   /* the same crash: its exception and stack */
                        o.put("what", java.optString("what", why)); o.put("stack", java.optString("stack")); o.put("thread", java.optString("thread"));
                        o.put("saved", java.optBoolean("saved"));
                        java = null;
                    }
                    if (!o.optBoolean("saved")) {
                        String reason = o.optString("what");
                        if (o.has("android")) reason = reason + " — " + o.optString("android");
                        once(c, p, o.optString("app"), at, reason, o.optString("stack", ""));
                    }
                    if (!send(c, o)) return;                                      /* Core not there: try again next start */
                }
            }
            if (java != null && !java.optBoolean("saved"))
                once(c, p, java.optString("app"), java.optLong("at"), java.optString("what"), java.optString("stack", ""));
            if (java != null && !send(c, java)) return;
            if (f.exists()) f.delete();
            p.edit().putLong("seen", newest).apply();
        } catch (Throwable ignored) { android.util.Log.w("care.health", "the exit report was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /** one Download file for this crash time; Core not taking the record yet must not write it again on the next start */
    private static void once(Context c, SharedPreferences p, String app, long at, String reason, String stack) {
        if (at <= 0 || stack.isEmpty() && CrashFile.told(p.getLong("stackAt", 0), at)) return;   /* its file, with the stack, is there: a second one without it would hide it */
        String key = "f" + at;
        if (p.getBoolean(key, false)) return;
        if (Download.text(c, CrashFile.name(app, at), CrashFile.text(reason, stack))) p.edit().putBoolean(key, true).apply();
    }

    /* Android's reasons, in plain words; null for a normal end */
    private static String reason(int r, String said) {
        /* Android 17's limit for each app: since 17 QPR2 a reason of its own (17), before that only in the description
           (developer.android.com/about/versions/17/behavior-changes-all) */
        if (r == 17 || said != null && said.contains("MemoryLimiter")) return "ended by Android because this app went over the memory limit Android 17 sets for each app";
        switch (r) {
            case ApplicationExitInfo.REASON_CRASH: return "crashed in its Java code";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "crashed in native code";
            case ApplicationExitInfo.REASON_ANR: return "stopped responding, and Android ended it (ANR)";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "ended by Android because the phone was low on memory";
            case ApplicationExitInfo.REASON_SIGNALED: return "ended by a system signal";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "ended by Android for using too many resources";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "failed to start";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED: return "ended because something it depends on stopped";
            case ApplicationExitInfo.REASON_PERMISSION_CHANGE: return "ended because a permission was changed";
            case ApplicationExitInfo.REASON_OTHER: return "ended by Android (other reason)";
            case ApplicationExitInfo.REASON_UNKNOWN: return "ended for a reason Android does not know";
            default: return null;   /* exit self, you closed it, stopped, updated, package change, freezer */
        }
    }

    private static boolean send(Context c, JSONObject o) {
        try {
            Bundle b = new Bundle();
            b.putString("k", o.optString("app") + ":" + o.optLong("at"));
            b.putString("v", o.toString());
            return c.getContentResolver().call(CORE, "put", "crash", b) != null;
        } catch (Throwable e) { return false; }
    }
    private static String version(Context c, Throwable e, String why) {
        try { android.content.pm.PackageInfo i = c.getPackageManager().getPackageInfo(c.getPackageName(), 0); return CrashFile.text(e, why, i.versionName, i.getLongVersionCode()); }
        catch (android.content.pm.PackageManager.NameNotFoundException x) { return CrashFile.text(e, why); }   // an app always knows itself; without a version the file still tells the rest
    }
    private static String app(Context c) { String p = c.getPackageName(); int i = p.lastIndexOf('.'); return i >= 0 ? p.substring(i + 1) : p; }
    private static String stack(Throwable e) {
        StringWriter s = new StringWriter(); e.printStackTrace(new PrintWriter(s));
        String[] l = s.toString().split("\n"); StringBuilder o = new StringBuilder();
        for (int i = 0; i < l.length && i < 30; i++) o.append(l[i].trim()).append('\n');
        return o.toString();
    }
    private static String clip(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }
    private static void write(File f, String s) throws Exception { FileOutputStream o = new FileOutputStream(f); try { o.write(s.getBytes("UTF-8")); } finally { o.close(); } }
    private static String read(File f) throws Exception {
        FileInputStream i = new FileInputStream(f); try { byte[] b = new byte[(int) Math.min(f.length(), 65536)]; int n = i.read(b); return new String(b, 0, Math.max(0, n), "UTF-8"); } finally { i.close(); }
    }

    private Crash() { }
}
