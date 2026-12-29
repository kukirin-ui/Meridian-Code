package com.meridian.shell;

import android.app.Activity;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.ArrayList;
import java.util.List;
import meridian.front.shell.AssetOrigin;
import meridian.front.shell.BackGesture;
import meridian.front.shell.LinkGuard;
import meridian.front.shell.Opener;
import meridian.front.shell.Rest;
import meridian.front.shell.RunNotice;
import meridian.front.shell.ShareOut;
import meridian.front.shell.Page;
import meridian.front.shell.ShellApp;
import meridian.front.shell.SystemBars;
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
    public Opener opener;
    public RunNotice notice;
    Rest rest;   /* only the app in front works */
    ShellApp app;
    boolean front;   /* on the screen now */
    ConnectivityManager.NetworkCallback net;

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
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(true);   /* until the stored data has moved off file:// (AssetOrigin) */ s.setAllowContentAccess(false);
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
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return AssetOrigin.serve(v.getContext(), r); }
        });
        web.setFocusable(true); web.setFocusableInTouchMode(true);

        page = new Page(this, web);
        TermuxBridge.receiver = TermuxResult.class;
        termux = new TermuxBridge(this, web);
        family = new FamilyPrefs.Link(this, web);
        web.addJavascriptInterface(family, "MeridianFamily");
        web.addJavascriptInterface(new CoreLink(this), "MeridianCoreLink");
        opener = new Opener(page);
        web.addJavascriptInterface(opener, "MeridianOpen");
        web.addJavascriptInterface(new ShareOut(this), "MeridianShareOut");
        SystemBars.bridge(web);
        web.addJavascriptInterface(new meridian.front.shell.FamilyOpen(this), "MeridianApps");   /* the system map opens the page an engine lives on */
        web.addJavascriptInterface(new BackGesture(this, this::pageBack), "MeridianBackState");
        notice = new RunNotice(this, page);
        web.addJavascriptInterface(notice, "MeridianRunNotice");
        rest = new Rest(this, web, true, () -> com.meridian.port.Lease.held() ? "Core keeps it for a long task" : EngineService.needed() ? "another app waits for it" : "");
        rest.elsewhere(getIntent());
        app = findApp();
        if (app != null) app.attach(this, web);
        com.meridian.port.Port.attach(web);
        CoreAsync.attach(web);
        AssetOrigin.load(this, web);
        EngineService.screen(this, web);
        setContentView(web);
        rest.show();
        web.requestFocus();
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
        opener.from(getIntent());
    }

    /** the page reads the network again */
    public void signal() { if (page == null || !page.alive()) return; runOnUiThread(() -> { if (page != null && page.alive()) web.evaluateJavascript("window.meridianSignal&&window.meridianSignal()", null); }); }

    /** Core's pairing brings the app back with meridian_linked */
    boolean linkedFrom(Intent i) {
        if (i == null || !i.getBooleanExtra("meridian_linked", false)) return false;
        i.removeExtra("meridian_linked");
        termux.markLinked();
        runOnUiThread(() -> { if (page != null && page.alive()) web.evaluateJavascript("window.meridianLinked&&window.meridianLinked()", null); });
        return true;
    }

    /** the page below the status and navigation bars; the keyboard height is still told to the page */
    void window() { SystemBars.attach(this, web); }

    /** an agent's or Self-Test's touch is shown on the screen */
    @Override public boolean dispatchTouchEvent(android.view.MotionEvent e) { meridian.front.shell.TouchPulse.see(this, e); return super.dispatchTouchEvent(e); }

    /** Back before Android 13 (Android 13+: BackGesture calls pageBack while the page has somewhere to go back to) */
    @Override public void onBackPressed() {
        if (page == null || !page.alive()) { super.onBackPressed(); return; }
        pageBack();
    }

    /** the page goes one step back; when it has none left, the app goes to the back */
    void pageBack() {
        if (page == null || !page.alive()) { moveTaskToBack(true); return; }
        BackGesture.page(web, () -> page != null && page.alive(), () -> moveTaskToBack(true));
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); linkedFrom(i); if (opener != null) opener.from(i); if (app != null) app.newIntent(this, i); }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) window(); }

    @Override protected void onResume() {
        super.onResume();
        front = true;
        com.meridian.port.NearTermux.screen(this, true);   /* a model that starts now gets the phone's fast cores */
        if (web != null) web.onResume();
        if (family != null) family.pull();
        window();
        if (notice != null) notice.shown(true);
        if (rest != null) rest.resumed();
        if (app != null) app.resume(this, web);
    }

    @Override protected void onPause() {
        front = false;
        if (rest != null) rest.paused();
        if (notice != null) notice.shown(false);
        if (app != null) app.pause(this, web);
        if (!com.meridian.port.Lease.held() && !EngineService.needed() && web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onStop() { com.meridian.port.NearTermux.screen(this, false); super.onStop(); }

    @Override protected void onDestroy() {
        EngineService.screenClosed(this);
        if (page != null) page.close();
        if (family != null) family.close();
        if (notice != null) notice.close();
        if (rest != null) rest.close();
        try { if (net != null) ((ConnectivityManager) getSystemService("connectivity")).unregisterNetworkCallback(net); } catch (Exception e) { }
        if (app != null) app.destroy(this, web);
        WebView doomed = web;
        web = null; /* callbacks posted after this point must not target the old renderer */
        if (doomed != null) {
            doomed.stopLoading();
            android.view.ViewParent parent = doomed.getParent();
            if (parent instanceof android.view.ViewGroup) ((android.view.ViewGroup) parent).removeView(doomed);
            doomed.destroy();
        }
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
