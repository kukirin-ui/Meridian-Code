package meridian.front.shell;

import android.app.Activity;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

/**
 * Android's predictive back (Android 13+, the manifest's enableOnBackInvokedCallback). While the page has something to
 * close or a screen to go back to, it says so (window.MeridianBackState.can(true), from front/shell meridian-deck.js) and
 * Back goes to the page; at the page's first screen nothing is registered, so Android shows its own back-to-home preview
 * and moves the app to the back. Before Android 13 the activity's onBackPressed does the same as before.
 */
public final class BackGesture {
    private final Activity act;
    private final Runnable onBack;
    private boolean on;
    private Object callback;

    public BackGesture(Activity act, Runnable onBack) { this.act = act; this.onBack = onBack; }

    /** the page: true while Back has something to do in it */
    @JavascriptInterface public void can(final boolean yes) { act.runOnUiThread(() -> set(yes)); }

    void set(boolean yes) {
        if (Build.VERSION.SDK_INT < 33 || yes == on) return;
        on = yes;
        if (callback == null) callback = Api33.callback(onBack);
        if (yes) Api33.register(act, callback); else Api33.unregister(act, callback);
    }

    /** Back goes to the page (window.meridianBack: "true" when it had something to close or a screen to go back to); none:
     *  what to do when it had not. alive: the page is still this activity's */
    public static void page(android.webkit.WebView web, java.util.function.BooleanSupplier alive, Runnable none) {
        web.evaluateJavascript("(function(){ try { return window.meridianBack ? String(window.meridianBack()) : 'false'; } catch (e) { return 'false'; } })()",
            v -> { if (alive.getAsBoolean() && (v == null || !v.contains("true"))) none.run(); });
    }

    /** only touched on Android 13+ */
    static final class Api33 {
        static Object callback(Runnable r) { return (OnBackInvokedCallback) r::run; }
        static void register(Activity a, Object cb) { a.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) cb); }
        static void unregister(Activity a, Object cb) { a.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) cb); }
    }
}
