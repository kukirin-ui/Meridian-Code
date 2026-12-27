package meridian.reach;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.os.StrictMode;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** One page. The HTML is the first frame. The database and Core are opened on another thread. */
public final class ReachActivity extends Activity {
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debug) StrictMode.setThreadPolicy(new StrictMode.ThreadPolicy.Builder().permitAll().build());
        final WebView web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(false);
        final ReachBridge bridge = new ReachBridge(this);
        web.addJavascriptInterface(bridge, "ReachNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !BridgeGate.own(String.valueOf(request.getUrl()));
            }
            @Override public void onPageFinished(WebView view, String url) { bridge.page(url); }
        });
        web.loadUrl(Name.PAGE);
        if (debug) {
            /* WebView reads its own files on this thread. A network call here still kills the process. */
            StrictMode.setThreadPolicy(new StrictMode.ThreadPolicy.Builder().detectNetwork().permitDiskReads().permitDiskWrites().penaltyLog().penaltyDeath().build());
        }
        new Thread(new Runnable() { public void run() {
            ReachRuntime runtime = new ReachRuntime(ReachActivity.this);
            bridge.ready(runtime);
            runtime.open();
        } }, "reach-open").start();
    }

    @Override public void onTrimMemory(int level) { super.onTrimMemory(level); }
}
