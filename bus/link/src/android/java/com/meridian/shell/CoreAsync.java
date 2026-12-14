package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.graphics.Typeface;
import android.os.IBinder;
import android.os.Parcel;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.ScrollView;
import android.widget.TextView;
import java.security.SecureRandom;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import meridian.bus.link.BindGate;

/** 2.5.0 standalone: compiled into Chat, Gaming and Parallel by tools/build/build-app.sh and attached in each MainActivity.onCreate;
 * binds Meridian Core's elevation service (com.meridian.core, permission ELEVATION). Was the merged app's com.meridian.hub.CoreAsync.
 *
 * window.MeridianAsync in Chat, Gaming, Parallel and NullCloud: Core commands run on a background thread and the answer
 * comes back with window.__coreAsync(id, json). The page never waits for a shell command (this froze Advanced tuning).
 * state() answers at once from the last known value and refreshes it in the background.
 * op() sends one of Core's typed operations; confirmRun() shows a command in a native dialog and only its Run button sends it.
 */
public class CoreAsync {
    private static final String TAG = "MeridianAsync";
    private static final String DESC = "com.meridian.core.elevation.IElevationService";
    private static volatile int lastState = -1;
    private static volatile long stateAt = 0;
    private static final ExecutorService RUN = Executors.newSingleThreadExecutor();
    private static final ExecutorService LIVE = Executors.newSingleThreadExecutor();
    private static final ExecutorService STATE = Executors.newSingleThreadExecutor();
    private final WebView web;
    private final Context ctx;

    private CoreAsync(WebView w) { web = w; ctx = w.getContext().getApplicationContext(); }

    /** Called right after the app adds its own bridges, before the page loads. */
    public static void attach(WebView w) {
        try { w.addJavascriptInterface(new CoreAsync(w), "MeridianAsync"); } catch (Throwable t) { Log.w(TAG, "window.MeridianAsync not attached", t); }
        /* Gaming only: its own game scanner (com.meridian.shell.GameScan is compiled into Gaming alone) */
        Object g;
        try { g = Class.forName("com.meridian.shell.GameScan").getConstructor(Context.class).newInstance(w.getContext().getApplicationContext()); }
        catch (ClassNotFoundException notGaming) { return; }
        catch (ReflectiveOperationException | RuntimeException t) { Log.w(TAG, "Gaming's game scanner could not start", t); return; }
        try { w.addJavascriptInterface(g, "MeridianGames"); } catch (Throwable t) { Log.w(TAG, "window.MeridianGames not attached", t); }
    }

    /* One registration for the whole process, through one connection (meridian.bus.link.BindGate): a refused or late bind is
       unbound at once, a dead binding is released, and a disconnect waits for Android's own reconnect instead of binding again. */
    private static volatile Context app;
    private static final ServiceConnection CONN = new ServiceConnection() {
        public void onServiceConnected(ComponentName n, IBinder x) { CORE.connected(x); }
        public void onServiceDisconnected(ComponentName n) { CORE.disconnected(); }
        @Override public void onBindingDied(ComponentName n) { CORE.died(); }
        @Override public void onNullBinding(ComponentName n) { CORE.died(); }
    };
    private static final BindGate<IBinder> CORE = new BindGate<IBinder>(new BindGate.Host<IBinder>() {
        public boolean bind() { return app.bindService(new Intent("com.meridian.core.elevation.BIND").setPackage("com.meridian.core"), CONN, Context.BIND_AUTO_CREATE); }
        public void unbind() { app.unbindService(CONN); }
        public boolean alive(IBinder b) { return b.isBinderAlive(); }
    }, 3000);

    private static IBinder bind(Context c) {
        app = c.getApplicationContext();
        try { return CORE.get(); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); return null; }
        catch (RuntimeException e) { Log.w(TAG, "binding Core's elevation service failed", e); return null; }
    }

    private static int readState(Context c) {
        IBinder b = bind(c);
        if (b == null) return -1;
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try { d.writeInterfaceToken(DESC); b.transact(1, d, r, 0); r.readException(); return r.readInt(); }
        catch (Throwable t) { return -1; } finally { d.recycle(); r.recycle(); }
    }

    private static String q(String s) {
        if (s == null) return "\"\"";
        StringBuilder o = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') o.append('\\').append(c);
            else if (c == '\n') o.append("\\n");
            else if (c == '\r') o.append("\\r");
            else if (c == '\t') o.append("\\t");
            else if (c < 32 || c == 0x2028 || c == 0x2029) o.append(String.format("\\u%04x", (int) c));
            else o.append(c);
        }
        return o.append('"').toString();
    }

    private static String runNow(Context c, String cmd) {
        IBinder b = bind(c);
        if (b == null) return "{\"ok\":0}";
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC); d.writeString(cmd); b.transact(2, d, r, 0); r.readException();
            if (r.readInt() == 0) return "{\"ok\":0}";
            int code = r.readInt(); String out = r.readString(), err = r.readString();
            return "{\"ok\":1,\"exit\":" + code + ",\"code\":" + code + ",\"out\":" + q(out) + ",\"err\":" + q(err) + "}";
        } catch (Throwable t) { return "{\"ok\":0,\"err\":" + q(String.valueOf(t)) + "}"; } finally { d.recycle(); r.recycle(); }
    }

    /* IElevationService.runConfirmed, the 9th call in the .aidl (FIRST_CALL_TRANSACTION + 8) */
    private static String confirmedNow(Context c, String cmd) {
        IBinder b = bind(c);
        if (b == null) return "{\"ok\":0}";
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC); d.writeString(cmd); b.transact(9, d, r, 0); r.readException();
            if (r.readInt() == 0) return "{\"ok\":0}";
            int code = r.readInt(); String out = r.readString(), err = r.readString();
            return "{\"ok\":1,\"exit\":" + code + ",\"code\":" + code + ",\"out\":" + q(out) + ",\"err\":" + q(err) + "}";
        } catch (Throwable t) { return "{\"ok\":0,\"err\":" + q(String.valueOf(t)) + "}"; } finally { d.recycle(); r.recycle(); }
    }

    /* IElevationService.runOp, the 8th call in the .aidl (FIRST_CALL_TRANSACTION + 7) */
    private static String opNow(Context c, String op, String[] args) {
        IBinder b = bind(c);
        if (b == null) return "{\"ok\":0}";
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC); d.writeString(op); d.writeStringArray(args); b.transact(8, d, r, 0); r.readException();
            if (r.readInt() == 0) return "{\"ok\":0}";
            int code = r.readInt(); String out = r.readString(), err = r.readString();
            return "{\"ok\":1,\"exit\":" + code + ",\"code\":" + code + ",\"out\":" + q(out) + ",\"err\":" + q(err) + "}";
        } catch (Throwable t) { return "{\"ok\":0,\"err\":" + q(String.valueOf(t)) + "}"; } finally { d.recycle(); r.recycle(); }
    }

    private void reply(final String id, final String json) {
        web.post(new Runnable() { public void run() {
            try { web.evaluateJavascript("window.__coreAsync&&window.__coreAsync(" + q(id) + "," + json + ")", null); } catch (Throwable t) { }
        } });
    }

    /** Last known helper state (1 = running). Never waits; refreshes in the background every 3 s at most. */
    @JavascriptInterface
    public int state() {
        long now = System.currentTimeMillis();
        if (now - stateAt > 3000) {
            stateAt = now;
            STATE.execute(new Runnable() { public void run() { lastState = readState(ctx); } });
        }
        return lastState;
    }

    /** A command the user started (Apply, Release RAM ...): runs in order on its own thread. */
    @JavascriptInterface
    public void run(final String id, final String script) {
        RUN.execute(new Runnable() { public void run() { String r = runNow(ctx, script); if (r.indexOf("\"ok\":1") > 0) lastState = 1; reply(id, r); } });
    }

    /** A live reading: its own thread, so a slow reading never delays a button. */
    @JavascriptInterface
    public void live(final String id, final String script) {
        LIVE.execute(new Runnable() { public void run() { reply(id, runNow(ctx, script)); } });
    }

    /**
     * One of Core's typed operations (meridian.phone.elevation.Ops): op names it, argsJson is a JSON array of strings.
     * Core checks the operation and every argument; the page never sends a command. live: a reading on its own thread.
     */
    @JavascriptInterface
    public void op(final String id, final String op, final String argsJson, final boolean live) {
        final String[] args;
        try {
            org.json.JSONArray a = new org.json.JSONArray(argsJson == null ? "[]" : argsJson);
            args = new String[a.length()];
            for (int i = 0; i < args.length; i++) {
                if (!(a.get(i) instanceof String)) throw new org.json.JSONException("argument " + i + " is not text");
                args[i] = a.getString(i);
            }
        } catch (org.json.JSONException bad) { reply(id, "{\"ok\":1,\"exit\":2,\"code\":2,\"out\":\"\",\"err\":" + q("bad arguments: " + bad.getMessage()) + "}"); return; }
        (live ? LIVE : RUN).execute(new Runnable() { public void run() { String r = opNow(ctx, op, args); if (!live && r.indexOf("\"ok\":1") > 0) lastState = 1; reply(id, r); } });
    }

    /* The confirm dialog: one at a time. Its token is made with the dialog and lives only here and in the Run button's
       handler; the page never sees it, so script on the page cannot press Run for the user. */
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String DECLINED = "{\"ok\":0,\"declined\":1}";
    private final Object gate = new Object();
    private String gateToken;

    private static String newToken() {
        byte[] b = new byte[16];
        RANDOM.nextBytes(b);
        StringBuilder o = new StringBuilder(32);
        for (byte x : b) o.append(String.format("%02x", x & 0xff));
        return o.toString();
    }

    /* true once for the open dialog's token: Run and the dialog's dismissal race for it, the first one wins */
    private boolean take(String token) {
        synchronized (gate) {
            if (gateToken == null || !gateToken.equals(token)) return false;
            gateToken = null;
            return true;
        }
    }

    /**
     * A command the page cannot run by itself (the Labs shell, a Labs knowledge card's read-only check). A native dialog
     * shows title and the exact command; only its Run button sends it to Core (IElevationService.runConfirmed). Cancel,
     * Back, or a second request while a dialog is open answers {"ok":0,"declined":1}.
     */
    @JavascriptInterface
    public void confirmRun(final String id, final String title, final String command) {
        final String cmd = command == null ? "" : command;
        if (cmd.trim().isEmpty()) { reply(id, "{\"ok\":0,\"err\":\"empty command\"}"); return; }
        final String token;
        synchronized (gate) {
            if (gateToken != null) { reply(id, "{\"ok\":0,\"declined\":1,\"err\":\"another command is waiting for its answer\"}"); return; }
            token = newToken();
            gateToken = token;
        }
        web.post(new Runnable() { public void run() { show(id, title, cmd, token); } });
    }

    private void show(final String id, String title, final String cmd, final String token) {
        Context ui = web.getContext();
        /* the WebView is made with its Activity (MainActivity: new WebView(this)); a dialog needs that window */
        if (!(ui instanceof Activity) || ((Activity) ui).isFinishing()) { if (take(token)) reply(id, DECLINED); return; }
        float dp = ui.getResources().getDisplayMetrics().density;
        TextView body = new TextView(ui);
        body.setText(cmd);
        body.setTypeface(Typeface.MONOSPACE);
        body.setTextIsSelectable(true);
        body.setPadding((int) (20 * dp), (int) (8 * dp), (int) (20 * dp), (int) (8 * dp));
        ScrollView box = new ScrollView(ui);
        box.addView(body);
        try {
            new AlertDialog.Builder(ui)
                .setTitle(title == null || title.trim().isEmpty() ? "Run this command?" : title)
                .setMessage("Meridian Core's helper runs exactly this, with its rights on this phone. Nothing runs unless you tap Run.")
                .setView(box)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton("Run", (d, w) -> {
                    if (!take(token)) return;
                    RUN.execute(new Runnable() { public void run() { String r = confirmedNow(ctx, cmd); if (r.indexOf("\"ok\":1") > 0) lastState = 1; reply(id, r); } });
                })
                /* Run takes the token first (Android calls the button, then dismisses), so this answers only Cancel and Back */
                .setOnDismissListener(d -> { if (take(token)) reply(id, DECLINED); })
                .show();
        } catch (RuntimeException e) {
            Log.w(TAG, "the confirm dialog could not open", e);
            if (take(token)) reply(id, DECLINED);
        }
    }
}
