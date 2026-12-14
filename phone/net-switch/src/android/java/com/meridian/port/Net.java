package com.meridian.port;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.IOException;
import java.util.Locale;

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
    private final Context ctx;

    Net(WebView w) { ctx = w.getContext().getApplicationContext(); }

    public static boolean local(String url) {
        if (url == null) return false;
        String u = url.trim().toLowerCase(Locale.ROOT);
        if (u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("content:")) return true;
        int at = u.indexOf("://"); if (at >= 0) u = u.substring(at + 3);
        int slash = u.indexOf('/'); if (slash >= 0) u = u.substring(0, slash);
        int cred = u.lastIndexOf('@'); if (cred >= 0) u = u.substring(cred + 1);
        String host = u.startsWith("[") ? u.substring(1, Math.max(1, u.indexOf(']'))) : (u.indexOf(':') >= 0 ? u.substring(0, u.indexOf(':')) : u);
        return host.equals("localhost") || host.equals("::1") || host.matches("127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}") || host.equals("appassets.androidplatform.net");
    }

    public static boolean appOn(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", true); }

    /** Core's master switch, read at most once a second; true when Core is not installed (the app is on its own then) */
    public static boolean masterOn(Context c) {
        long now = System.currentTimeMillis();
        if (now - masterAt < 1000) return master;
        boolean m = true;
        try {
            Bundle x = new Bundle(); x.putString("k", "v");
            Bundle b = c.getContentResolver().call(CORE, "get", "port.prm.suite", x);
            String env = b == null ? null : b.getString("v");
            if (env != null) {
                JSONObject d = new JSONObject(env).optJSONObject("data"), n = d == null ? null : d.optJSONObject("net");
                if (n != null) m = n.optBoolean("master", true);
            }
        } catch (Throwable ignored) { android.util.Log.w("phone.net-switch", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        master = m; masterAt = now;
        return m;
    }

    public static boolean allowed(Context c, String url) { return local(url) || (appOn(c) && masterOn(c)); }

    /** Before any connection to url: throws when this app is offline (the caller reports it like any network error). */
    public static void check(Context c, String url) throws IOException {
        if (allowed(c, url)) return;
        throw new IOException(appOn(c) ? "Offline: the internet is switched off for the whole family in Meridian Core" : "Offline: the internet is switched off for this app");
    }

    /* ---------------------------------------------------------------- window.MeridianNet */

    /** {app, master, online}: this app's switch, Core's master switch, and whether this app may go online now */
    @JavascriptInterface public String state() {
        try { boolean a = appOn(ctx), m = masterOn(ctx); return new JSONObject().put("app", a).put("master", m).put("online", a && m).toString(); }
        catch (Throwable t) { return "{\"app\":true,\"master\":true,\"online\":true}"; }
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
