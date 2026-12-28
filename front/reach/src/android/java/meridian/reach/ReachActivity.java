package meridian.reach;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.StrictMode;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** One page. The first frame does not wait for Core. The page is freed 4 s after the owner leaves. */
public final class ReachActivity extends Activity {
    private WebView web;
    private ReachBridge bridge;
    private volatile ReachRuntime runtime;
    private final Rest rest = new Rest();
    private Handler handler;
    private final Runnable freePage = new Runnable() { public void run() { if (rest.due(System.currentTimeMillis())) dropPage(); } };

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        handler = new Handler(Looper.getMainLooper());
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debug) StrictMode.setThreadPolicy(new StrictMode.ThreadPolicy.Builder().permitAll().build());
        bridge = new ReachBridge(this);
        openPage();
        if (debug) {
            /* WebView reads its own files on this thread. A network call here still kills the process. */
            StrictMode.setThreadPolicy(new StrictMode.ThreadPolicy.Builder().detectNetwork().permitDiskReads().permitDiskWrites().penaltyLog().penaltyDeath().build());
        }
        new Thread(new Runnable() { public void run() {
            runtime = new ReachRuntime(ReachActivity.this);
            bridge.ready(runtime);
            runtime.lookAsync(new Runnable() { public void run() { tell(); } });
        } }, "reach-open").start();
    }

    private void openPage() {
        web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(false);
        web.addJavascriptInterface(bridge, "ReachNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !BridgeGate.own(String.valueOf(request.getUrl()));
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) { bridge.started(url); }
            @Override public void onPageFinished(WebView view, String url) { bridge.finished(url); }
        });
        bridge.started(Name.PAGE);
        web.loadUrl(Name.PAGE);
    }

    private void tell() {
        runOnUiThread(new Runnable() { public void run() {
            if (web != null) web.evaluateJavascript("window.reachRefresh&&window.reachRefresh()", null);
        } });
    }

    @Override protected void onStart() {
        super.onStart();
        handler.removeCallbacks(freePage);
        rest.back(System.currentTimeMillis());
        if (web == null) openPage();
        if (runtime != null) runtime.lookAsync(new Runnable() { public void run() { tell(); } });
    }

    @Override protected void onStop() {
        rest.left(System.currentTimeMillis());
        if (runtime != null) runtime.stopLooks();
        handler.removeCallbacks(freePage);
        handler.postDelayed(freePage, Rest.FREE_MS);
        super.onStop();
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (web != null) web.clearCache(false);
    }

    private void dropPage() {
        if (web == null) return;
        web.removeJavascriptInterface("ReachNative");
        web.loadUrl("about:blank");
        web.destroy();
        web = null;
        rest.free();
    }
}
