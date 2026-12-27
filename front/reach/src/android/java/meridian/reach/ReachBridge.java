package meridian.reach;

import android.app.Activity;
import android.content.Intent;
import android.webkit.JavascriptInterface;

import java.util.Map;

import meridian.kernel.json.Json;

/** The smallest bridge. It checks the page and the arguments, then asks the session. */
public final class ReachBridge {
    private final Activity activity;
    private volatile ReachRuntime runtime;
    private volatile String pageUrl = "";

    public ReachBridge(Activity activity) { this.activity = activity; }
    public void ready(ReachRuntime runtime) { this.runtime = runtime; }
    public void page(String url) { pageUrl = url == null ? "" : url; }

    @JavascriptInterface public String call(String method, String args) {
        ReachRuntime rt = await();
        if (rt == null) return BridgeGate.err("Reach is still opening its database.");
        String out = rt.call(pageUrl, method, args);
        launch(out);
        return out;
    }

    private ReachRuntime await() {
        long end = System.currentTimeMillis() + 2000L;
        while (runtime == null && System.currentTimeMillis() < end) {
            try { Thread.sleep(10L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return runtime; }
        }
        return runtime;
    }

    @SuppressWarnings("unchecked")
    private void launch(String out) {
        try {
            Object o = Json.parse(out);
            if (!(o instanceof Map)) return;
            if (!Name.CORE_PKG.equals(((Map<String, Object>) o).get("launch"))) return;
            activity.runOnUiThread(new Runnable() { public void run() {
                Intent i = activity.getPackageManager().getLaunchIntentForPackage(Name.CORE_PKG);
                if (i != null) activity.startActivity(i);
            } });
        } catch (RuntimeException ignored) { /* the page still has the sentence */ }
    }
}
