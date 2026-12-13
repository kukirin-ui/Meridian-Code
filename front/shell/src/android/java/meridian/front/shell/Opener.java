package meridian.front.shell;

import android.content.Intent;
import android.webkit.JavascriptInterface;

/**
 * App shortcuts (long-press an app's icon) and Core's Aurora tile open a screen with meridian://open/<what>. The intent
 * that opened or reached the app is kept here until the page takes it (window.MeridianOpen.take, from
 * front/shell/web/meridian-open.js), so a shortcut that starts the app waits for its page, and one that reaches an open
 * app is delivered at once. Each one is taken once; turning the phone does not open it again.
 */
public final class Opener {
    static final String PREFIX = "meridian://open/";
    private final Page page;
    private String pending = "";

    public Opener(Page page) { this.page = page; }

    /** the screen a link names: a short lower-case word, else "" */
    public static String what(String data) {
        if (data == null || !data.startsWith(PREFIX)) return "";
        String w = data.substring(PREFIX.length());
        return w.matches("[a-z][a-z0-9-]{0,31}") ? w : "";
    }

    /** an intent that opened or reached the app; true when it named a screen */
    public boolean from(Intent i) {
        if (i == null) return false;
        String w = what(i.getDataString());
        if (w.isEmpty()) return false;
        synchronized (this) { pending = w; }
        i.setData(null);
        page.call("window.meridianOpen&&window.meridianOpen()");
        return true;
    }

    /** the page takes the waiting screen ("" when none) */
    @JavascriptInterface public synchronized String take() { String w = pending; pending = ""; return w; }
}
