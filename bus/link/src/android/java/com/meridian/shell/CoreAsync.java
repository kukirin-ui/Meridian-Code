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
import meridian.bus.link.BindGate;
import meridian.bus.link.BoundedCalls;

/** 2.5.0 standalone: compiled into Chat, Gaming and Parallel by tools/build/build-app.sh and attached in each MainActivity.onCreate;
 * binds Meridian Core's elevation service (com.meridian.core, permission ELEVATION). Was the merged app's com.meridian.hub.CoreAsync.
 *
 * window.MeridianAsync in Chat, Gaming, Parallel and NullCloud: calls to Core run on a background thread and the answer
 * comes back with window.__coreAsync(id, json); the page never waits for Core (a blocking call froze Advanced tuning).
 * state() answers at once from the last known value and refreshes it in the background.
 * op() sends one of Core's typed operations; confirmRun() shows a command in a native dialog and only its Run button sends
 * it. The page has no way to send a command of its own: Core refuses runCommand from any app but itself.
 */
public class CoreAsync {
    private static final String TAG = "MeridianAsync";
    private static final String DESC = "com.meridian.core.elevation.IElevationService";
    private static volatile int lastState = -1;
    private static volatile long stateAt = 0;
    private static final ExecutorService RUN = BoundedCalls.lane("MeridianCoreAsync-run", 1, 1, 16);
    private static final ExecutorService LIVE = BoundedCalls.lane("MeridianCoreAsync-live", 1, 1, 4);
    private static final ExecutorService STATE = BoundedCalls.lane("MeridianCoreAsync-state", 1, 1, 1);
    private static final Object STATE_GATE = new Object();
    private static final int MAX_ID_CHARS = 128, MAX_OP_CHARS = 64, MAX_ARGS_JSON_CHARS = 32768;
    private static final int MAX_ARGS = 64, MAX_ARG_CHARS = 4096, MAX_CONFIRM_CHARS = 32768;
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
        if (now - stateAt > 3000) synchronized (STATE_GATE) {
            now = System.currentTimeMillis();
            if (now - stateAt > 3000) {
                stateAt = now;
                if (!BoundedCalls.start(STATE, new Runnable() { public void run() { lastState = readState(ctx); } })) {
                    Log.w(TAG, "Core state refresh lane is busy; retaining the last known state");
                }
            }
        }
        return lastState;
    }

    /**
     * One of Core's typed operations (meridian.phone.elevation.Ops): op names it, argsJson is a JSON array of strings.
     * Core checks the operation and every argument; the page never sends a command. live: a reading on its own thread.
     */
    @JavascriptInterface
    public void op(final String id, final String op, final String argsJson, final boolean live) {
        if (id == null || id.length() == 0 || id.length() > MAX_ID_CHARS || !id.matches("[A-Za-z0-9_.-]+")) {
            reply(id != null && id.length() <= MAX_ID_CHARS ? id : "", "{\"ok\":0,\"err\":\"invalid operation id\"}"); return;
        }
        if (op == null || op.length() == 0 || op.length() > MAX_OP_CHARS || !op.matches("[A-Za-z][A-Za-z0-9.]*")) {
            reply(id, "{\"ok\":0,\"err\":\"invalid operation name\"}"); return;
        }
        if (argsJson != null && argsJson.length() > MAX_ARGS_JSON_CHARS) {
            reply(id, "{\"ok\":0,\"err\":\"operation arguments are too large\"}"); return;
        }
        final String[] args;
        try {
            org.json.JSONArray a = new org.json.JSONArray(argsJson == null ? "[]" : argsJson);
            if (a.length() > MAX_ARGS) throw new org.json.JSONException("too many arguments");
            args = new String[a.length()];
            for (int i = 0; i < args.length; i++) {
                if (!(a.get(i) instanceof String)) throw new org.json.JSONException("argument " + i + " is not text");
                args[i] = a.getString(i);
                if (args[i] == null || args[i].length() > MAX_ARG_CHARS) throw new org.json.JSONException("argument " + i + " is too long");
            }
        } catch (org.json.JSONException bad) { reply(id, "{\"ok\":1,\"exit\":2,\"code\":2,\"out\":\"\",\"err\":" + q("bad arguments: " + bad.getMessage()) + "}"); return; }
        ExecutorService lane = live ? LIVE : RUN;
        if (!BoundedCalls.start(lane, new Runnable() { public void run() { String r = opNow(ctx, op, args); if (!live && r.indexOf("\"ok\":1") > 0) lastState = 1; reply(id, r); } })) {
            reply(id, "{\"ok\":0,\"err\":\"Core is busy; try again.\"}");
        }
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
        if (id == null || id.length() == 0 || id.length() > MAX_ID_CHARS || !id.matches("[A-Za-z0-9_.-]+")) {
            reply(id != null && id.length() <= MAX_ID_CHARS ? id : "", "{\"ok\":0,\"err\":\"invalid confirmation id\"}"); return;
        }
        final String cmd = command == null ? "" : command;
        if (cmd.length() > MAX_CONFIRM_CHARS || (title != null && title.length() > 160)) {
            reply(id, "{\"ok\":0,\"err\":\"confirmation content is too large\"}"); return;
        }
        if (cmd.trim().isEmpty()) { reply(id, "{\"ok\":0,\"err\":\"empty command\"}"); return; }
        final String token;
        synchronized (gate) {
            if (gateToken != null) { reply(id, "{\"ok\":0,\"declined\":1,\"err\":\"another command is waiting for its answer\"}"); return; }
            token = newToken();
            gateToken = token;
        }
        if (!web.post(new Runnable() { public void run() { show(id, title, cmd, token); } })) {
            if (take(token)) reply(id, DECLINED);
        }
    }

    private void show(final String id, String title, final String cmd, final String token) {
        Context ui = web.getContext();
        /* the WebView is made with its Activity (MainActivity: new WebView(this)); a dialog needs that window */
        if (!(ui instanceof Activity) || ((Activity) ui).isFinishing() || ((Activity) ui).isDestroyed()) { if (take(token)) reply(id, DECLINED); return; }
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
                    if (!BoundedCalls.start(RUN, new Runnable() { public void run() { String r = confirmedNow(ctx, cmd); if (r.indexOf("\"ok\":1") > 0) lastState = 1; reply(id, r); } })) {
                        reply(id, "{\"ok\":0,\"err\":\"Core is busy; try again.\"}");
                    }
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
