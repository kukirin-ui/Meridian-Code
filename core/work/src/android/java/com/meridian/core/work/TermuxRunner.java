package com.meridian.core.work;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;

import java.io.BufferedReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.SecureRandom;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import meridian.core.work.TermuxStream;
import meridian.phone.termuxjobs.RunCommand;

/**
 * Core's way into Termux (RUN_COMMAND; phone/termux-jobs RunCommand names its extras): a job with its answer through
 * TermuxDone, a job whose output streams back to Core while it runs (TermuxStream), a command with no answer, and a command
 * Core waits for itself (the wake's facts). The old WorkService's Termux part.
 */
final class TermuxRunner {
    private TermuxRunner() { }

    /* Each PendingIntent gets its own request code; the start is random, so codes still held by Android from before a
       restart are not met again. */
    static final AtomicInteger REQ = new AtomicInteger(new SecureRandom().nextInt());
    /** app:id -> the pid of a streaming job, so cancel can stop it */
    static final Map<String, Integer> PIDS = new ConcurrentHashMap<>();

    /** Termux's run permission for Core: granted through Core's own helper when missing (worker thread only) */
    static void allowed(Context c) {
        if (c.checkSelfPermission("com.termux.permission.RUN_COMMAND") == PackageManager.PERMISSION_GRANTED) return;
        Elev.run(c, "pm grant " + c.getPackageName() + " com.termux.permission.RUN_COMMAND");
    }

    /** Used only to migrate legacy watcher snapshots that predate the durable Termux-posture flag. */
    static boolean installed(Context c) {
        try { c.getPackageManager().getPackageInfo(RunCommand.PACKAGE, 0); return true; }
        catch (Exception ignored) { return false; }
    }

    private static Intent intent(String[] args) {
        return new Intent(RunCommand.ACTION).setClassName(RunCommand.PACKAGE, RunCommand.SERVICE)
            .putExtra(RunCommand.PATH, RunCommand.BASH).putExtra(RunCommand.ARGUMENTS, args)
            .putExtra("com.termux.RUN_COMMAND_WORKDIR", RunCommand.HOME).putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
    }

    static final String REFUSED = "Termux did not take the job (%s). Allow Meridian Core to run Termux commands in Android settings.";

    /** a job whose answer TermuxDone writes; null when Termux took it, else why not */
    static String start(Context c, String app, String id, String script) {
        try {
            Intent done = new Intent(c, TermuxDone.class).putExtra("app", app).putExtra("id", id);
            PendingIntent pi = PendingIntent.getBroadcast(c, REQ.getAndIncrement(), done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            c.startService(intent(new String[] { "-c", script }).putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pi));
            return null;
        } catch (Throwable t) { return String.format(REFUSED, t.getMessage()); }
    }

    /** RUN_COMMAND with no answer; null when Termux took it */
    static String fire(Context c, String script, String[] extra) {
        try {
            String[] args = new String[2 + (extra == null ? 0 : extra.length)];
            args[0] = "-c"; args[1] = script;
            if (extra != null) System.arraycopy(extra, 0, args, 2, extra.length);
            c.startService(intent(args));
            return null;
        } catch (Throwable t) { return String.format(REFUSED, t.getMessage()); }
    }

    /** a job's output streamed back while it runs (blocks the calling worker thread until it ends); key = app:id, or null
     *  for Core's own. err: why it did not run, else "". */
    static final class Streamed { int code = -1; String text = "", err = ""; boolean cancelled; }

    static Streamed stream(Context c, String key, String script, TermuxStream.Listener l, int acceptMs) {
        Streamed out = new Streamed();
        if (key != null && WorkService.cancellationRequested(key)) { out.cancelled = true; return out; }
        ServerSocket ss; String token;
        try {
            ss = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1"));
            ss.setSoTimeout(acceptMs);
            token = TermuxStream.token();
            allowed(c);
            if (key != null && WorkService.cancellationRequested(key)) {
                out.cancelled = true;
                ss.close();
                return out;
            }
            String e = fire(c, TermuxStream.wrap(TermuxStream.NC) + ss.getLocalPort(), new String[] { "meridian", script, token });
            if (e != null) { try { ss.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } out.err = e; return out; }
        } catch (Throwable t) { out.err = "Core could not open the job's channel (" + t.getMessage() + ")."; return out; }
        Socket so = null;
        try {
            BufferedReader rd = null;
            for (int i = 0; i < 3 && rd == null; i++) {   // only the job's own connection counts
                so = ss.accept();
                so.setSoTimeout(acceptMs);                 // untrusted peers get only the handshake window
                try {
                    rd = TermuxStream.accept(so.getInputStream(), token);
                } catch (java.net.SocketTimeoutException timeout) {
                    try { so.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
                    so = null;
                    continue;
                }
                if (rd == null) {
                    try { so.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
                    so = null;
                } else so.setSoTimeout(0);                 // only the authenticated job may stream without a deadline
            }
            if (rd == null) throw new java.io.IOException("wrong token");
            final boolean[] hadPid = { false };
            TermuxStream.Result r = TermuxStream.read(rd, new TermuxStream.Listener() {
                public void pid(int pid) {
                    if (key != null) {
                        PIDS.put(key, pid); hadPid[0] = true;
                        /* Cancellation can arrive before Termux has emitted its PID. Re-check immediately after registration. */
                        if (WorkService.cancellationRequested(key)) cancel(c, key);
                    }
                    if (l != null) l.pid(pid);
                }
                public void text(String s) { if (l != null) l.text(s); }
            });
            out.code = r.code; out.text = r.text;
            out.cancelled = key != null && (WorkService.cancellationRequested(key) || hadPid[0] && !PIDS.containsKey(key));
        } catch (java.net.SocketTimeoutException t) {
            out.err = "Termux did not start the job. Open Termux once, then try again.";
        } catch (Throwable t) { out.err = t.getClass().getSimpleName() + ": " + t.getMessage(); }
        finally {
            if (key != null) PIDS.remove(key);
            try { if (so != null) so.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            try { ss.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
        return out;
    }

    /** stops a streaming job in Termux (its pid and its children) */
    static void cancel(Context c, String key) {
        Integer pid = PIDS.remove(key);
        if (pid != null) fire(c, "kill -TERM " + pid + " 2>/dev/null; pkill -TERM -P " + pid + " 2>/dev/null; true", null);
    }
}
