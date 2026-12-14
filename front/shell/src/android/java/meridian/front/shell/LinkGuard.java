package meridian.front.shell;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

/**
 * The Android half of the old shared NavGuard, moved unchanged: the WebViewClient's shouldOverrideUrlLoading calls
 * override(); what is decided is Links'.
 */
public final class LinkGuard {
    private LinkGuard() { }

    /** a bare package name is launched (getLaunchIntentForPackage, new task) and true is returned; otherwise false */
    public static boolean launchPackage(final Context ctx, String url) {
        if (!Links.isPackageName(url)) return false;
        if (ctx == null) return true;
        final String pkg = Links.clean(url);
        try {
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    Intent i = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
                    if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); ctx.startActivity(i); }
                } catch (Throwable t) { android.util.Log.w("front.shell", "the screen did not open", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            });
        } catch (Throwable t) { android.util.Log.w("front.shell", "the screen did not open", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return true;
    }

    /** For shouldOverrideUrlLoading: false = let the WebView load it, true = handled here (opened outside or dropped). */
    public static boolean override(WebView v, String url) { return act(v, url, Links.decide(url)); }

    public static boolean override(WebView v, WebResourceRequest r) {
        String url = null; boolean main = false, gesture = false;
        try { if (r != null) { if (r.getUrl() != null) url = r.getUrl().toString(); main = r.isForMainFrame(); gesture = r.hasGesture(); } } catch (Throwable t) { android.util.Log.w("front.shell", "the link request was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return act(v, url, Links.decide(url, main, gesture));
    }

    private static boolean act(WebView v, String url, int d) {
        if (d == Links.ALLOW_IN_WEBVIEW) return false;
        if (d == Links.OPEN_EXTERNAL && v != null) {
            try {
                String s = Links.clean(url);
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(s));
                if (s.regionMatches(true, 0, "https:", 0, 6)) i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                v.getContext().startActivity(i);
            } catch (ActivityNotFoundException e) {
                android.util.Log.w("front.shell", "no app opens that link", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */
            } catch (Throwable t) { android.util.Log.w("front.shell", "the screen did not open", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return true;
    }
}
