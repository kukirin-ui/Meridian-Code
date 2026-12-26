package meridian.front.shell;

import android.app.Activity;
import android.graphics.Insets;
import android.graphics.Rect;
import android.os.Build;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebView;

import java.lang.ref.WeakReference;
import java.util.WeakHashMap;

/**
 * Target SDK 35 draws every app edge to edge. One place sets the window for all five apps: full screen, the system
 * bars hidden until a swipe brings them back for a moment, and the page kept clear of whatever bars are showing. The content view is padded by the bars and the cutout (the keyboard
 * instead of the navigation bar while it is open). Those insets are passed on as zero, not consumed: a consumed inset
 * drops the next update, so the page never learns the status bar. env(safe-area-inset-*) therefore does not pad a
 * second time. The keyboard height is still told to the page in dp.
 * The listener sits on the content view: a listener on the WebView is given zeros on current Android. A layout pass
 * reads the window's own insets again, in case the first dispatch arrived before the bars were known.
 */
public final class SystemBars {
    private SystemBars() { }

    private static final WeakHashMap<WebView, Fit> FITS = new WeakHashMap<WebView, Fit>();

    /** Edge to edge, then the content padded by the system bars. Safe to call again (resume, focus). */
    public static void attach(Activity activity, WebView web) {
        if (activity == null || web == null) return;
        Window w = activity.getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN | WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        w.setStatusBarColor(0);
        w.setNavigationBarColor(0);
        if (Build.VERSION.SDK_INT >= 29) {
            w.setStatusBarContrastEnforced(false);
            w.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            /* light icons on the dark page. 8 and 16 are APPEARANCE_LIGHT_STATUS_BARS and APPEARANCE_LIGHT_NAVIGATION_BARS. */
            if (c != null) c.setSystemBarsAppearance(0, 8 | 16);
            /* full screen, as every family app was before 4.0 (Clean-Meridian HubActivity.immersive): the status and
               navigation bars are hidden and come back for a moment with a swipe from the edge. Hidden bars give zero
               insets, so the page fills the screen and only the cutout is kept clear. attach runs again on resume and when
               the window gets the focus back (a dialog, the keyboard or the shade brought the bars back). */
            if (c != null) {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            }
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        Fit fit = fit(web);
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            View content = activity.findViewById(android.R.id.content);
            if (content != null) {
                content.setOnApplyWindowInsetsListener(fit);
                content.requestApplyInsets();
            }
        }
        ViewTreeObserver obs = web.getViewTreeObserver();
        obs.removeOnGlobalLayoutListener(fit);
        obs.addOnGlobalLayoutListener(fit);
        web.post(new Runnable() { public void run() {
            web.evaluateJavascript("document.documentElement.style.setProperty('--cutout','0px')", null);
        } });
    }

    /** the page's own word on the keyboard, window.MeridianBars; to be called before the page is loaded */
    public static void bridge(WebView web) { if (web != null) web.addJavascriptInterface(new Bars(web), "MeridianBars"); }

    /** While the owner writes in Aurora's window the page under it keeps its full height, and only her window moves above the
     *  keyboard: hold(true) before the keyboard comes. hold(false) lets go once the keyboard is gone; let() lets go at once
     *  (a field of the page itself has the keyboard now). */
    public static final class Bars {
        private final WeakReference<WebView> web;
        Bars(WebView w) { web = new WeakReference<WebView>(w); }
        @android.webkit.JavascriptInterface public void hold(final boolean on) { set(on, false); }
        @android.webkit.JavascriptInterface public void let() { set(false, true); }
        private void set(final boolean on, final boolean now) {
            final WebView w = web.get();
            if (w == null) return;
            w.post(new Runnable() { public void run() {
                Fit f = fit(w);
                if (on) f.held = true;
                f.going = !on;
                if (!on && (now || f.seen == 0)) f.held = false;
                f.onGlobalLayout();
            } });
        }
    }

    private static Fit fit(WebView web) {
        Fit f = FITS.get(web);
        if (f == null) { f = new Fit(web); FITS.put(web, f); }
        return f;
    }

    static final class Fit implements View.OnApplyWindowInsetsListener, ViewTreeObserver.OnGlobalLayoutListener {
        final WeakReference<WebView> web;
        int keyboardDp = -1, overDp = 0, seen = 0;
        boolean held, going;

        Fit(WebView w) { web = new WeakReference<WebView>(w); }

        public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
            if (Build.VERSION.SDK_INT < 30) return in;
            apply(v, in);
            /* zero, not CONSUMED: a consumed inset is not delivered again, so the status bar never arrives */
            int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
            return new WindowInsets.Builder(in).setInsets(types, Insets.NONE).setInsets(WindowInsets.Type.ime(), Insets.NONE).build();
        }

        /** the view's own insets, or the window's when this view was given zeros */
        WindowInsets source(View v, WindowInsets in) {
            if (in == null) return v.getRootWindowInsets();
            Insets bars = in.getInsets(WindowInsets.Type.systemBars());
            if (bars.top != 0 || bars.bottom != 0 || bars.left != 0 || bars.right != 0) return in;
            WindowInsets root = v.getRootWindowInsets();
            return root != null ? root : in;
        }

        void apply(View v, WindowInsets in) {
            if (v == null || Build.VERSION.SDK_INT < 30) return;
            WindowInsets src = source(v, in);
            if (src == null) return;
            /* the bars only: with them hidden the page reaches the top edge; padding for the camera cutout left a black band */
            Insets bars = src.getInsets(WindowInsets.Type.systemBars());
            int ime = src.getInsets(WindowInsets.Type.ime()).bottom;
            seen = ime;
            if (held && going && ime == 0) held = false;
            int[] p = PageInset.of(bars.left, bars.top, bars.right, bars.bottom, held ? 0 : ime);
            if (v.getPaddingLeft() != p[0] || v.getPaddingTop() != p[1] || v.getPaddingRight() != p[2] || v.getPaddingBottom() != p[3]) v.setPadding(p[0], p[1], p[2], p[3]);
            if (v.getBackground() == null) v.setBackgroundColor(0xFF000000);
            WebView w = web.get();
            if (w != null && (w.getPaddingLeft() != 0 || w.getPaddingTop() != 0 || w.getPaddingRight() != 0 || w.getPaddingBottom() != 0)) w.setPadding(0, 0, 0, 0);
            over(w, v, held ? Math.max(0, ime - bars.bottom) : 0);
            tell(w, v, held ? 0 : ime);
        }

        public void onGlobalLayout() {
            WebView w = web.get();
            if (w == null) return;
            if (Build.VERSION.SDK_INT >= 30) {
                View content = w.getParent() instanceof View ? (View) w.getParent() : null;
                if (content != null && content.getRootWindowInsets() != null) { apply(content, null); return; }
            }
            Rect r = new Rect();
            w.getWindowVisibleDisplayFrame(r);
            int h = w.getRootView().getHeight();
            if (h <= 0) return;
            int kb = h - r.bottom;
            if (kb <= h / 6) kb = 0;
            if (w.getPaddingBottom() != kb) w.setPadding(0, 0, 0, kb);
        }

        /** how much of the page the keyboard covers while it is held, for the window that is written in */
        void over(WebView w, View v, int px) {
            if (w == null || v == null) return;
            int dp = Math.round(px / v.getResources().getDisplayMetrics().density);
            if (dp == overDp) return;
            overDp = dp;
            w.evaluateJavascript("window.meridianKeyboardOver&&window.meridianKeyboardOver(" + dp + ")", null);
        }

        void tell(WebView w, View v, int px) {
            if (w == null || v == null) return;
            int dp = Math.round(px / v.getResources().getDisplayMetrics().density);
            if (dp == keyboardDp) return;
            keyboardDp = dp;
            w.evaluateJavascript("window.meridianKeyboard&&window.meridianKeyboard(" + dp + ")", null);
        }
    }
}
