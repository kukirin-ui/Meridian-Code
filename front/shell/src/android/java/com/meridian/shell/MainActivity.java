package com.meridian.shell;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Rect;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.ArrayList;
import java.util.List;
import meridian.front.shell.LinkGuard;
import meridian.front.shell.Page;
import meridian.front.shell.ShellApp;
import meridian.phone.termuxjobs.TermuxBridge;

/**
 * The one screen of Chat, Gaming, Parallel and NullCloud. The window, the keyboard, the family settings and Termux are the same in
 * each; what differs is the {@link ShellApp} that app compiled in. The class keeps this name: the other apps start
 * {@code <package>/com.meridian.shell.MainActivity}.
 */
public class MainActivity extends Activity {
    public WebView web;
    public Page page;
    public TermuxBridge termux;
    public FamilyPrefs.Link family;
    ShellApp app;
    ConnectivityManager.NetworkCallback net;
    int keyboardDp = -1;

    static ShellApp findApp() {
        String[] names = {
            "meridian.front.chat.ChatShell",
            "meridian.front.gaming.GamingShell",
            "meridian.front.parallel.ParallelShell",
            "meridian.front.nullcloud.NullShell"
        };
        for (String n : names) {
            try { return (ShellApp) Class.forName(n).getField("APP").get(null); }
            catch (ClassNotFoundException e) { }
            catch (Throwable t) { return null; }
        }
        return null;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(true); s.setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient() {
            /** the page may use the microphone (and nothing else) */
            @Override public void onPermissionRequest(final PermissionRequest r) {
                runOnUiThread(() -> {
                    List<String> ok = new ArrayList<>();
                    String[] res = r.getResources();
                    if (res != null) for (String x : res) if ("android.webkit.resource.AUDIO_CAPTURE".equals(x)) ok.add(x);
                    if (ok.isEmpty()) r.deny(); else r.grant(ok.toArray(new String[0]));
                });
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { return com.meridian.port.Crash.recover(v, d); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return LinkGuard.override(v, r); }
        });
        web.setFocusable(true); web.setFocusableInTouchMode(true);

        page = new Page(this, web);
        TermuxBridge.receiver = TermuxResult.class;
        termux = new TermuxBridge(this, web);
        family = new FamilyPrefs.Link(this, web);
        web.addJavascriptInterface(family, "MeridianFamily");
        web.addJavascriptInterface(new CoreLink(this), "MeridianCoreLink");
        app = findApp();
        if (app != null) app.attach(this, web);
        com.meridian.port.Port.attach(web);
        CoreAsync.attach(web);
        web.loadUrl("file:///android_asset/www/index.html");
        setContentView(web);
        web.requestFocus();
        if (Build.VERSION.SDK_INT < 30) web.getViewTreeObserver().addOnGlobalLayoutListener(this::keyboardOld);
        window();
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService("connectivity");
            if (cm != null) {
                net = new ConnectivityManager.NetworkCallback() {
                    @Override public void onCapabilitiesChanged(Network n, NetworkCapabilities c) { signal(); }
                    @Override public void onLost(Network n) { signal(); }
                };
                cm.registerDefaultNetworkCallback(net);
            }
        } catch (Exception e) { net = null; }
        termux.askAtStart();
        linkedFrom(getIntent());
    }

    /** the page reads the network again */
    public void signal() { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.meridianSignal&&window.meridianSignal()", null); }); }

    /** Core's pairing brings the app back with meridian_linked */
    boolean linkedFrom(Intent i) {
        if (i == null || !i.getBooleanExtra("meridian_linked", false)) return false;
        i.removeExtra("meridian_linked");
        termux.markLinked();
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.meridianLinked&&window.meridianLinked()", null); });
        return true;
    }

    /** edge to edge, bars hidden until swiped, the cutout used; the keyboard height sent to the page */
    void window() {
        Window w = getWindow();
        w.addFlags(0x80000400);
        w.setStatusBarColor(0); w.setNavigationBarColor(0);
        if (Build.VERSION.SDK_INT >= 29) { w.setStatusBarContrastEnforced(false); w.setNavigationBarContrastEnforced(false); }
        if (Build.VERSION.SDK_INT >= 28) { WindowManager.LayoutParams lp = w.getAttributes(); lp.layoutInDisplayCutoutMode = 1; w.setAttributes(lp); }
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            w.getDecorView().setSystemUiVisibility(0x1706);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(2); }
            if (web != null) { web.setOnApplyWindowInsetsListener(this::insets); web.requestApplyInsets(); }
        } else w.getDecorView().setSystemUiVisibility(0x1706);
        if (web != null) web.post(() -> web.evaluateJavascript("document.documentElement.style.setProperty('--cutout','0px')", null));
    }

    /** the keyboard height becomes the view's bottom margin and is told to the page in dp */
    WindowInsets insets(View v, WindowInsets in) {
        int bottom = in.getInsets(WindowInsets.Type.ime()).bottom;
        if (v.getPaddingLeft() != 0 || v.getPaddingTop() != 0 || v.getPaddingRight() != 0 || v.getPaddingBottom() != 0) v.setPadding(0, 0, 0, 0);
        ViewGroup.LayoutParams lp = v.getLayoutParams();
        if (lp instanceof ViewGroup.MarginLayoutParams && ((ViewGroup.MarginLayoutParams) lp).bottomMargin != bottom) { ((ViewGroup.MarginLayoutParams) lp).bottomMargin = bottom; v.setLayoutParams(lp); }
        int dp = Math.round(bottom / v.getResources().getDisplayMetrics().density);
        if (dp != keyboardDp && web != null) { keyboardDp = dp; web.evaluateJavascript("window.meridianKeyboard&&window.meridianKeyboard(" + dp + ")", null); }
        return WindowInsets.CONSUMED;
    }

    /** before Android 11 the keyboard is found from the visible frame */
    void keyboardOld() {
        if (web == null) return;
        Rect r = new Rect(); web.getWindowVisibleDisplayFrame(r);
        int h = web.getRootView().getHeight();
        if (h <= 0) return;
        int kb = h - r.bottom; if (kb <= h / 6) kb = 0;
        if (web.getPaddingBottom() != kb) web.setPadding(0, 0, 0, kb);
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){ try { return window.meridianBack ? String(window.meridianBack()) : 'false'; } catch (e) { return 'false'; } })()",
            v -> { if (v == null || !v.contains("true")) moveTaskToBack(true); });
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); linkedFrom(i); if (app != null) app.newIntent(this, i); }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) window(); }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (family != null) family.pull();
        window();
        if (app != null) app.resume(this, web);
    }

    @Override protected void onPause() {
        if (app != null) app.pause(this, web);
        if (!com.meridian.port.Lease.held() && web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (family != null) family.close();
        try { if (net != null) ((ConnectivityManager) getSystemService("connectivity")).unregisterNetworkCallback(net); } catch (Exception e) { }
        if (app != null) app.destroy(this, web);
        super.onDestroy();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (app != null) app.activityResult(this, request, result, data);
    }

    @Override public void onRequestPermissionsResult(int request, String[] p, int[] r) {
        super.onRequestPermissionsResult(request, p, r);
        if (request == TermuxBridge.PERMISSION_REQUEST) termux.permissionResult();
        else if (app != null) app.permissions(this, request, p, r);
    }
}
