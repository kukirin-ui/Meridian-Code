package com.meridian.port;

import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.IOException;
import java.util.Locale;

import meridian.phone.net.NetMasterPolicy;
import meridian.phone.net.VpnRoutePolicy;
import android.os.SystemClock;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import meridian.bus.ports.Kept;

/**
 * 3.0.00: the internet switch of this app (window.MeridianNet in each of the four apps).
 *
 * An app reaches the internet only while its own switch AND the family's master switch (Meridian Core, prm.suite net.master)
 * are on. Its own switch lives here, in the app, so it works with no Core installed; without Core there is no master and only
 * the app's own switch counts. Loopback (127.0.0.1: the local model servers) is never the internet and is always allowed.
 * Every Java path that goes online calls check() first; the page's own requests go through shared/web/meridian-net.js.
 * The hard guarantee (nothing at all leaves, whatever asks) is Core's hard offline: Android's VPN.
 */
public final class Net {
    private static final String PREFS = "meridian-net";
    private static final Uri CORE = Uri.parse("content://com.meridian.core.data");
    private static volatile long masterAt;
    private static volatile boolean master = true;
    private static volatile boolean hardOffline;
    private final Context ctx;
    private final WebView web;
    /* the page asks at every drawing. It gets the last answer at once; Core is read in the background, and the page is told when
       it changed. The gates themselves (allowed, check) still ask Core and stay shut when it cannot answer */
    private static final Kept<Integer> PAGE = new Kept<Integer>(1000, new ThreadPoolExecutor(0, 1, 10, TimeUnit.SECONDS, new LinkedBlockingQueue<Runnable>(1), r -> { Thread t = new Thread(r, "net-state"); t.setDaemon(true); return t; }), SystemClock::elapsedRealtime);

    Net(WebView w) { web = w; ctx = w.getContext().getApplicationContext(); }

    public static boolean local(String url) {
        if (url == null) return false;
        String u = url.trim().toLowerCase(Locale.ROOT);
        if (u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("content:") || u.startsWith("about:") || u.startsWith("javascript:")) return true;
        int at = u.indexOf("://"); if (at >= 0) u = u.substring(at + 3);
        int slash = u.indexOf('/'); if (slash >= 0) u = u.substring(0, slash);
        int cred = u.lastIndexOf('@'); if (cred >= 0) u = u.substring(cred + 1);
        String host = u.startsWith("[") ? u.substring(1, Math.max(1, u.indexOf(']'))) : (u.indexOf(':') >= 0 ? u.substring(0, u.indexOf(':')) : u);
        return VpnRoutePolicy.localHost(host);
    }

    public static boolean appOn(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", true); }

    /** Core's master switch, read at most once a second; true without Core, fail-closed if installed Core cannot answer. */
    @SuppressWarnings("deprecation")
    private static boolean coreInstalled(Context c) {
        try { c.getPackageManager().getPackageInfo("com.meridian.core", 0); return true; }
        catch (PackageManager.NameNotFoundException absent) { return false; }
        catch (Throwable unknown) {
            android.util.Log.w("phone.net-switch", "Core installation state is unknown; keeping the family gate closed", unknown);
            return true;
        }
    }

    public static boolean masterOn(Context c) {
        long now = System.currentTimeMillis();
        if (now - masterAt < 1000) return master;
        boolean installed = coreInstalled(c);
        boolean m = NetMasterPolicy.value(installed, null);
        boolean hard = false;
        try {
            Bundle x = new Bundle(); x.putString("k", "v");
            Bundle b = c.getContentResolver().call(CORE, "get", "port.prm.suite", x);
            String env = b == null ? null : b.getString("v");
            if (env != null) {
                JSONObject data = new JSONObject(env).optJSONObject("data");
                JSONObject n = data == null ? null : data.optJSONObject("net");
                Object configured = n == null ? null : n.opt("master");
                if (configured instanceof Boolean) m = NetMasterPolicy.value(installed, (Boolean) configured);
                hard = n != null && n.optBoolean("hard", false);
            }
        } catch (Throwable t) {
            android.util.Log.w("phone.net-switch", "Core's network settings could not be read; applying the installation fallback", t);
        }
        master = m; hardOffline = hard; masterAt = now;
        return m;
    }

    public static boolean allowed(Context c, String url) {
        if (local(url)) return true;
        boolean app = appOn(c), family = masterOn(c);
        return NetMasterPolicy.online(app, family, hardOffline);
    }

    /** Before any connection to url: throws when the app, family master or hard-offline gate is active. */
    public static void check(Context c, String url) throws IOException {
        if (local(url)) return;
        boolean app = appOn(c), family = masterOn(c);
        String why = NetMasterPolicy.offlineReason(app, family, hardOffline);
        if (!why.isEmpty()) throw new IOException(why);
    }

    /* ---------------------------------------------------------------- window.MeridianNet */

    /** {app, master, hard, online}: effective network state across all three gates. */
    @JavascriptInterface public String state() {
        Integer k = PAGE.now(() -> (masterOn(ctx) ? 1 : 0) | (hardOffline ? 2 : 0), n -> {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt("seen", n).apply();
            web.post(() -> { try { web.evaluateJavascript("window.meridianSignal&&window.meridianSignal()", null); } catch (RuntimeException e) { android.util.Log.w("phone.net-switch", "a closed page was not told of the network switch", e); } });
        });
        int seen = k != null ? k : ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt("seen", 1);   /* the last one known, before the first reading */
        boolean a = appOn(ctx), m = (seen & 1) != 0, hard = (seen & 2) != 0;
        try { return new JSONObject().put("app", a).put("master", m).put("hard", hard)
            .put("online", NetMasterPolicy.online(a, m, hard)).toString(); }
        catch (Throwable t) { return "{\"app\":" + a + ",\"master\":" + m + ",\"hard\":" + hard +
            ",\"online\":" + NetMasterPolicy.online(a, m, hard) + "}"; }
    }
    @JavascriptInterface public String set(boolean on) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply();
        return state();
    }
    /** the owner's proof: one real TCP connection to the internet (1.1.1.1:443, 3 s), not through this gate: {reached, ms, why} */
    @JavascriptInterface public String probe() {
        long t0 = System.currentTimeMillis();
        java.net.Socket s = new java.net.Socket();
        try {
            s.connect(new java.net.InetSocketAddress("1.1.1.1", 443), 3000);
            return "{\"reached\":true,\"ms\":" + (System.currentTimeMillis() - t0) + "}";
        } catch (Throwable t) {
            try { return new JSONObject().put("reached", false).put("ms", System.currentTimeMillis() - t0).put("why", String.valueOf(t.getMessage() == null ? t : t.getMessage())).toString(); }
            catch (Throwable e) { return "{\"reached\":false}"; }
        } finally { try { s.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
    }
}
