// found: clean-meridian@5cc46d7 shared/java/port/com/meridian/port/NavGuard.java, whole file (lines 1-172)
package com.meridian.port;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 2.5.1 (F-01, F-02): which top-level navigations may load in an app's WebView, which go to another app, and which are
 * dropped, so a remote page never runs with the MeridianPhone (and other) bridges attached. Chat, Gaming, Parallel and
 * NullCloud call override() from their WebViewClient.shouldOverrideUrlLoading.
 * <ul>
 * <li>file:///android_asset/... stays in the WebView (the app's own pages), unless it has "..", an encoded dot or a backslash.</li>
 * <li>https://host... and mailto:... open in the browser or mail app (ACTION_VIEW, new task) only from the main frame
 * after a user gesture; otherwise they are dropped. The WebView never loads them.</li>
 * <li>Everything else is dropped: http (also 127.0.0.1), intent:, javascript:, data:, content:, blob:, about:, other file:, empty.</li>
 * </ul>
 * The scheme is compared without case; spaces and control characters before and after the URL are ignored like a browser
 * does, and a control character inside it (e.g. "java\tscript:") blocks it. MeridianPhone.open and NullCloud Phone.openUrl
 * use allowOpen() / decideOpen() with the same https and mailto rules (F-09). Parallel's open() also
 * uses allowOpenOrPackage() for a bare package name matching ^[a-zA-Z][\w]*(\.[\w]+)+$, launched
 * only with getLaunchIntentForPackage. Chat, Gaming and NullCloud do not launch packages from open().
 */
public final class NavGuard {
    public static final int ALLOW_IN_WEBVIEW = 0;
    public static final int OPEN_EXTERNAL = 1;
    public static final int BLOCK = 2;

    private static final String ASSET = "file:///android_asset/";
    private static final Pattern PACKAGE = Pattern.compile("^[a-zA-Z][\\w]*(\\.[\\w]+)+$");

    private NavGuard() { }

    /** The URL without the spaces and control characters around it, or null when it is empty or has one inside. */
    static String clean(String url) {
        if (url == null) return null;
        int a = 0, b = url.length();
        while (a < b && url.charAt(a) <= ' ') a++;
        while (b > a && url.charAt(b - 1) <= ' ') b--;
        if (a == b) return null;
        String s = url.substring(a, b);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c < ' ' || c == 0x7f) return null;
        }
        return s;
    }

    public static int decide(String url) {
        String s = clean(url);
        if (s == null) return BLOCK;
        String low = s.toLowerCase(Locale.ROOT);
        if (low.startsWith("file:")) {
            // scheme without case, the path exactly as the asset folder is named
            if (!s.startsWith("///android_asset/", 5)) return BLOCK;
            if (s.contains("..") || low.contains("%2e") || s.indexOf('\\') >= 0 || low.contains("%5c")) return BLOCK;
            return ALLOW_IN_WEBVIEW;
        }
        if (low.startsWith("https://")) {
            if (low.length() == 8 || low.charAt(8) == '/' || low.charAt(8) == '\\') return BLOCK;
            return OPEN_EXTERNAL;
        }
        if (low.startsWith("mailto:")) return low.length() > 7 ? OPEN_EXTERNAL : BLOCK;
        return BLOCK;
    }

    /**
     * decide() for a WebResourceRequest: something that would open outside is dropped when it comes from a subframe or
     * has no user gesture (redirect, script without a tap), so a page cannot pop up other apps on its own (P&S answers 1, 2).
     */
    public static int decide(String url, boolean mainFrame, boolean gesture) {
        int d = decide(url);
        if (d == OPEN_EXTERNAL && (!mainFrame || !gesture)) return BLOCK;
        return d;
    }

    /**
     * Scheme gate for MeridianPhone.open and Phone.openUrl (F-09). Only https://host and mailto:something
     * (the OPEN_EXTERNAL cases of decide()) are allowed. Bare package names, asset file: URLs that would
     * stay in the WebView, and everything decide() blocks (http, tel:, market:, intent:, ...), are blocked.
     * Parallel's open() uses allowOpenOrPackage() plus launchPackage() for a regex-valid package name.
     */
    public static int decideOpen(String url) {
        int d = decide(url);
        return d == OPEN_EXTERNAL ? OPEN_EXTERNAL : BLOCK;
    }

    public static boolean allowOpen(String url) {
        return decideOpen(url) == OPEN_EXTERNAL;
    }

    /** allowOpen, or a bare package name matching PACKAGE (Parallel open only). */
    public static boolean allowOpenOrPackage(String url) {
        return allowOpen(url) || isPackageName(url);
    }

    /** True when clean(url) is a package name: letter, then word chars, then at least one .segment. */
    static boolean isPackageName(String url) {
        String s = clean(url);
        return s != null && PACKAGE.matcher(s).matches();
    }

    /**
     * If url is a bare package name, try PackageManager.getLaunchIntentForPackage on the main thread
     * (FLAG_ACTIVITY_NEW_TASK) and return true so the caller does not run its https/mailto body,
     * even when no launch intent exists. Otherwise return false.
     */
    public static boolean launchPackage(final Context ctx, String url) {
        String s = clean(url);
        if (s == null || !PACKAGE.matcher(s).matches()) return false;
        if (ctx == null) return true;
        final String pkg = s;
        try {
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
                        if (i != null) {
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            ctx.startActivity(i);
                        }
                    } catch (Throwable t) { }
                }
            });
        } catch (Throwable t) { }
        return true;
    }


    /** For shouldOverrideUrlLoading: false = let the WebView load it, true = handled here (opened outside or dropped). */
    public static boolean override(WebView v, String url) {
        return act(v, url, decide(url));
    }

    private static boolean act(WebView v, String url, int d) {
        if (d == ALLOW_IN_WEBVIEW) return false;
        if (d == OPEN_EXTERNAL && v != null) {
            try {
                String s = clean(url);
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(s));
                if (s.regionMatches(true, 0, "https:", 0, 6)) i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                v.getContext().startActivity(i);
            } catch (ActivityNotFoundException e) {
                // no browser or mail app: nothing opens, the page stays
            } catch (Throwable t) { }
        }
        return true;
    }

    /** The WebResourceRequest overload, so the smali only passes its two arguments on. */
    public static boolean override(WebView v, WebResourceRequest r) {
        String url = null;
        boolean main = false, gesture = false;
        try {
            if (r != null) {
                if (r.getUrl() != null) url = r.getUrl().toString();
                main = r.isForMainFrame();
                gesture = r.hasGesture();
            }
        } catch (Throwable t) { }
        return act(v, url, decide(url, main, gesture));
    }
}
