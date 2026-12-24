package com.meridian.port;

import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.lang.ref.WeakReference;

/**
 * 2.5.0: the app's port to the family. attach() adds window.MeridianData (Core's shared data, see Data), window.MeridianWork (Core's
 * work service, see Work), window.MeridianCloud (3.0.00: online models through Chat, see Cloud) and
 * window.MeridianImport in each of the four apps, for the one-time import from the merged Meridian Family app
 * (kit/port/port.js). pick() opens the system file picker (PickActivity); the chosen file's text comes back to the page as
 * window.__meridianImport(text), or null when nothing was picked. No storage permission: the picker grants this one file.
 * Attached in each MainActivity.onCreate (tools/build/build-app.sh compiles it into all four apps).
 */
public final class Port {
    private static final String TAG = "MeridianPort";
    private static WeakReference<WebView> web = new WeakReference<WebView>(null);

    public static void attach(WebView w) {
        if (w.getContext() instanceof android.app.Activity) web = new WeakReference<WebView>(w);   /* a picked file goes to the page on the screen, never to the hidden one of EngineService */
        try { Crash.start(w.getContext()); } catch (Throwable t) { Log.w(TAG, "the crash report could not start", t); }   /* 3.0.00: why the app stopped, shown in the app (see Crash) */
        try { w.addJavascriptInterface(new Port(), "MeridianImport"); } catch (Throwable t) { Log.w(TAG, "window.MeridianImport not attached", t); }
        try { w.addJavascriptInterface(new Data(w), "MeridianData"); } catch (Throwable t) { Log.w(TAG, "window.MeridianData not attached", t); }   /* Core's shared data */
        try { w.addJavascriptInterface(new Work(w), "MeridianWork"); } catch (Throwable t) { Log.w(TAG, "window.MeridianWork not attached", t); }   /* Core's work service */
        try { w.addJavascriptInterface(new Cloud(w), "MeridianCloud"); } catch (Throwable t) { Log.w(TAG, "window.MeridianCloud not attached", t); }   /* online models, through Chat */
        try { w.addJavascriptInterface(new Update(w), "MeridianUpdate"); } catch (Throwable t) { Log.w(TAG, "window.MeridianUpdate not attached", t); }   /* the whole family from the release */
        try { w.addJavascriptInterface(new Net(w), "MeridianNet"); } catch (Throwable t) { Log.w(TAG, "window.MeridianNet not attached", t); }   /* 3.0.00: this app's internet switch */
        try { w.addJavascriptInterface(new Web(w), "MeridianWeb"); } catch (Throwable t) { Log.w(TAG, "window.MeridianWeb not attached", t); }   /* 3.0.00: https pages over the app (Custom Tab) */
    }

    @JavascriptInterface
    public void pick() {
        WebView w = web.get();
        if (w == null) return;
        Context c = w.getContext();
        try { c.startActivity(new Intent(c, PickActivity.class)); } catch (Throwable t) { deliver(null); }
    }

    static void deliver(final String text) {
        final WebView w = web.get();
        if (w == null) return;
        w.post(new Runnable() { public void run() {
            try { w.evaluateJavascript("window.__meridianImport&&window.__meridianImport(" + (text == null ? "null" : quote(text)) + ")", null); } catch (Throwable t) { }
        } });
    }

    static String quote(String s) {
        StringBuilder o = new StringBuilder(s.length() + 16).append('"');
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
}
