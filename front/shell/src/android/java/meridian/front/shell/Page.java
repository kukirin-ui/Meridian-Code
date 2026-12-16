package meridian.front.shell;

import android.app.Activity;
import android.webkit.WebView;
import org.json.JSONObject;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The shell's two ways to the page: a UI-thread script call and a window.__meridianEvent event.
 * The owner closes this bridge before WebView teardown; queued callbacks re-check liveness on the UI thread.
 */
public final class Page implements AutoCloseable {
    final Activity act;
    final WebView web;
    private final AtomicBoolean closed = new AtomicBoolean(false);

    public Page(Activity act, WebView web) { this.act = act; this.web = web; }

    /** Whether a page callback can still be delivered. */
    public boolean alive() {
        return !closed.get() && !act.isFinishing() && !act.isDestroyed() && web != null;
    }

    /** Called by the owning Activity before destroying its WebView. */
    @Override public void close() { closed.set(true); }

    /** Run this script in the page. A callback queued before onDestroy is discarded after close. */
    public void call(final String js) {
        if (!alive() || js == null) return;
        try {
            act.runOnUiThread(() -> {
                if (!alive()) return;
                try { web.evaluateJavascript(js, null); }
                catch (RuntimeException e) { android.util.Log.w("front.shell", "page callback was not delivered", e); }
            });
        } catch (RuntimeException e) {
            android.util.Log.w("front.shell", "page callback could not be queued", e);
        }
    }

    /** window.__meridianEvent({type, k1: v1, ...}) */
    public void event(String type, Object... kv) {
        if (!alive()) return;
        try {
            JSONObject o = new JSONObject().put("type", type);
            for (int i = 0; i + 1 < kv.length; i += 2) o.put(String.valueOf(kv[i]), kv[i + 1]);
            call("window.__meridianEvent&&window.__meridianEvent(" + o + ")");
        } catch (Exception e) {
            android.util.Log.w("front.shell", "the event was not sent", e);
        }
    }
}
