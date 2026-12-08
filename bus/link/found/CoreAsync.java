// found: clean-meridian@5cc46d7 shared/java/coreasync/com/meridian/shell/CoreAsync.java, whole file (lines 1-123)
package com.meridian.shell;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Parcel;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** 2.5.0 standalone: compiled into Chat, Gaming and Parallel by tools/build-app.sh and attached in each MainActivity.onCreate;
 * binds Meridian Core's elevation service (com.meridian.core, permission ELEVATION). Was the merged app's com.meridian.hub.CoreAsync.
 *
 * window.MeridianAsync in Chat, Gaming, Parallel and NullCloud: Core commands run on a background thread and the answer
 * comes back with window.__coreAsync(id, json). The page never waits for a shell command (this froze Advanced tuning).
 * state() answers at once from the last known value and refreshes it in the background.
 */
public class CoreAsync {
    private static final String DESC = "com.meridian.core.elevation.IElevationService";
    private static volatile IBinder binder;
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
        try { w.addJavascriptInterface(new CoreAsync(w), "MeridianAsync"); } catch (Throwable t) { }
        /* Gaming only: its own game scanner (com.meridian.shell.GameScan is compiled into Gaming alone) */
        try { Object g = Class.forName("com.meridian.shell.GameScan").getConstructor(Context.class).newInstance(w.getContext().getApplicationContext()); w.addJavascriptInterface(g, "MeridianGames"); } catch (Throwable t) { }
    }

    private static IBinder bind(Context c) {
        IBinder b = binder;
        if (b != null && b.isBinderAlive()) return b;
        final CountDownLatch l = new CountDownLatch(1);
        final IBinder[] got = new IBinder[1];
        ServiceConnection sc = new ServiceConnection() {
            public void onServiceConnected(ComponentName n, IBinder x) { got[0] = x; binder = x; l.countDown(); }
            public void onServiceDisconnected(ComponentName n) { binder = null; }
        };
        try {
            if (!c.bindService(new Intent("com.meridian.core.elevation.BIND").setPackage("com.meridian.core"), sc, 1)) return null;
            l.await(3000, TimeUnit.MILLISECONDS);
        } catch (Throwable t) { return null; }
        return got[0];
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
}
