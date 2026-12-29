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
import meridian.core.work.TermuxWire;
import meridian.phone.termuxjobs.RunCommand;

/**
 * Core's way into Termux. One open line (TermuxWire; the small Rust program native/wire at its other end, run from Core's own
 * library folder) carries every command. It is started once through RUN_COMMAND (phone/termux-jobs RunCommand names its
 * extras) and started again when it is gone. Where that program cannot run in Termux, each command goes through RUN_COMMAND
 * by itself: a job with its answer through TermuxDone, a job whose output streams back (TermuxStream), a command with no
 * answer. wireState() says which way it is, and why.
 */
final class TermuxRunner {
    private TermuxRunner() { }

    /* Each PendingIntent gets its own request code; the start is random, so codes still held by Android from before a
       restart are not met again. */
    static final AtomicInteger REQ = new AtomicInteger(new SecureRandom().nextInt());
    /** app:id -> the pid of a streaming job, so cancel can stop it */
    static final Map<String, Integer> PIDS = new ConcurrentHashMap<>();

    /* ---------------------------------------------------------------- the open line */
    static final String WIRE = "libmeridian_wire.so";
    /** a line that could not run in Termux is tried again after this */
    private static final long WIRE_REST_MS = 10 * 60000L;
    private static final Object WIRE_LOCK = new Object();
    private static volatile TermuxWire wire;
    private static volatile String wireWhy = "not used yet";
    private static volatile long wireRest;
    /** app:id -> its line and its number there */
    private static final Map<String, OnWire> ON = new ConcurrentHashMap<>();
    private static final class OnWire { final TermuxWire w; final int id; OnWire(TermuxWire w, int id) { this.w = w; this.id = id; } }

    /** "" while commands go over the open line, else why they do not */
    static String wireState() { TermuxWire w = wire; return w != null && w.alive() ? "" : wireWhy; }

    /** The open line, started when there is none; null when it cannot run in Termux (then the old way is used). Silent and
     *  Refused go up: Termux itself did not answer, and the old way would not either. */
    private static TermuxWire wire(Context c, int acceptMs) throws TermuxWire.Silent, TermuxWire.Refused {
        TermuxWire w = wire;
        if (w != null && w.ready()) return w;
        if (android.os.SystemClock.elapsedRealtime() < wireRest) return null;
        synchronized (WIRE_LOCK) {
            w = wire;
            if (w != null && w.ready()) return w;
            final String file = c.getApplicationInfo().nativeLibraryDir + "/" + WIRE;
            try {
                if (!new java.io.File(file).isFile()) throw new java.io.IOException(WIRE + " is not in this Core");
                allowed(c);
                wire = w = TermuxWire.open((port, token) -> intentRun(c, TermuxWire.BOOT, new String[] { file, String.valueOf(port), token }), acceptMs);
                wireWhy = "closed"; return w;
            } catch (TermuxWire.Silent | TermuxWire.Refused e) { wireWhy = e.getMessage(); throw e; }
            catch (java.io.IOException e) {
                wireWhy = String.valueOf(e.getMessage()); wireRest = android.os.SystemClock.elapsedRealtime() + WIRE_REST_MS;
                android.util.Log.w("MeridianWork", "the open line to Termux is not used: " + wireWhy);
                return null;
            }
        }
    }

    /** One job over the line; null when there is no line. apart: its two outputs come back by themselves (text, errText). */
    private static final int TAIL = 0, APART = 1, WHOLE = 2;
    private static Streamed overWire(Context c, String key, String script, TermuxStream.Listener l, int acceptMs, int kind) { return overWire(c, null, key, script, l, acceptMs, kind); }
    private static Streamed overWire(Context c, TermuxWire on, String key, String script, TermuxStream.Listener l, int acceptMs, int kind) {
        Streamed out = new Streamed();
        try {
            for (int go = 0; go < 2; go++) {
                final TermuxWire w = go == 0 && on != null ? on : wire(c, acceptMs);
                if (w == null) return null;
                TermuxStream.Listener hear = new TermuxStream.Listener() {
                    public void pid(int id) {
                        if (key != null) { ON.put(key, new OnWire(w, id)); if (WorkService.cancellationRequested(key)) cancel(c, key); }
                        if (l != null) l.pid(id);
                    }
                    public void text(String s) { if (l != null) l.text(s); }
                };
                TermuxWire.Result r;
                try { r = kind == APART ? w.apart(script, hear) : kind == WHOLE ? w.whole(script) : w.run(script, 0, 100, hear); }
                finally { if (key != null) ON.remove(key); }
                if (r.unsent && go == 0) continue;   /* the line went before Termux had the job: once more, on a new one */
                out.code = r.code; out.text = r.text; out.errText = r.errText; out.err = r.err; out.cancelled = r.stopped;
                return out;
            }
        } catch (TermuxWire.Silent | TermuxWire.Refused e) { out.err = e.getMessage(); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); out.err = "Core stopped before this job ended. Start it again."; }
        return out;
    }

    /** a job whose two outputs come back apart, on the calling worker thread; null when no line is open now. It opens none: when
     *  Termux refuses commands from outside (allow-external-apps), only the answer to a RUN_COMMAND of its own says so, and
     *  Setup asks with exactly such a job */
    static Streamed apart(Context c, String key, String script) {
        if (WorkService.cancellationRequested(key)) { Streamed s = new Streamed(); s.cancelled = true; return s; }
        TermuxWire w = wire;
        if (w == null || !w.ready()) return null;
        return overWire(c, key, script, null, 30000, APART);
    }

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

    /** a window of Termux that shows something to the owner; look: it is the one he sees when he opens Termux. Termux itself is not
     *  opened. null when Termux took it */
    static String window(Context c, String name, String script, boolean look) {
        try {
            allowed(c);
            c.startService(intent(new String[] { "-c", script }).putExtra("com.termux.RUN_COMMAND_BACKGROUND", false).putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", look ? "2" : "3")
                .putExtra("com.termux.RUN_COMMAND_SHELL_NAME", name).putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", name));
            return null;
        } catch (Throwable t) { return String.format(REFUSED, t.getMessage()); }
    }

    /** RUN_COMMAND with no answer; null when Termux took it */
    static String fire(Context c, String script, String[] extra) {
        TermuxWire w = wire;
        return extra == null && w != null && w.tell(script) ? null : intentRun(c, script, extra);
    }

    private static String intentRun(Context c, String script, String[] extra) {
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
    static final class Streamed { int code = -1; String text = "", errText = "", err = ""; boolean cancelled; }

    /* ---------------------------------------------------------------- the line with the fast cores
       A process keeps the cores its place on the screen had when it was born. The ordinary line may have been born with Core in
       the background; a second one, born while a Meridian app is on the screen (bus/link NearTermux), has the phone's four
       fastest cores, and so has every model it starts. It is kept as long as it lives, and used only for starting models. */
    private static volatile TermuxWire quick;
    private static volatile long quickRest;
    private static final long QUICK_REST_MS = 45000;
    private static final String FOUR = TermuxWire.FAST + "sed -n 's/^Cpus_allowed_list:[[:space:]]*//p' /proc/self/status";
    private static TermuxWire quick(Context c) {
        TermuxWire w = quick;
        if (w != null && w.ready()) return w;
        if (android.os.SystemClock.elapsedRealtime() < quickRest) return null;
        synchronized (FOUR) {
            w = quick; if (w != null && w.ready()) return w;
            quickRest = android.os.SystemClock.elapsedRealtime() + QUICK_REST_MS;
            final String file = c.getApplicationInfo().nativeLibraryDir + "/" + WIRE;
            try {
                if (!new java.io.File(file).isFile()) return null;
                w = TermuxWire.open((port, token) -> intentRun(c, TermuxWire.BOOT, new String[] { file, String.valueOf(port), token }), 4000);
                int n = TermuxWire.cores(w.run(FOUR, 0, 100, null).text);
                if (n >= 4) return quick = w;
                android.util.Log.i("MeridianWork", "no Meridian app lends Termux its place now: " + n + " of the four fastest cores");
                w.close();
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            catch (Exception e) { android.util.Log.w("MeridianWork", "the line with the fast cores did not open: " + e.getMessage()); }
            return null;
        }
    }
    /** stream() for a script that starts a model: over the line with the fast cores when there is one */
    static Streamed demanding(Context c, String key, String script, TermuxStream.Listener l, int acceptMs) {
        TermuxWire w = quick(c);
        if (w == null) return stream(c, key, script, l, acceptMs);
        Streamed over = overWire(c, w, key, script, l, acceptMs, TAIL);
        return over != null ? over : stream(c, key, script, l, acceptMs);
    }

    /** fire() for a script that starts a model */
    static String fireDemanding(Context c, String script) { TermuxWire w = quick(c); return w != null && w.tell(script) ? null : fire(c, script, null); }

    static Streamed stream(Context c, String key, String script, TermuxStream.Listener l, int acceptMs) {
        Streamed out = new Streamed();
        if (key != null && WorkService.cancellationRequested(key)) { out.cancelled = true; return out; }
        Streamed over = overWire(c, key, script, l, acceptMs, TAIL);
        return over != null ? over : byItself(c, key, script, l, acceptMs, TermuxStream.CAP);
    }

    /** a job of Core's own whose output Core reads: all of it (TermuxStream.WHOLE), where stream() keeps only the end */
    static Streamed whole(Context c, String script, int acceptMs) {
        Streamed over = overWire(c, null, script, null, acceptMs, WHOLE);
        return over != null ? over : byItself(c, null, script, null, acceptMs, TermuxStream.WHOLE);
    }

    /** What a command costs, measured now: the middle of ten on the open line, and one that goes to Termux by itself. */
    static String measure(Context c) {
        final int N = 10; long[] t = new long[N]; String why = "";
        for (int i = -1; i < N && why.isEmpty(); i++) {   /* the first one may have to start the line and is not counted */
            long a = System.nanoTime();
            Streamed s = overWire(c, null, "true", null, 30000, TAIL);
            if (s == null) why = wireState(); else if (!s.err.isEmpty()) why = s.err;
            if (i >= 0) t[i] = System.nanoTime() - a;
        }
        java.util.Arrays.sort(t);
        long a = System.nanoTime();
        Streamed s = byItself(c, null, "true", null, 30000, TermuxStream.CAP);
        long alone = System.nanoTime() - a;
        return "LINE_US=" + (why.isEmpty() ? t[N / 2] / 1000 : 0) + "\nALONE_US=" + (s.err.isEmpty() ? alone / 1000 : 0) + "\nWHY=" + (why.isEmpty() ? s.err : why).replace('\n', ' ') + "\n";
    }

    /** the way without the line: this one command through RUN_COMMAND, its output over a socket of its own */
    private static Streamed byItself(Context c, String key, String script, TermuxStream.Listener l, int acceptMs, int cap) {
        Streamed out = new Streamed();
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
            }, cap);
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

    /** a job on the open line stands still, or goes on; false when it is not on the line (then it cannot be paused) */
    static boolean hold(String key, boolean on) {
        OnWire w = ON.get(key);
        return w != null && w.w.hold(w.id, on);
    }

    /** stops a streaming job in Termux (its pid and its children) */
    static void cancel(Context c, String key) {
        OnWire on = ON.get(key);
        if (on != null) { on.w.stop(on.id); return; }
        Integer pid = PIDS.remove(key);
        if (pid != null) fire(c, "kill -TERM " + pid + " 2>/dev/null; pkill -TERM -P " + pid + " 2>/dev/null; true", null);
    }
}
