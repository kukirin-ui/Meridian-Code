package com.meridian.port;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.lang.ref.WeakReference;

/**
 * 3.0.00: window.MeridianWeb.open(url) opens an https page over the app as a Custom Tab (Chrome or the default browser's
 * in-app tab): the owner stays in the app, Back returns to it, and the browser's own sign-ins (Hugging Face, GitHub ...)
 * work. The page runs in the browser, never in the app's WebView, so it never sees the app's bridges (NavGuard F-01).
 * Only what NavGuard.allowOpen allows (https and mailto). No androidx library: the Custom Tabs protocol is an ACTION_VIEW
 * intent with the session extra (a null binder) on it. A browser without Custom Tabs shows the page as a normal view.
 * window.MeridianWeb.has() is "1" so pages can tell this build from an older one.
 */
public final class Web {
    private static final String EXTRA_SESSION = "android.support.customtabs.extra.SESSION";
    private static final String EXTRA_TITLE = "android.support.customtabs.extra.TITLE_VISIBILITY";
    private static final String EXTRA_SHARE = "androidx.browser.customtabs.extra.SHARE_STATE";
    private final WeakReference<WebView> web;

    Web(WebView w) { web = new WeakReference<WebView>(w); }

    @JavascriptInterface public String has() { return "1"; }

    @JavascriptInterface public String open(String url) {
        final String u = url == null ? "" : url.trim();
        if (!meridian.front.shell.Links.allowOpen(u)) return "blocked";   // NavGuard.allowOpen, now in Links
        final WebView w = web.get();
        if (w == null) return "error";
        final Context c = w.getContext();
        w.post(new Runnable() { public void run() { launch(c, u); } });
        return "ok";
    }

    static void launch(Context c, String u) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(u));
        if (u.startsWith("https://")) {
            Bundle b = new Bundle();
            b.putBinder(EXTRA_SESSION, null);
            i.putExtras(b);
            i.putExtra(EXTRA_TITLE, 1);
            i.putExtra(EXTRA_SHARE, 1);
        }
        if (!(c instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { c.startActivity(i); }
        catch (Throwable t) {
            try { Intent v = new Intent(Intent.ACTION_VIEW, Uri.parse(u)); v.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); c.startActivity(v); } catch (Throwable t2) { android.util.Log.w("front.shell", "the screen did not open", t2); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
    }
}
