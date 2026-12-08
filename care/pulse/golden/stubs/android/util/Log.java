package android.util;
/** stub: a failure inside the old code must not pass silently in the harness */
public final class Log { public static int w(String tag, String msg, Throwable t) { throw new RuntimeException(tag + ": " + msg, t); } }
