package com.meridian.shell;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The one shell runner the old class b used (b.a, b.d, b.e, b.f) and the elevation binder it asked first (g).
 * Profile watch and the game bubble both call this. Core is asked first, by one of its typed operations (runOp, the name and
 * arguments from Core's catalog, meridian.phone.elevation Scripts.java; never a command); a null answer falls through to
 * rish, then Termux bash, then su, which run the same command as this app. A process that starts and prints nothing
 * returns "" and is not retried.
 */
public final class ShellRun {
    private static final String ELEV_DESC = "com.meridian.core.elevation.IElevationService";
    private static final String ELEV_BIND = "com.meridian.core.elevation.BIND";
    private static final String CORE_PKG = "com.meridian.core";
    private static final Object LOCK = new Object();
    private static volatile Context app;
    private static volatile IBinder binder;
    private static volatile boolean bound;
    private static volatile CountDownLatch latch = new CountDownLatch(1);
    private static volatile String err;
    private static final ServiceConnection CONN = new ServiceConnection() {
        @Override public void onBindingDied(ComponentName name) { binder = null; bound = false; latch = new CountDownLatch(1); }
        @Override public void onNullBinding(ComponentName name) { binder = null; latch.countDown(); }
        @Override public void onServiceConnected(ComponentName name, IBinder b) { binder = b; latch.countDown(); }
        @Override public void onServiceDisconnected(ComponentName name) { binder = null; latch = new CountDownLatch(1); }
    };

    private ShellRun() { }

    /** g.a, once a service has a context. */
    public static void attach(Context c) {
        if (c == null) return;
        app = c.getApplicationContext();
        bind();
    }

    /** b.a */
    public static boolean ready() {
        if (state() == 1) return true;
        if (rishPath() != null) return true;
        if (hasSu()) return true;
        return new File("/data/data/com.termux/files/usr/bin/bash").canExecute()
            && new File("/data/data/com.termux/files/home/rish").exists();
    }

    /** b.d. op and args: Core's operation; cmd: the same command for the local fallbacks. timeoutSec bounds the read and the wait. */
    public static String run(int timeoutSec, String op, String[] args, String cmd) {
        return run(timeoutSec, op, args, cmd, new Cancellation());
    }

    /** Cancellable variant used by short-lived overlay probes. */
    public static String run(int timeoutSec, String op, String[] args, String cmd, Cancellation cancellation) {
        if (cancellation == null || cancellation.isCancelled()) return null;
        String elev = elevText(op, args);
        if (cancellation.isCancelled() || Thread.currentThread().isInterrupted()) return null;
        if (elev != null) return elev;
        ArrayList<String[]> tries = new ArrayList<String[]>();
        String rish = rishPath();
        if (rish != null) tries.add(new String[] { rish, "-c", cmd });
        File bash = new File("/data/data/com.termux/files/usr/bin/bash");
        if (bash.canExecute()) {
            String q = quote(cmd);
            String script = "RISH=\"$HOME/rish\"; [ -x \"$RISH\" ] || RISH=\"$HOME/bin/rish\"; if [ -x \"$RISH\" ]; then \"$RISH\" -c "
                + q + "; elif command -v su >/dev/null 2>&1; then su -c " + q + "; else exit 127; fi";
            tries.add(new String[] { bash.getPath(), "-lc", script });
        }
        if (!cancellation.isCancelled() && hasSu()) tries.add(new String[] { "su", "-c", cmd });
        if (tries.isEmpty()) return null;
        for (int i = 0; i < tries.size() && !cancellation.isCancelled(); i++) {
            String out = process(tries.get(i), timeoutSec, cancellation);
            if (cancellation.isCancelled() || Thread.currentThread().isInterrupted()) return null;
            if (out != null) return out;
        }
        return null;
    }

    /** Owns the one local process started for a cancellable shell operation. */
    public static final class Cancellation {
        private final AtomicBoolean cancelled = new AtomicBoolean(false);
        private final AtomicReference<Process> active = new AtomicReference<Process>();

        public boolean isCancelled() { return cancelled.get(); }

        void track(Process process) throws InterruptedException {
            if (cancelled.get()) {
                process.destroy();
                throw new InterruptedException("Shell operation cancelled");
            }
            if (!active.compareAndSet(null, process)) {
                process.destroy();
                throw new IllegalStateException("A shell process is already active");
            }
            if (cancelled.get()) {
                if (active.compareAndSet(process, null)) process.destroy();
                throw new InterruptedException("Shell operation cancelled");
            }
        }

        void clear(Process process) {
            if (process != null) active.compareAndSet(process, null);
        }

        public void cancel() {
            cancelled.set(true);
            Process process = active.getAndSet(null);
            if (process != null) process.destroy();
        }
    }

    private static String quote(String s) {
        if (s == null) s = "";
        return "'" + s.replace("'", "'\"'\"'") + "'";
    }

    private static String rishPath() {
        String[] paths = {
            "/data/data/com.termux/files/home/rish",
            "/data/data/com.termux/files/home/bin/rish",
            "/data/data/com.termux/files/usr/bin/rish",
            "/data/data/com.termux/files/home/shizuku/rish"
        };
        for (int i = 0; i < paths.length; i++) if (new File(paths[i]).canExecute()) return paths[i];
        return null;
    }

    private static boolean hasSu() {
        try {
            Process p = Runtime.getRuntime().exec(new String[] { "sh", "-c", "command -v su" });
            if (!p.waitFor(2, TimeUnit.SECONDS)) { p.destroy(); return false; }
            return p.exitValue() == 0;
        } catch (Exception e) { return false; }
    }

    private static String process(String[] argv, int timeoutSec, Cancellation cancellation) {
        Process process = null;
        BufferedReader reader = null;
        Thread drain = null;
        StringBuilder output = new StringBuilder();
        try {
            if (cancellation.isCancelled() || Thread.currentThread().isInterrupted()) return null;
            process = new ProcessBuilder(argv).redirectErrorStream(true).start();
            cancellation.track(process);
            final Process owned = process;
            reader = new BufferedReader(new InputStreamReader(process.getInputStream()));
            final BufferedReader input = reader;
            drain = new Thread(() -> {
                try {
                    char[] buffer = new char[0x1000];
                    for (int n; (n = input.read(buffer)) >= 0; ) {
                        synchronized (output) {
                            int room = 0x30d40 - output.length();
                            if (room <= 0) break;
                            output.append(buffer, 0, Math.min(n, room));
                        }
                    }
                } catch (Exception ignored) { }
            }, "game-bubble-shell-output");
            drain.setDaemon(true);
            drain.start();
            if (!owned.waitFor(Math.max(1, timeoutSec), TimeUnit.SECONDS)) owned.destroy();
            if (owned.isAlive() && !owned.waitFor(250L, TimeUnit.MILLISECONDS)) owned.destroyForcibly();
            drain.join(500L);
            if (drain.isAlive()) {
                try { input.close(); } catch (Exception ignored) { }
                drain.join(200L);
            }
            if (cancellation.isCancelled() || Thread.currentThread().isInterrupted()) return null;
            synchronized (output) { return output.toString(); }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception e) {
            return null;
        } finally {
            cancellation.clear(process);
            if (process != null && process.isAlive()) process.destroy();
            if (reader != null) try { reader.close(); } catch (Exception ignored) { }
        }
    }

    private static String elevText(String op, String[] args) {
        Out f = elevRun(op, args);
        if (f == null) return null;
        String extra = "";
        if (!f.err.isEmpty()) {
            String sep = "\n";
            if (f.out.endsWith("\n") || f.out.isEmpty()) sep = "";
            extra = sep + f.err;
        }
        return f.out + extra;
    }

    /* IElevationService.runOp, the 8th call in the .aidl (FIRST_CALL_TRANSACTION + 7) */
    private static Out elevRun(String op, String[] args) {
        if (state() != 1) return null;
        IBinder b = binder();
        if (b == null) return null;
        Parcel d = Parcel.obtain(), reply = Parcel.obtain();
        try {
            d.writeInterfaceToken(ELEV_DESC);
            d.writeString(op);
            d.writeStringArray(args);
            b.transact(8, d, reply, 0);
            reply.readException();
            if (reply.readInt() == 0) return null;
            Out o = new Out();
            o.code = reply.readInt();
            String out = reply.readString();
            String errS = reply.readString();
            o.out = out == null ? "" : out;
            o.err = errS == null ? "" : errS;
            return o;
        } catch (Exception e) { return null; }
        finally { d.recycle(); reply.recycle(); }
    }

    private static int state() {
        IBinder b = binder();
        if (b == null) { err = "no binder: Core not installed, not running, or bind refused"; return -1; }
        err = null;
        b = binder();
        Parcel d = Parcel.obtain(), reply = Parcel.obtain();
        try {
            d.writeInterfaceToken(ELEV_DESC);
            b.transact(1, d, reply, 0);
            reply.readException();
            return reply.readInt();
        } catch (Exception e) { err = e.toString(); return -1; }
        finally { d.recycle(); reply.recycle(); }
    }

    private static IBinder binder() {
        IBinder b = binder;
        if (b != null && b.isBinderAlive()) return b;
        bind();
        if (Looper.myLooper() == Looper.getMainLooper()) return null;
        try { latch.await(0xbb8L, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); /* The exception clears the interrupt flag; put it back so the caller can stop. https://docs.oracle.com/javase/tutorial/essential/concurrency/interrupt.html */ }
        b = binder;
        return b != null && b.isBinderAlive() ? b : null;
    }

    private static void bind() {
        synchronized (LOCK) {
            Context ctx = app;
            if (ctx == null || bound) return;
            try { ctx.getPackageManager().getPackageInfo(CORE_PKG, 0); }
            catch (Exception e) { return; }
            try {
                Intent i = new Intent(ELEV_BIND);
                i.setPackage(CORE_PKG);
                latch = new CountDownLatch(1);
                bound = ctx.bindService(i, CONN, Context.BIND_AUTO_CREATE);
            } catch (Exception e) { bound = false; }
        }
    }

    private static final class Out { int code; String out = ""; String err = ""; }
}
