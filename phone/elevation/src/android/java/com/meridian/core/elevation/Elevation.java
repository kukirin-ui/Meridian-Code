// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

import io.github.muntashirakon.adb.android.AdbMdns;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.MainThread;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.meridian.core.elevation.net.HelperClient;
import com.meridian.core.elevation.pair.AdbConnectionManager;
import com.meridian.core.elevation.pair.PairingSession;
import com.meridian.core.elevation.server.AppPriority;
import com.meridian.core.elevation.server.HelperStarter;
import com.meridian.core.elevation.store.AdbKeyStore;
import com.meridian.core.elevation.util.CommandLog;
import meridian.phone.elevation.HelperMode;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Public façade of the elevation engine. Family apps bind to
 * {@link ElevationService}; Core's own UI talks to this class directly.
 *
 * <p>States: {@link #STATE_UNSUPPORTED}, {@link #STATE_IDLE},
 * {@link #STATE_PAIRED}, {@link #STATE_CONNECTED}, {@link #STATE_RUNNING}.
 *
 * <p>Once the helper answers on this phone, Wi-Fi can be off. The helper is a
 * local process. It does not use the internet. Wireless debugging is needed
 * once to start it, and again after a reboot. A remote host cannot start the
 * phone's debugging daemon.
 *
 * <p>The shell uid can set standby, the Doze whitelist, game mode, and
 * background app ops. It cannot set CPU or GPU clocks.
 */
public final class Elevation {
    /** Never set since minSdk 30. Kept so binder clients that compare against it still compile. */
    public static final int STATE_UNSUPPORTED = -2;
    public static final int STATE_IDLE = -1;
    public static final int STATE_PAIRED = 0;
    public static final int STATE_CONNECTED = 1;
    public static final int STATE_RUNNING = 2;

    public interface Listener {
        @MainThread void onStateChanged(int state, @Nullable String detail);
    }

    /** Called on a background thread when {@link #pair(String, PairCallback)} finishes. */
    public interface PairCallback {
        void onResult(boolean ok, @Nullable String detail);
    }

    /** Fired after every privileged command (any thread). */
    public interface CommandHook {
        void onCommand(@NonNull String callerPkg, @NonNull String op, int exit);
    }

    private static volatile Elevation INSTANCE;

    public static Elevation get(@NonNull Context context) {
        if (INSTANCE == null) {
            synchronized (Elevation.class) {
                if (INSTANCE == null) INSTANCE = new Elevation(context.getApplicationContext());
            }
        }
        return INSTANCE;
    }

    private final Context app;
    private final AdbKeyStore keyStore;
    private final CommandLog log;
    private final SharedPreferences prefs;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    @Nullable private volatile AdbConnectionManager manager;
    @Nullable private HelperClient helper;
    @Nullable private volatile PairingSession pairingSession;
    @Nullable private Listener listener;
    @Nullable private CommandHook commandHook;
    private volatile int state = STATE_IDLE;
    /** HelperMode.ROOT or SHELL, chosen once per Core process before any connect (null while su is being asked) */
    @Nullable private volatile String mode;
    @Nullable private volatile String endpoint;
    private final AtomicBoolean connecting = new AtomicBoolean(false);
    private final AtomicLong pairingRequests = new AtomicLong();
    private final AtomicLong forgetRequests = new AtomicLong();
    /* 2.5.8: a tap on "Connect over USB" while another attempt runs is kept and runs right after it, never dropped */
    private volatile boolean usbWanted;
    private final Runnable watchTick = new Runnable() {
        @Override public void run() {
            if (state != STATE_CONNECTED && state != STATE_RUNNING) return;
            if (connecting.get()) {
                main.postDelayed(watchTick, 4_000L);
                return;
            }
            io.execute(() -> {
                if (state != STATE_CONNECTED && state != STATE_RUNNING) return;
                if (connecting.get()) {
                    main.postDelayed(watchTick, 4_000L);
                    return;
                }
                // The helper listens on a local socket. A dead debugging
                // socket must not stop it, or turning Wi-Fi off kills access.
                if (state == STATE_RUNNING && helperAnswers()) {
                    main.postDelayed(watchTick, 4_000L);
                    return;
                }
                if (state == STATE_CONNECTED && adbLive()) {
                    main.postDelayed(watchTick, 4_000L);
                    return;
                }
                boolean adb = adbLive();
                boolean helperWasUp = state == STATE_RUNNING;
                // A failed ping only means our socket broke. The helper may still be
                // alive, so drop the socket (no "shutdown") and attach again first.
                dropHelper();
                lastAttachFail = 0L;
                if (ensureAttached()) {
                    main.postDelayed(watchTick, 4_000L);
                    return;
                }
                if (HelperMode.ROOT.equals(mode)) {
                    /* root mode needs no ADB link and nobody to tap: start the root helper again */
                    setState(STATE_IDLE, LinkTokens.HELPER_STOPPED);
                    connectAndStart(5_000L);
                    return;
                }
                int next = prefs.getBoolean("paired", false) ? STATE_PAIRED : STATE_IDLE;
                setState(next, helperWasUp && adb ? LinkTokens.HELPER_STOPPED : "connection dropped");
            });
        }
    };

    private Elevation(Context app) {
        this.app = app;
        this.keyStore = new AdbKeyStore(app);
        this.log = new CommandLog(app);
        this.prefs = app.getSharedPreferences("elevation", Context.MODE_PRIVATE);
        if (prefs.getBoolean("paired", false)) {
            state = STATE_PAIRED;
        }
        /* first on the single io thread, so every connect and attach after it runs in the chosen mode */
        io.execute(() -> {
            String m = HelperMode.detect(HelperMode.PROCESS);
            android.util.Log.i("elevation", "helper mode: " + m + (HelperMode.ROOT.equals(m) ? " (uid 0 through su, no ADB launch)" : " (the shell user over ADB)"));
            mode = m;
        });
    }

    /** How the helper is launched on this phone: "root", "shell", or null while Core is still asking su. */
    @Nullable public String mode() { return mode; }

    public int state() { return state; }

    /**
     * State as family apps must see it. If this process was restarted (Android
     * killed Core in the background) the helper is usually still alive on the
     * phone; attach to it before answering, so "connected" is never stale.
     */
    public int liveState() {
        ensureAttached();
        return state;
    }

    private final Object attachLock = new Object();
    private volatile long lastAttachFail;

    /** Attach to the saved helper if we are not attached. Safe on any thread, no Wi-Fi needed. */
    public boolean ensureAttached() {
        synchronized (this) {
            if (state == STATE_RUNNING && helper != null) return true;
        }
        if (connecting.get()) return false;
        synchronized (attachLock) {
            synchronized (this) {
                if (state == STATE_RUNNING && helper != null) return true;
            }
            // Avoid hammering a dead socket when apps poll several times a second.
            if (System.currentTimeMillis() - lastAttachFail < 1_000L) return false;
            boolean ok = tryAttachSavedHelper();
            if (!ok) lastAttachFail = System.currentTimeMillis();
            return ok;
        }
    }

    public boolean paired() { return prefs.getBoolean("paired", false); }

    /** Last known {@code host:port}, including one saved from a previous connection. */
    @Nullable
    public String endpoint() {
        if (endpoint != null && !endpoint.isEmpty()) return endpoint;
        return prefs.getString("endpoint", null);
    }

    public void setListener(@Nullable Listener listener) { this.listener = listener; }

    public void setCommandHook(@Nullable CommandHook hook) { this.commandHook = hook; }

    @NonNull public CommandLog commandLog() { return log; }

    @NonNull public AdbKeyStore keyStore() { return keyStore; }

    /** Start mDNS discovery + SPAKE2 pairing with the six-digit code. */
    public void pair(@NonNull String code) {
        pair(code, null);
    }

    /**
     * Pair with a 6-digit wireless-debugging code. {@code cb} (if non-null) is invoked
     * on a background thread — safe to block a worker waiting on it; do not call from UI.
     */
    public void pair(@NonNull String code, @Nullable PairCallback cb) {
        final long request = pairingRequests.incrementAndGet();
        final long forgetRequest = forgetRequests.get();
        stopCurrentPairing();
        io.execute(() -> {
            if (pairingRequests.get() != request) return;
            stopCurrentPairing();
            if (pairingRequests.get() != request) return;
            PairingSession session = null;
            try {
                ensureManager();
                if (pairingRequests.get() != request) return;
                session = new PairingSession(app, manager);
                if (pairingRequests.get() != request) { session.cancel(); return; }
                pairingSession = session;
                final PairingSession active = session;
                active.pairWithCode(code, 30_000L, new PairingSession.Callback() {
                    @Override public void onDiscovered(@NonNull String host, int port) {
                        if (pairingRequests.get() == request) notifyState(state, "found " + host + ":" + port);
                    }
                    @Override public void onPaired() {
                        if (forgetRequests.get() != forgetRequest) return;
                        clearPairing(active);
                        prefs.edit().putBoolean("paired", true)
                                .putLong("pairedAt", System.currentTimeMillis()).apply();
                        setState(STATE_PAIRED, "paired");
                        if (cb != null) cb.onResult(true, "paired");
                        if (pairingRequests.get() == request) connectAndStart();
                    }
                    @Override public void onFailed(@NonNull String reason) {
                        if (pairingRequests.get() != request) return;
                        clearPairing(active);
                        notifyState(state, reason);
                        if (cb != null) cb.onResult(false, reason);
                    }
                });
            } catch (Throwable e) {
                if (session != null) clearPairing(session);
                if (pairingRequests.get() != request) return;
                String msg = e.getClass().getSimpleName() + ": " + e.getMessage();
                notifyState(state, msg);
                if (cb != null) cb.onResult(false, msg);
            }
        });
    }

    private void clearPairing(@NonNull PairingSession session) {
        if (pairingSession == session) pairingSession = null;
    }

    private void cancelPairing() {
        pairingRequests.incrementAndGet();
        stopCurrentPairing();
    }

    private void stopCurrentPairing() {
        PairingSession active = pairingSession;
        pairingSession = null;
        if (active != null) active.cancel();
        else {
            AdbConnectionManager current = manager;
            if (current != null) current.cancelPairing();
        }
    }

    /**
     * Reconnect after reboot (or after Wireless debugging was toggled). No re-pair if trusted.
     * Uses a 20s discovery window because the user asked for it.
     */
    public void reconnect() {
        if (keepRunningHelper()) return;
        connectAndStart(20_000L);
    }

    /**
     * Quiet check used on launch and resume. Short timeout so an already-paired
     * phone is recognised quickly, and a miss does not sit on "Reconnecting" for long.
     */
    public void probe() {
        if (keepRunningHelper()) return;
        /* the mode is known on io (it was chosen there first); root mode starts its helper without ADB */
        io.execute(() -> {
            if (HelperMode.ROOT.equals(mode)) connectAndStart(5_000L);
            else probeShell();
        });
    }

    private void probeShell() {
        if (!paired()) {
            /* 2026-11-16: a phone that never paired (no Wi-Fi, so no Wireless debugging) may have adb in TCP mode,
               started over USB with "adb tcpip 5555". A refused socket answers at once, so this costs nothing. */
            io.execute(() -> {
                /* quiet: only a key the phone already trusts. No "Allow USB debugging?" at launch with a 5 s wait
                   that ends before anyone can answer it; the question comes from the Connect over USB button. */
                if (usbPortOpen()) connectAndStart(5_000L, true, true);
                else notifyState(STATE_IDLE, null);
            });
            return;
        }
        connectAndStart(5_000L);
    }

    /**
     * 2026-11-16: connect without Wi-Fi. adb in TCP mode ("adb tcpip 5555", run once from a computer or another
     * phone over USB) listens on port 5555 on every interface (Wi-Fi included, unencrypted) until the phone restarts;
     * Core connects to it on 127.0.0.1. Once the helper runs, secureDebugPorts() blocks or flags that port. The first time, Android asks
     * "Allow USB debugging?" for Core's key, so this waits long enough for the person to answer.
     */
    public void connectUsb() {
        if (keepRunningHelper()) return;
        usbWanted = true;
        connectAndStart(45_000L, true, false);
    }

    /** Whether adb in TCP mode answers on this phone (port 5555): what Core's Security page shows. Not on the main thread. */
    public boolean usbOpen() { return usbPortOpen(); }

    /** Whether anything listens on the phone's own port 5555 (adb in TCP mode). Not on the main thread. */
    private static boolean usbPortOpen() {
        java.net.Socket s = new java.net.Socket();
        try {
            s.connect(new java.net.InetSocketAddress("127.0.0.1", USB_PORT), 400);
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            try { s.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
    }

    private static final int USB_PORT = 5555;
    /** Shown while Core waits on the adb in TCP mode route (the phone may be asking about Core's key). */
    public static final String USB_WAIT = "connecting over adb tcpip 5555: if the phone asks \"Allow USB debugging?\", tick Always allow and confirm";
    public static final String USB_KEY = "port 5555 answered, but the phone did not accept Core's key yet. Tap Connect over USB and answer \"Allow USB debugging?\" (tick Always allow)";
    public static final String USB_NONE = "nothing answers on port 5555. Run \"adb tcpip 5555\" again from a computer or another phone over USB (it resets when the phone restarts)";

    public void disconnect() {
        main.removeCallbacks(watchTick);
        connecting.set(false);
        cancelPairing();
        io.execute(() -> {
            closeHelper();
            clearHelperCreds();
            if (manager != null) {
                try { manager.disconnect(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            }
            setState(prefs.getBoolean("paired", false) ? STATE_PAIRED : STATE_IDLE, "disconnected");
        });
    }

    /** Forget the ADB identity. User must pair again. */
    public void forget() {
        main.removeCallbacks(watchTick);
        connecting.set(false);
        forgetRequests.incrementAndGet();
        cancelPairing();
        io.execute(() -> {
            closeHelper();
            if (manager != null) {
                try { manager.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
                manager = null;
            }
            try { keyStore.forget(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            endpoint = null;
            prefs.edit().putBoolean("paired", false).remove("pairedAt").remove("endpoint")
                    .remove("helperSocket").remove("helperToken").apply();
            setState(STATE_IDLE, "forgotten");
        });
    }

    // ---- privileged ops (called from ElevationService; already on binder threads) ----

    @NonNull
    public ElevationResult runCommand(@NonNull String caller, @NonNull String cmd) {
        return invoke(caller, "run", cmd, () -> requireHelper().runCommand(cmd));
    }

    /* the helper's typed kernel-file requests, for Ops.kernel */
    private final meridian.phone.elevation.Ops.Kernel kernel = new meridian.phone.elevation.Ops.Kernel() {
        public meridian.phone.elevation.Ops.Answer read(String path) throws java.io.IOException { ElevationResult r = requireHelper().readSys(path); return new meridian.phone.elevation.Ops.Answer(r.exitCode, r.stdout, r.stderr); }
        public meridian.phone.elevation.Ops.Answer write(String path, String value) throws java.io.IOException { ElevationResult r = requireHelper().writeSys(path, value); return new meridian.phone.elevation.Ops.Answer(r.exitCode, r.stdout, r.stderr); }
    };

    /* each kernel file's value from before Meridian first changed it, in Core's own preferences */
    private meridian.phone.elevation.Ops.Originals originals() {
        final android.content.SharedPreferences p = app.getSharedPreferences("tuning-originals", 0);
        return new meridian.phone.elevation.Ops.Originals() {
            public String get(String path) { return p.getString(path, null); }
            public void keep(String path, String value) { p.edit().putString(path, value).commit(); }
            public java.util.Set<String> paths() { return p.getAll().keySet(); }
        };
    }

    /** A typed operation (meridian.phone.elevation.Ops): refused with exit 2 and the reason before anything runs. */
    @NonNull
    public ElevationResult runOp(@NonNull String caller, @Nullable String op, @Nullable String[] args) {
        if (meridian.phone.elevation.Ops.typed(op)) {
            return invoke(caller, "op", op, () -> {   /* typed helper requests, no command (Ops.kernel) */
                try {
                    meridian.phone.elevation.Ops.Answer a = meridian.phone.elevation.Ops.kernel(op, args, caller, kernel, originals());
                    return new ElevationResult(a.exit, a.out, a.err);
                } catch (meridian.phone.elevation.Ops.Rejected no) { return new ElevationResult(2, "", no.getMessage()); }
            });
        }
        final String cmd;
        try { cmd = meridian.phone.elevation.Ops.command(op, args, caller, p -> new java.io.File(p).getCanonicalPath()); }
        catch (meridian.phone.elevation.Ops.Rejected no) { return new ElevationResult(2, "", no.getMessage()); }
        return invoke(caller, "op", op, () -> requireHelper().runCommand(cmd));
    }

    @NonNull
    public ElevationResult forceStop(@NonNull String caller, @NonNull String pkg) {
        return invoke(caller, "forceStop", pkg, () -> requireHelper().forceStop(pkg));
    }

    @NonNull
    public ElevationResult dumpsys(@NonNull String caller, @NonNull String service, @Nullable String[] args) {
        String detail = service + (args == null ? "" : " " + String.join(" ", args));
        return invoke(caller, "dumpsys", detail, () -> requireHelper().dumpsys(service, args));
    }

    @NonNull
    public ElevationResult setGameMode(@NonNull String caller, @NonNull String pkg, @NonNull String mode) {
        return invoke(caller, "setGameMode", mode + " " + pkg, () -> requireHelper().setGameMode(pkg, mode));
    }

    @NonNull
    public ElevationResult settingsPut(@NonNull String caller, @NonNull String ns, @NonNull String key, @NonNull String val) {
        return invoke(caller, "settingsPut", ns + " " + key, () -> requireHelper().settingsPut(ns, key, val));
    }

    @NonNull
    public ElevationResult setPriority(@NonNull String caller, @NonNull String pkg, @NonNull String level) {
        if (!AppPriority.validPackage(pkg) || AppPriority.parse(level) == null) {
            return new ElevationResult(2, "", "bad package or level");
        }
        return invoke(caller, "setPriority", level + " " + pkg, () -> requireHelper().setPriority(pkg, level));
    }

    // ---- internals ----

    private void connectAndStart() {
        connectAndStart(20_000L);
    }

    private void connectAndStart(long timeoutMs) {
        connectAndStart(timeoutMs, false, false);
    }

    private void connectAndStart(long timeoutMs, boolean usbOnly, boolean quiet) {
        cancelPairing();
        if (keepRunningHelper()) return;
        if (!connecting.compareAndSet(false, true)) return;
        final boolean userUsb = usbOnly && !quiet;
        if (userUsb) usbWanted = false;
        io.execute(() -> {
            Exception last = null;
            try {
                if (HelperMode.ROOT.equals(mode)) {
                    usbWanted = false;
                    Exception e = startRoot();
                    if (e != null) setState(STATE_IDLE, "root helper did not start: " + e.getMessage());
                    return;
                }
                for (int attempt = 0; attempt < 2; attempt++) {
                    try {
                        if (attempt == 0 && tryAttachSavedHelper()) {
                            last = null;
                            break;
                        }
                        ensureManager();
                        manager.setThrowOnUnauthorised(quiet);
                        if (!quiet) notifyState(state, usbOnly ? USB_WAIT : attempt == 0 ? "connecting…" : "connecting again…");
                        if (!manager.isConnected()) {
                            boolean ok = usbOnly ? connectUsbPort(timeoutMs, quiet) : connectWireless(timeoutMs);
                            if (!ok && !manager.isConnected()) {
                                throw new java.io.IOException(usbOnly ? (usbPortOpen() ? USB_KEY : USB_NONE) : "Could not find Wireless debugging");
                            }
                        }
                        if (usbOnly) prefs.edit().putBoolean("usbRoute", true).apply();
                        rememberEndpoint();
                        setState(STATE_CONNECTED, "adb connected");
                        HelperStarter.Started started = new HelperStarter(app, manager).start();
                        dropHelper(); // the starter already stopped the old helper
                        helper = openHelper(started);
                        ElevationResult ping = helper.call("ping", null);
                        if (!ping.isOk()) {
                            throw new IllegalStateException("helper ping failed: " + ping.stderr);
                        }
                        prefs.edit()
                                .putString("helperSocket", started.socketName)
                                .putString("helperToken", started.token)
                                .apply();
                        setState(STATE_RUNNING, LinkTokens.LOCAL_HELPER);
                        io.execute(() -> secureDebugPorts(false));
                        last = null;
                        break;
                    } catch (Throwable t) {
                        /* an Error (a missing class) is not an Exception; left alone it kills the process, which is what Reconnect did */
                        Exception e = t instanceof Exception ? (Exception) t : new Exception(t.getClass().getSimpleName() + ": " + t.getMessage(), t);
                        last = e;
                        dropHelper();
                        boolean dropped = LinkFailure.kind(e.getMessage()) == LinkFailure.Kind.LINK_DROPPED;
                        if (attempt == 0 && dropped && manager != null) {
                            try {
                                manager.disconnect();
                            } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
                            int fallback = prefs.getBoolean("paired", false) ? STATE_PAIRED : STATE_IDLE;
                            setState(fallback, "connecting…");
                            continue;
                        }
                        break;
                    }
                }
                if (last != null) {
                    int fallback = prefs.getBoolean("paired", false) ? STATE_PAIRED : STATE_IDLE;
                    String message = String.valueOf(last.getMessage());
                    /* the Wireless debugging hints do not fit the adb tcpip route; its own messages say what to do.
                       A quiet launch check that found no trusted key says nothing: nobody has asked for it yet. */
                    if (quiet) setState(fallback, null);
                    else setState(fallback, usbOnly ? "USB connect failed: " + message : "reconnect failed: " + message + LinkFailure.hint(message));
                }
            } finally {
                if (manager != null) manager.setThrowOnUnauthorised(false);
                connecting.set(false);
                if (usbWanted && !userUsb && !keepRunningHelper()) connectAndStart(45_000L, true, false);
            }
        });
    }

    /**
     * The helper from the last start may still be listening on this phone.
     * That path does not need Wi-Fi or Wireless debugging.
     */
    private boolean tryAttachSavedHelper() {
        String m = mode;
        if (m == null) return false;   /* the mode is chosen first; until then nothing attaches */
        String socket = prefs.getString("helperSocket", null);
        String token = prefs.getString("helperToken", null);
        if (socket == null || socket.isEmpty() || token == null || token.isEmpty()) return false;
        HelperClient client = null;
        try {
            client = new HelperClient(socket, token);
            ElevationResult ping = client.call("ping", null);
            if (!ping.isOk()) {
                client.abandon();
                return false;
            }
            if (client.uid() != HelperMode.uid(m)) {
                /* a helper from the other mode (the phone gained or lost root since): stop it, so only one ever runs */
                client.close();
                client = null;
                clearHelperCreds();
                return false;
            }
            dropHelper();
            synchronized (this) {
                helper = client;
            }
            client = null;
            setState(STATE_RUNNING, LinkTokens.LOCAL_HELPER);
            io.execute(() -> secureDebugPorts(false));
            return true;
        } catch (Exception e) {
            if (client != null) client.abandon();
            return false;
        }
    }

    // ---- the debugging ports after the helper runs (DebugPortPolicy says what and why) ----

    /* the last check of the ports, without the setting (the setting is read live, so the page always shows what is saved) */
    private volatile String ports = "";
    /** the helper token the ports were last handled for: once per helper, so a reattach never asks su again */
    private volatile String securedFor = "";

    /** The owner's "Close the debugging port after connecting" (default on). */
    public boolean closePortsAfterConnect() { return prefs.getBoolean("closePorts", true); }
    public void setClosePortsAfterConnect(boolean on) {
        prefs.edit().putBoolean("closePorts", on).apply();
        if (on && state == STATE_RUNNING) io.execute(() -> secureDebugPorts(true));
    }
    /** For Core's page: {closeAfter, tcpOpen, tcpBlocked, warn} as JSON. */
    @NonNull public String debugPorts() { return "{\"closeAfter\":" + closePortsAfterConnect() + ports + "}"; }

    /** Runs on io once the helper answers: through the helper itself, logged in Core's command log like any command. */
    private void secureDebugPorts(boolean force) {
        if (state != STATE_RUNNING) return;
        String tok = prefs.getString("helperToken", "");
        if (!force && tok != null && tok.equals(securedFor)) return;
        securedFor = tok == null ? "" : tok;
        boolean setting = closePortsAfterConnect();
        boolean tcpOpen = usbPortOpen();
        Boolean root = DebugPortPolicy.needsRootCheck(setting, tcpOpen) ? Boolean.valueOf(DebugPortPolicy.rootAnswer(helperOut(DebugPortPolicy.ROOT_CHECK))) : null;
        DebugPortPolicy.Plan plan = DebugPortPolicy.decide(setting, tcpOpen, root);
        boolean blocked = false;
        if (plan.firewallTcp) { String b = helperOut(DebugPortPolicy.FIREWALL_5555); blocked = b != null && b.contains("BLOCKED"); }
        boolean warn = tcpOpen && !blocked;
        ports = ",\"tcpOpen\":" + tcpOpen + ",\"tcpBlocked\":" + blocked
                + ",\"warn\":" + (warn ? "\"" + DebugPortPolicy.WARN_TCP.replace("\"", "\\\"") + "\"" : "\"\"");
    }
    /** stdout of a helper command, or null when it failed */
    @Nullable private String helperOut(@NonNull String cmd) {
        try { ElevationResult r = runCommand("core", cmd); return r.isOk() ? r.stdout : null; } catch (Exception e) { return null; }
    }

    private boolean keepRunningHelper() {
        if (state != STATE_RUNNING) return false;
        notifyState(STATE_RUNNING, LinkTokens.LOCAL_HELPER);
        return true;
    }

    /**
     * Try the phone itself first, then the saved Wi-Fi address, then the TLS
     * service. The plain {@code _adb._tcp} race used to win first and the
     * socket closed immediately.
     */
    private boolean connectWireless(long timeoutMs) throws Exception {
        String saved = endpoint();
        String savedHost = null;
        int port = -1;
        if (saved != null) {
            int colon = saved.lastIndexOf(':');
            if (colon > 0 && colon < saved.length() - 1) {
                savedHost = saved.substring(0, colon);
                try {
                    port = Integer.parseInt(saved.substring(colon + 1));
                } catch (NumberFormatException ignored) {
                    port = -1;
                }
            }
        }
        if (port > 0 && connectDirect("127.0.0.1", port)) return true;
        if (port > 0 && savedHost != null && !"127.0.0.1".equals(savedHost)
                && connectDirect(savedHost, port)) {
            return true;
        }
        // adb in TCP mode ("adb tcpip 5555") listens on every interface until reboot; Core uses it on loopback only.
        // It needs no Wi-Fi and no Wireless debugging, so try it before the TLS discovery.
        if (connectDirect("127.0.0.1", 5555)) return true;
        /* Wireless debugging gets a new port every time it is turned on. Android publishes it in a system property;
           when Core may read it, that is the current port and no network discovery is needed. */
        int prop = tlsPortProperty();
        if (prop > 0 && prop != port && connectDirect("127.0.0.1", prop)) return true;
        try {
            manager.disconnect();
        } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        if (manager != null) manager.setTimeout(15, TimeUnit.SECONDS);
        return connectTlsAnyPort(timeoutMs);
    }

    /** service.adb.tls.port, or -1 when it is not set or this app may not read it. */
    private static int tlsPortProperty() {
        try {
            Class<?> sp = Class.forName("android.os.SystemProperties");
            String v = (String) sp.getMethod("get", String.class, String.class).invoke(null, "service.adb.tls.port", "");
            int p = Integer.parseInt(v == null ? "" : v.trim());
            return p > 0 && p < 65536 ? p : -1;
        } catch (Throwable t) {
            return -1;
        }
    }

    /**
     * Network discovery of Wireless debugging that tries every port it hears, not only the first: after Wireless
     * debugging was turned off and on, Android can still report the old port first ("ECONNREFUSED"), and the library's
     * own connectTls gave up on it. Only this phone's own addresses are reported (AdbMdns checks that).
     */
    private boolean connectTlsAnyPort(long timeoutMs) throws InterruptedException {
        final java.util.concurrent.LinkedBlockingQueue<String> found = new java.util.concurrent.LinkedBlockingQueue<>();
        AdbMdns mdns = new AdbMdns(app,
                AdbMdns.SERVICE_TYPE_TLS_CONNECT, (host, p) -> {
                    if (host != null && p > 0) found.offer(host.getHostAddress() + "|" + p);
                });
        java.util.Set<String> tried = new java.util.HashSet<>();
        long end = System.currentTimeMillis() + timeoutMs;
        mdns.start();
        try {
            while (System.currentTimeMillis() < end) {
                String hit = found.poll(500, TimeUnit.MILLISECONDS);
                if (hit == null || !tried.add(hit)) continue;
                int bar = hit.indexOf('|');
                String host = hit.substring(0, bar);
                int p = Integer.parseInt(hit.substring(bar + 1));
                if (connectDirect("127.0.0.1", p) || connectDirect(host, p)) return true;
            }
            return false;
        } finally {
            mdns.stop();
        }
    }

    /** The adb in TCP mode route only, with time for the "Allow USB debugging?" answer. */
    private boolean connectUsbPort(long timeoutMs, boolean quiet) {
        if (!usbPortOpen()) return false;
        if (connectDirect("127.0.0.1", USB_PORT, Math.max(3_000L, timeoutMs))) return true;
        /* 2.5.8: "Always allow" saves Core's key even when the connection that asked has already closed, so one fresh
           connection right after finds the key trusted. Not for the quiet launch check. */
        return !quiet && usbPortOpen() && connectDirect("127.0.0.1", USB_PORT, 15_000L);
    }

    private boolean connectDirect(String host, int port) {
        return connectDirect(host, port, 3_000L);
    }

    private boolean connectDirect(String host, int port, long timeoutMs) {
        if (manager == null || port <= 0) return false;
        try {
            manager.disconnect();
        } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        try {
            manager.setTimeout(timeoutMs, TimeUnit.MILLISECONDS);
            return manager.connect(host, port);
        } catch (Exception ignored) {
            try {
                manager.disconnect();
            } catch (Exception ignored2) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            return false;
        } finally {
            manager.setTimeout(15, TimeUnit.SECONDS);
        }
    }

    /** Whether Core's own ADB link is open now. Android's Wireless debugging page lists Core as connected only while it is; the
     *  helper, once started, runs without it. */
    public boolean linkOpen() { return adbLive(); }

    private boolean adbLive() {
        try {
            return manager != null && manager.isConnected();
        } catch (Exception e) {
            return false;
        }
    }

    private boolean helperAnswers() {
        HelperClient current;
        synchronized (this) {
            current = helper;
        }
        if (current == null) return false;
        try {
            return current.call("ping", null).isOk();
        } catch (Exception e) {
            return false;
        }
    }

    private void clearHelperCreds() {
        prefs.edit().remove("helperSocket").remove("helperToken").apply();
    }

    /**
     * Root mode (HelperMode): the starter the ADB path pushes, run through su as uid 0 from Core's own cache folder; the
     * launch first stops any helper this folder started (as root it may stop a shell-user one too). Null once the new
     * helper answered as uid 0, else what went wrong. Runs on io.
     */
    @Nullable
    private Exception startRoot() {
        try {
            if (tryAttachSavedHelper()) return null;
            android.content.pm.ApplicationInfo ai = app.getApplicationInfo();
            String socket = String.valueOf(java.util.concurrent.ThreadLocalRandom.current().nextInt(30000, 60000));
            String token = HelperStarter.newToken();
            java.io.File starter = new java.io.File(app.getCacheDir(), "meridian-elev-root-starter.sh");
            try (java.io.FileOutputStream f = new java.io.FileOutputStream(starter)) {
                f.write(HelperStarter.starterScript(ai.sourceDir, ai.nativeLibraryDir, socket, token).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            /* the address first, so Core can attach to this helper even if the launch answer is lost */
            prefs.edit().putString("helperSocket", socket).putString("helperToken", token).commit();
            HelperMode.Result r = HelperMode.PROCESS.run(HelperMode.rootLaunch(HelperStarter.REMOTE_DIR, starter.getAbsolutePath(), HelperStarter.STOP_PREVIOUS),
                    HelperMode.LAUNCH_TIMEOUT_MS);
            if (!HelperMode.launched(r)) throw new java.io.IOException(r.finished ? "su answered exit " + r.exit : "su did not answer in time");
            dropHelper();
            HelperClient client = openHelper(new HelperStarter.Started(socket, token));
            if (client.uid() != 0 || !client.call("ping", null).isOk()) {
                client.close();
                throw new IllegalStateException("the helper did not answer as uid 0 (uid " + client.uid() + ")");
            }
            synchronized (this) { helper = client; }
            setState(STATE_RUNNING, LinkTokens.LOCAL_HELPER);
            io.execute(() -> secureDebugPorts(false));
            return null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return e;
        } catch (Exception e) {
            dropHelper();
            return e;
        }
    }

    private HelperClient openHelper(HelperStarter.Started started) throws Exception {
        java.io.IOException last = null;
        for (int i = 0; i < 10; i++) {
            try {
                return new HelperClient(started.socketName, started.token);
            } catch (java.io.IOException e) {
                last = e;
                Thread.sleep(200L);
            }
        }
        if (last == null) throw new java.io.IOException("helper did not answer");
        throw last;
    }

    private void rememberEndpoint() {
        if (manager == null || manager.getPort() <= 0) return;
        endpoint = manager.getHostAddress() + ":" + manager.getPort();
        prefs.edit().putString("endpoint", endpoint).apply();
    }

    private void ensureManager() throws Exception {
        if (manager == null) {
            manager = new AdbConnectionManager(app, keyStore);
        }
    }

    @NonNull
    private HelperClient requireHelper() throws IllegalStateException {
        synchronized (this) {
            if (helper != null) return helper;
        }
        ensureAttached();
        synchronized (this) {
            if (helper == null) {
                throw new IllegalStateException("helper not running (open Meridian Core and connect once)");
            }
            return helper;
        }
    }

    /** Ask the helper to exit. Only for an explicit Disconnect or Forget. */
    private synchronized void closeHelper() {
        if (helper != null) {
            try { helper.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            helper = null;
        }
    }

    /** Forget our socket but leave the helper process running. */
    private synchronized void dropHelper() {
        if (helper != null) {
            try { helper.abandon(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            helper = null;
        }
    }

    private interface Op { ElevationResult run() throws Exception; }

    private ElevationResult invoke(String caller, String op, String detail, Op action) {
        long t0 = System.currentTimeMillis();
        try {
            ElevationResult r;
            try {
                r = action.run();
            } catch (java.io.IOException broken) {
                // Socket to the helper broke (Core was paused, helper restarted).
                // Re-attach to the saved helper and try once more.
                dropHelper();
                if (state == STATE_RUNNING) {
                    setState(prefs.getBoolean("paired", false) ? STATE_PAIRED : STATE_IDLE, "helper link broke, re-attaching");
                }
                lastAttachFail = 0L;
                if (!ensureAttached()) throw broken;
                r = action.run();
            }
            log.append(caller, op, detail, r.exitCode, System.currentTimeMillis() - t0);
            CommandHook hook = commandHook;
            if (hook != null) hook.onCommand(caller, op, r.exitCode);
            return r;
        } catch (Exception e) {
            log.append(caller, op, detail, -1, System.currentTimeMillis() - t0);
            CommandHook hook = commandHook;
            if (hook != null) hook.onCommand(caller, op, -1);
            return new ElevationResult(-1, "", String.valueOf(e.getMessage()));
        }
    }

    private void setState(int s, @Nullable String detail) {
        state = s;
        if (s == STATE_CONNECTED || s == STATE_RUNNING) {
            main.post(() -> {
                main.removeCallbacks(watchTick);
                main.postDelayed(watchTick, 4_000L);
            });
        } else {
            main.removeCallbacks(watchTick);
        }
        notifyState(s, detail);
    }

    private void notifyState(int s, @Nullable String detail) {
        Listener l = listener;
        if (l != null) main.post(() -> l.onStateChanged(s, detail));
    }
}
