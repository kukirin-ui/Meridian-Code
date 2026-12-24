package meridian.core.work;

import java.util.Locale;

/**
 * 3.0.00 the rules behind Wake (plain Java, tested on the JVM): the shell command that opens a family app, the values it may
 * carry, and when Core may close an app again.
 */
public final class WakeCmd {
    private WakeCmd() { }

    /** one open per app at most this often: a burst of messages to one app opens it once */
    public static final long QUIET_MS = 4000;
    /** after the asking app is brought back, the app that did the work is closed this much later (when Core opened it) */
    public static final long RELEASE_AFTER_MS = 2500;

    /** a value safe on a shell line: letters, digits, dot, dash, underscore; anything else is dropped; at most 40 characters */
    public static String safe(String s) {
        String t = s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "");
        return t.length() > 40 ? t.substring(0, 40) : t;
    }

    /**
     * Opens the package's launcher screen as the shell (Core's helper): not limited by Android's rule against apps starting
     * screens from the background. The app reads why (meridian.wake = the message kind) and who asked (meridian.from).
     * null when the package is not a family package name.
     */
    public static String open(String pkg, String kind, String from) {
        if (pkg == null || !pkg.matches("com\\.meridian\\.[a-z.]+")) return null;
        return "am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p " + pkg
            + " -f 0x10000000 --es meridian.wake " + orNone(safe(kind)) + " --es meridian.from " + orNone(safe(from));
    }

    /** closes an app (its process ends; its jobs in Core and Termux go on): only the family packages */
    public static String close(String pkg) {
        if (pkg == null || !pkg.matches("com\\.meridian\\.[a-z.]+") || "com.meridian.core".equals(pkg)) return null;
        return "am force-stop " + pkg;
    }

    /**
     * Core closes an app after its work only when Core opened it for that work, the owner is not using it now, and it is not
     * Core: an app the owner opened stays open.
     */
    public static boolean mayClose(String app, boolean openedByCore, boolean inFront) {
        return app != null && !"core".equals(app) && openedByCore && !inFront;
    }

    /** is the app on the screen, by the package seen there last; null (Android did not say) counts as yes: an app the owner may be
     *  looking at is never closed on a guess */
    public static boolean mayBeInFront(String pkg, String seen) { return seen == null || seen.equals(pkg); }

    /** "am start" reports a failure in its output even with exit 0 */
    public static boolean started(int code, String out, String err) {
        String o = (out == null ? "" : out) + "\n" + (err == null ? "" : err);
        return code == 0 && !o.contains("Error") && !o.contains("Exception") && !o.contains("unable to resolve");
    }

    private static String orNone(String s) { return s.isEmpty() ? "none" : s; }
}
