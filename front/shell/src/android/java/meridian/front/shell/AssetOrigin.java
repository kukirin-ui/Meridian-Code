package meridian.front.shell;

import android.app.Activity;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.util.Collections;

/**
 * The apps' pages on https://appassets.androidplatform.net (AppAssets) and, once, the move of what they stored under
 * file:// (OriginMove) before the WebView's file access goes off. MainActivity (Chat, Gaming, Parallel, NullCloud) and
 * Core's CoreActivity call serve() from shouldInterceptRequest and load() instead of loadUrl.
 * <p>
 * The move: the app's page meridian-origin-move.html (it runs meridian-origin-move.js) is opened first from
 * file:///android_asset/www/ (so it has the old origin's storage) to export, then from the asset origin to import and
 * read back; window.MeridianOriginMove exists only while it runs. If the page fails, stalls for STALL_MS or
 * the copy does not verify, the app opens on file:// as before and the move runs again at the next start.
 * Sources: https://developer.android.com/develop/ui/views/layout/webapps/load-local-content (appassets origin,
 * shouldInterceptRequest, setAllowFileAccess(false));
 * https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion;
 * https://developer.android.com/reference/android/webkit/WebSettings#setMixedContentMode(int)
 */
public final class AssetOrigin {
    private static final String TAG = "MeridianOrigin";
    private static final String BRIDGE = "MeridianOriginMove";
    private static final String OLD_BASE = "file:///android_asset/www/";
    private static final long STALL_MS = 30_000, TICK_MS = 5_000;
    private static final String PAGE = "meridian-origin-move.html";

    private AssetOrigin() { }

    /** shouldInterceptRequest: an asset for a GET on the asset origin, "not found" for anything else there, null elsewhere. */
    public static WebResourceResponse serve(Context c, WebResourceRequest r) {
        Uri u = r.getUrl();
        String url = u == null ? null : u.toString();
        if (!AppAssets.mine(url)) return null;
        String p = "GET".equals(r.getMethod()) ? AppAssets.path(url) : null;
        if (p != null) {
            try {
                String m = AppAssets.mime(p);
                return new WebResourceResponse(m, AppAssets.text(m) ? "utf-8" : null, c.getAssets().open(p));
            } catch (IOException notInApk) {
                Log.w(TAG, "no asset " + p);
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    /**
     * Shows the app's page: on the asset origin with file access off once the move is done, else after the move.
     * Pages on https may still reach a model server the user set on the local network over http (as they could from
     * file://); their Content-Security-Policy keeps scripts to the page's own files.
     */
    public static void load(Activity a, WebView w) {
        w.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        OriginMove move = new OriginMove(new MoveDir(new File(a.getFilesDir(), "origin-move")));
        if (move.settled() == OriginMove.Step.DONE) { open(w); return; }
        new Run(a, w, move).start();
    }

    private static void open(WebView w) {
        w.getSettings().setAllowFileAccess(false);
        w.loadUrl(AppAssets.START);
    }

    private static final class Run {
        final Activity a;
        final WebView w;
        final OriginMove move;
        final Handler ui = new Handler(Looper.getMainLooper());
        volatile long last;
        boolean over;   // UI thread only
        final Runnable watch = new Runnable() {
            @Override public void run() {
                if (over) return;
                if (SystemClock.uptimeMillis() - last > STALL_MS) failed("the move page stopped answering");
                else ui.postDelayed(this, TICK_MS);
            }
        };

        Run(Activity a, WebView w, OriginMove move) { this.a = a; this.w = w; this.move = move; }

        void start() {
            w.addJavascriptInterface(new Bridge(this), BRIDGE);
            touch();
            ui.postDelayed(watch, TICK_MS);
            show(move.step());
        }

        void touch() { last = SystemClock.uptimeMillis(); }

        void show(OriginMove.Step s) {
            w.loadUrl((s == OriginMove.Step.EXPORT ? OLD_BASE : AppAssets.BASE) + PAGE);
        }

        void exported(boolean ok) {
            ui.post(() -> {
                if (over) return;
                if (!ok) { fallBack("the old storage did not arrive complete"); return; }
                touch();
                show(OriginMove.Step.IMPORT);
            });
        }

        void verified(OriginMove.Result r) {
            ui.post(() -> {
                if (over) return;
                if (!r.ok) { fallBack("the copy did not verify, " + r); return; }
                stop();
                Log.i(TAG, "storage moved to " + AppAssets.ORIGIN + ", " + r);
                if (!gone()) open(w);
            });
        }

        void failed(String why) {
            ui.post(() -> {
                if (over) return;
                if (move.step() == OriginMove.Step.EXPORT) move.exportFailed();
                fallBack(why);
            });
        }

        boolean gone() { return a.isFinishing() || a.isDestroyed(); }

        void stop() {
            over = true;
            ui.removeCallbacks(watch);
            w.removeJavascriptInterface(BRIDGE);
        }

        void fallBack(String why) {
            stop();
            Log.w(TAG, "storage stays on file:// for this start (" + why + "); the move runs again at the next start");
            if (!gone()) w.loadUrl(OLD_BASE + "index.html");
        }
    }

    /** window.MeridianOriginMove, only on the move page (meridian-origin-move.js). A failure in any call ends the move. */
    public static final class Bridge {
        private final Run run;

        Bridge(Run run) { this.run = run; }

        private <T> T guard(java.util.function.Supplier<T> f) {
            run.touch();
            try { return f.get(); }
            catch (RuntimeException e) { run.failed(String.valueOf(e)); throw e; }
        }

        @JavascriptInterface public String mode() { return guard(() -> run.move.step() == OriginMove.Step.EXPORT ? "export" : "import"); }
        @JavascriptInterface public void begin() { guard(() -> { run.move.exportBegin(); return null; }); }
        @JavascriptInterface public void put(String kind, String store, String key, String value) { guard(() -> { run.move.exported(new OriginMove.Entry(kind, store, key, value)); return null; }); }
        @JavascriptInterface public void end(int count) { guard(() -> { run.exported(run.move.exportEnd(count)); return null; }); }
        @JavascriptInterface public int count() { return guard(run.move::count); }
        @JavascriptInterface public String entry(int i) { return guard(() -> run.move.entry(i).json()); }
        @JavascriptInterface public void checkBegin() { guard(() -> { run.move.checkBegin(); return null; }); }
        @JavascriptInterface public void check(String kind, String store, String key, String value) { guard(() -> { run.move.readBack(new OriginMove.Entry(kind, store, key, value)); return null; }); }
        @JavascriptInterface public void verify(int count) { guard(() -> { run.verified(run.move.verify(count)); return null; }); }
        @JavascriptInterface public void fail(String why) { run.failed("the move page: " + why); }
    }
}
