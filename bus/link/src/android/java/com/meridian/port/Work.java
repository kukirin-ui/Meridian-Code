package com.meridian.port;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

/**
 * 2.5.0: window.MeridianWork in each of the four apps: hands long work to Meridian Core's WorkService, so closing the app never
 * kills it. The app is on screen when it calls this, which is what lets Android start Core's foreground service.
 * start(kind, id, json): kind http | shell | termux | watch; json has url/body/headers/stream, cmd, script or on.
 * 3.0.30: a model request sends {job, path} instead of a url (Core's ModelGate picks the server); every intent carries "who".
 * Progress and the result are in Core's shared data, namespace work.<app> (MeridianData.get / watch). "" when Core is missing.
 */
public final class Work {
    private final Context ctx;
    private final String app;

    Work(WebView w) {
        ctx = w.getContext().getApplicationContext();
        String p = ctx.getPackageName();
        app = p.endsWith(".gaming") ? "gaming" : p.endsWith(".parallel") || p.endsWith(".parallel.private") ? "parallel" : p.endsWith(".nullcloud") ? "nullcloud" : "chat";
    }

    private Intent intent(String kind, String id) {
        return new Intent("com.meridian.core.WORK").setClassName("com.meridian.core", "com.meridian.core.work.WorkService")
            .putExtra("kind", kind).putExtra("app", app).putExtra("id", id == null ? "" : id).putExtra("who", who(ctx));
    }

    /** 3.0.30: proof of the sender. Android records which package made a PendingIntent, so Core reads this app's name from it
     *  (getCreatorPackage) instead of believing the "app" extra. Nothing is ever sent through it. */
    static PendingIntent who(Context c) {
        try { return PendingIntent.getBroadcast(c, 7431, new Intent("com.meridian.WHO").setPackage(c.getPackageName()), PendingIntent.FLAG_IMMUTABLE); }
        catch (Throwable t) { return null; }
    }

    @JavascriptInterface
    public String available() {
        try { return ctx.getPackageManager().getPackageInfo("com.meridian.core", 0) != null && ctx.checkSelfPermission("com.meridian.permission.CORE") == 0 ? "1" : "0"; }
        catch (Throwable t) { return "0"; }
    }

    @JavascriptInterface public String app() { return app; }

    @JavascriptInterface
    public String start(String kind, String id, String json) {
        try {
            JSONObject o = new JSONObject(json == null || json.length() == 0 ? "{}" : json);
            Intent i = intent(kind, id);
            for (String k : new String[] { "url", "body", "headers", "cmd", "script", "job", "path", "jobKind", "pick", "image", "chars", "text" }) if (o.has(k)) i.putExtra(k, o.optString(k));
            if (o.has("stream")) i.putExtra("stream", o.optBoolean("stream"));
            if (o.has("fold")) i.putExtra("fold", o.optBoolean("fold"));
            if (o.has("on")) i.putExtra("on", o.optBoolean("on"));
            ctx.startForegroundService(i);
            return "ok";
        } catch (Throwable t) { return ""; }
    }

    /** 3.0.00: a long task keeps the app working when you leave it (see Lease). Renew at least every minute; off when done */
    @JavascriptInterface
    public String lease(boolean on, String why) {
        try {
            Lease.set(on);
            ctx.startForegroundService(intent("lease", "lease").putExtra("on", on).putExtra("why", why == null ? "" : why.length() > 120 ? why.substring(0, 120) : why));
            return "ok";
        } catch (Throwable t) { Lease.set(false); return ""; }
    }

    @JavascriptInterface
    public String cancel(String id) {
        try { ctx.startForegroundService(intent("cancel", id)); return "ok"; } catch (Throwable t) { return ""; }
    }
}
