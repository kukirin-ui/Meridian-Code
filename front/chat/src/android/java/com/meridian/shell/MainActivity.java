package com.meridian.shell;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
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
import meridian.agent.turn.AgentBridge;
import meridian.agent.turn.AgentExecutor;
import meridian.agent.turn.AgentPhone;
import meridian.cloud.complete.ChatClient;
import meridian.core.secrets.SecretStore;
import meridian.core.secrets.Secrets;
import meridian.engine.modelstore.HfBridge;
import meridian.front.shell.LinkGuard;
import meridian.front.shell.Page;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import meridian.phone.files.FilesBridge;
import meridian.phone.netswitch.Vpn;
import meridian.phone.termuxjobs.TermuxBridge;
import meridian.voice.ears.Ears;

/**
 * Meridian Chat's one screen, written in Java from the old shell's smali (MainActivity: onCreate, r, the window and
 * keyboard helpers f, g, h, o, a.m; the clients p and u; i(0..4); j; q; the lifecycle). It loads the assembled page and
 * connects the bridges; what each bridge does is in its station.
 */
public class MainActivity extends Activity {
    WebView web; Page page; TermuxBridge termux; FilesBridge files; Ears ears; FamilyPrefs.Link family;
    ConnectivityManager.NetworkCallback net; int keyboardDp = -1;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(true); s.setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient() {
            /** i(4): the page may use the microphone (and nothing else) */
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
        Secrets keys = SecretStore.open(this);
        TermuxBridge.receiver = TermuxResult.class;
        termux = new TermuxBridge(this, web);
        files = new FilesBridge(this, page, termux);
        ears = new Ears(this, web);
        AgentPhone phone = new AgentPhone(this);
        ChatClient client = new ChatClient(keys, () -> Vpn.active(this));
        AgentBridge agent = new AgentBridge(this, page, new AgentExecutor(phone, client::completeWithTools, client::complete, null));
        web.addJavascriptInterface(new Deck(this, web, termux, files, new AppsBridge(this), new DeviceBridge(this, web), keys, new HfBridge(this, page, keys), ears, agent), "MeridianPhone");
        com.meridian.port.Port.attach(web);
        CoreAsync.attach(web);
        web.addJavascriptInterface(new CoreLink(this), "MeridianCoreLink");
        family = new FamilyPrefs.Link(this, web);
        web.addJavascriptInterface(family, "MeridianFamily");
        web.addJavascriptInterface(new BrainLink(this), "MeridianBrain");
        web.addJavascriptInterface(new CoreElevate(this), "MeridianElevate");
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
        AgentPhone.host = this;
        termux.askAtStart();
        linkedFrom(getIntent());
    }

    /** i(1): the page reads the network again */
    void signal() { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.meridianSignal&&window.meridianSignal()", null); }); }

    /** Core's pairing brings Chat back with meridian_linked: Termux is linked, and the page hears it (i(3)) */
    boolean linkedFrom(Intent i) {
        if (i == null || !i.getBooleanExtra("meridian_linked", false)) return false;
        i.removeExtra("meridian_linked");
        termux.markLinked();
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.meridianLinked&&window.meridianLinked()", null); });
        return true;
    }

    /** r: edge to edge, bars hidden until swiped, the cutout used; the keyboard height sent to the page */
    void window() {
        Window w = getWindow();
        w.addFlags(0x80000400 /* FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS | FLAG_FULLSCREEN */);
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

    /** h: the keyboard (IME) height becomes the view's bottom margin and is told to the page in dp */
    WindowInsets insets(View v, WindowInsets in) {
        int bottom = in.getInsets(WindowInsets.Type.ime()).bottom;
        if (v.getPaddingLeft() != 0 || v.getPaddingTop() != 0 || v.getPaddingRight() != 0 || v.getPaddingBottom() != 0) v.setPadding(0, 0, 0, 0);
        ViewGroup.LayoutParams lp = v.getLayoutParams();
        if (lp instanceof ViewGroup.MarginLayoutParams && ((ViewGroup.MarginLayoutParams) lp).bottomMargin != bottom) { ((ViewGroup.MarginLayoutParams) lp).bottomMargin = bottom; v.setLayoutParams(lp); }
        int dp = Math.round(bottom / v.getResources().getDisplayMetrics().density);
        if (dp != keyboardDp && web != null) { keyboardDp = dp; web.evaluateJavascript("window.meridianKeyboard&&window.meridianKeyboard(" + dp + ")", null); }
        return WindowInsets.CONSUMED;
    }

    /** o: before Android 11 the keyboard is found from the visible frame and kept clear with padding */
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

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); linkedFrom(i); }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) window(); }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        AgentPhone.host = this;
        if (family != null) family.pull();
        window();
        ears.resumed();
    }

    @Override protected void onPause() {
        AgentPhone.host = null;
        ears.paused();
        if (!com.meridian.port.Lease.held() && web != null) web.onPause();   // a task lease keeps the page running
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (family != null) family.close();
        ears.destroyed();
        try { if (net != null) ((ConnectivityManager) getSystemService("connectivity")).unregisterNetworkCallback(net); } catch (Exception e) { }
        AgentPhone.host = null;
        super.onDestroy();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        files.result(request, result, data);
    }

    @Override public void onRequestPermissionsResult(int request, String[] p, int[] r) {
        super.onRequestPermissionsResult(request, p, r);
        if (request == TermuxBridge.PERMISSION_REQUEST) termux.permissionResult();
        else if (request == Ears.PERMISSION_REQUEST) ears.permissionResult();
    }
}
