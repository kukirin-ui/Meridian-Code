package com.meridian.port;

import android.content.ContentProviderClient;
import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.lang.ref.WeakReference;

/**
 * 3.0.00: window.MeridianCloud in each family app: online models through Chat (content://com.meridian.chat.cloud, Chat's
 * CloudGate). Chat keeps the API keys and the chosen provider; an app sends messages and gets text, never a key.
 *   seat()               JSON: {ok, provider, name, model, key, why}
 *   start(id, json)      {messages, max_tokens?, temperature?}; the answer comes back as window.__meridianCloud(id, json)
 *   cancel(id)           stops it
 *   adopt(json)          moves an older app's key into Chat (Chat's own key wins)
 *   setSeat(json)        Chat's page only (CloudGate refuses anyone else)
 * The request runs as one call into Chat, so Chat stays alive for as long as it takes.
 */
public final class Cloud {
    static final Uri GATE = Uri.parse("content://com.meridian.chat.cloud");
    private final Context ctx;
    private final WeakReference<WebView> web;

    Cloud(WebView w) { ctx = w.getContext().getApplicationContext(); web = new WeakReference<WebView>(w); }

    private String call(String method, String arg, String json) {
        ContentProviderClient cp = null;
        try {
            cp = ctx.getContentResolver().acquireUnstableContentProviderClient(GATE);
            if (cp == null) return "{\"ok\":false,\"err\":\"Meridian Chat is not installed; online models are set up in Chat.\"}";
            Bundle ex = null;
            if (json != null) { ex = new Bundle(); ex.putString("json", json); }
            Bundle r = cp.call(method, arg, ex);
            String s = r == null ? null : r.getString("json");
            return s == null ? "{\"ok\":false,\"err\":\"Chat did not answer.\"}" : s;
        } catch (SecurityException e) {
            return "{\"ok\":false,\"err\":\"This app may not use Chat's online models (family permission missing).\"}";
        } catch (Throwable t) {
            return "{\"ok\":false,\"err\":" + Port.quote("Chat stopped while answering: " + t.getMessage()) + "}";
        } finally { if (cp != null) try { cp.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
    }

    @JavascriptInterface public String seat() { return call("seat", null, null); }
    @JavascriptInterface public String setSeat(String json) { return call("seat.set", json, null); }
    @JavascriptInterface public String adopt(String json) { return call("adopt", json, null); }
    @JavascriptInterface public String cancel(String id) { return call("cancel", id, null); }

    @JavascriptInterface
    public String start(final String id, final String json) {
        new Thread(new Runnable() { public void run() {
            final String r = call("chat", id, json);
            final WebView w = web.get();
            if (w == null) return;
            w.post(new Runnable() { public void run() {
                try { w.evaluateJavascript("window.__meridianCloud&&window.__meridianCloud(" + Port.quote(id) + "," + Port.quote(r) + ")", null); } catch (Throwable t) { android.util.Log.w("cloud.complete", "the text was not quoted", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            } });
        } }, "meridian-cloud").start();
        return "ok";
    }
}
