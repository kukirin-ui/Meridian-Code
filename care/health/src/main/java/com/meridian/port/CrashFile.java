package com.meridian.port;

import java.io.PrintWriter;
import java.io.StringWriter;

/** The name and the text of one crash file in Download. The MediaStore write lives next to it, on the phone. */
public final class CrashFile {
    private CrashFile() { }

    public static String name(String app, long time) {
        String a = app == null || app.isEmpty() ? "app" : app;
        return "meridian-" + a + "-crash-" + time + ".txt";
    }

    /** Android notes a crash a moment after the app wrote its own file: is this end the one that file, with its stack, is about? */
    public static boolean told(long stackAt, long endAt) { return stackAt > 0 && endAt >= stackAt - 1000 && endAt - stackAt < 5000; }

    /** Android's own tidying: a page's helper process nobody needs any more. It is no crash and gets no record */
    public static boolean tidied(CharSequence android) { return android != null && android.toString().contains("isolated not needed"); }

    /** Android's reason, then the stack. A thrown exception's stack includes its message. */
    public static String text(Throwable e, String reason) {
        StringWriter s = new StringWriter();
        if (e != null) e.printStackTrace(new PrintWriter(s));
        return text(reason, s.toString());
    }

    /** the same with the app's version in front: the repair loop (tools/repair) compares it with the source it has */
    public static String text(Throwable e, String reason, String version, long code) { return "Version: " + version + " (" + code + ")\n" + text(e, reason); }

    public static String text(String reason, String stack) {
        StringBuilder b = new StringBuilder();
        if (reason != null && !reason.isEmpty()) b.append("Android: ").append(reason).append("\n\n");
        if (stack != null) b.append(stack);
        return b.toString();
    }
}
