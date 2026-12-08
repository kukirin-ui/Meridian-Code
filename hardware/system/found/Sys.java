// found: clean-meridian@5cc46d7 shared/java/port/com/meridian/port/Sys.java, whole file (lines 1-83)
package com.meridian.port;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.view.View;
import android.view.inputmethod.InputMethodManager;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * 2.5.1: the phone readings each app's MeridianPhone bridge needs without Core. read() is Chat's SysRead.read (same rules):
 * only /proc/meminfo and files under /sys/, no "..", at most 8 KB, "" on any error. Gaming, Parallel and NullCloud call them from
 * MeridianPhone.sysRead and batteryTemp (their smali bridge), so CPU clocks, memory and temperatures work in each app on its own.
 * batteryTemp() is Chat's SysRead.batteryTemp: the battery temperature in tenths of a degree, -1000 when unknown.
 * hideKeyboard() closes the soft keyboard (NullCloud's MeridianPhone.hideKeyboard).
 * 2.5.1 team: the rules are checked again on the real path (symlinks resolved), so a link under /sys/ that points outside
 * /sys/ is refused, and at most 8 KB is read from the file (not the whole file). Chat's SysRead.read calls this method.
 * Tested by tests/sysreadtest.sh.
 */
public final class Sys {
    private Sys() { }

    static final String MEMINFO = "/proc/meminfo";
    static final String SYS = "/sys/";
    static final int MAX = 8192;

    public static String read(String path) {
        return read(path, MEMINFO, SYS);
    }

    /** The rules with the allowed file and folder as parameters, so tests/sysreadtest.sh can use a temporary folder. */
    static String read(String path, String meminfo, String sysRoot) {
        if (path == null || path.contains("..")) return "";
        if (!allowed(path, meminfo, sysRoot)) return "";
        try {
            Path real = Paths.get(path).toRealPath();
            if (!allowed(real.toString(), meminfo, sysRoot)) return "";
            byte[] b = new byte[MAX];
            int n = 0;
            InputStream in = Files.newInputStream(real);
            try {
                int r;
                while (n < MAX && (r = in.read(b, n, MAX - n)) > 0) n += r;
            } finally {
                in.close();
            }
            return new String(b, 0, n);
        } catch (Throwable t) {
            return "";
        }
    }

    private static boolean allowed(String p, String meminfo, String sysRoot) {
        return p.equals(meminfo) || p.startsWith(sysRoot);
    }

    public static int batteryTemp(Context c) {
        try {
            Intent i = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            return i != null ? i.getIntExtra("temperature", -1000) : -1000;
        } catch (Throwable t) {
            return -1000;
        }
    }

    public static void hideKeyboard(final Activity a) {
        if (a == null) return;
        a.runOnUiThread(new Runnable() { public void run() {
            try {
                View v = a.getCurrentFocus();
                if (v == null) v = a.getWindow().getDecorView();
                InputMethodManager m = (InputMethodManager) a.getSystemService(Activity.INPUT_METHOD_SERVICE);
                if (m != null) m.hideSoftInputFromWindow(v.getWindowToken(), 0);
            } catch (Throwable t) { }
        } });
    }
}
