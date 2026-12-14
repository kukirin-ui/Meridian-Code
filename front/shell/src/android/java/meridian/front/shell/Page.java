package meridian.front.shell;

import android.app.Activity;
import android.webkit.WebView;
import org.json.JSONObject;

/**
 * The shell's two ways to the page, written in Java from the old Chat shell's smali (MainActivity.s, t and the runnable
 * v): a call of page script on the UI thread, and an event {type, key: value, ...} to window.__meridianEvent.
 */
public final class Page {
    final Activity act; final WebView web;

    public Page(Activity act, WebView web) { this.act = act; this.web = web; }

    /** v: run this script in the page */
    public void call(final String js) { act.runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); }); }

    /** t and s: window.__meridianEvent({type, k1: v1, ...}) */
    public void event(String type, Object... kv) {
        try {
            JSONObject o = new JSONObject().put("type", type);
            for (int i = 0; i + 1 < kv.length; i += 2) o.put(String.valueOf(kv[i]), kv[i + 1]);
            call("window.__meridianEvent&&window.__meridianEvent(" + o + ")");
        } catch (Exception e) { android.util.Log.w("front.shell", "the event was not sent", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }
}
