package com.meridian.glegoo;

import android.content.Context;

import java.io.StringWriter;

/**
 * Why GleGoo fell over: told to Core, which writes it into Download like a fall of any other app (care/health), and the repair loop
 * (tools/repair) begins there. It holds the error and the lines of the source, never what was asked or answered.
 */
final class Fault {
    private Fault() { }
    private static boolean on; private static int pages; private static long last;

    static synchronized void start(Context c) {
        if (on) return; on = true;
        final Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            StringWriter s = new StringWriter(); s.append("Android: crashed in its Java code: ").append(e.getClass().getSimpleName()).append("\n\n");
            for (Throwable x = e; x != null && s.getBuffer().length() < 20_000; x = x.getCause()) { s.append(x == e ? "" : "Caused by: ").append(x.getClass().getName()).append('\n'); for (StackTraceElement l : x.getStackTrace()) s.append("\tat ").append(l.toString()).append('\n'); }
            tell(c, s.toString());
            if (before != null) before.uncaughtException(t, e);   // Android ends the app as it always does
        });
    }
    /** a fault of the page; five in one life of the app at most, so that one that comes again and again does not fill Download */
    static synchronized void page(Context c, String what) {
        long now = System.currentTimeMillis(); if (what == null || ++pages > 5 || now - last < 3000) return;
        last = now; tell(c, "The page fell over: " + (what.length() > 4000 ? what.substring(0, 4000) : what) + "\n");
    }
    private static void tell(Context c, String text) {
        String v = "";
        try { android.content.pm.PackageInfo i = c.getPackageManager().getPackageInfo(c.getPackageName(), 0); v = "Version: " + i.versionName + " (" + i.getLongVersionCode() + ")\n"; }
        catch (android.content.pm.PackageManager.NameNotFoundException e) { android.util.Log.w("glegoo", "no version", e); }
        String t = v + text; if (!new Door(c).fault(t.length() > 30_000 ? t.substring(0, 30_000) : t)) android.util.Log.w("glegoo", "Core did not write the fault down");
    }
}
