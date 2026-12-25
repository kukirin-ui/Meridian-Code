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
 * read back; window.MeridianOriginMove exists only while it runs. If the page fails, stalls for STALL_MS (the page sends
 * alive() while it works) or the copy does not verify, the move is abandoned (OriginMove.abandon: back to EXPORT, staging
 * dropped), the app opens on file:// as before, and the next start exports afresh. One OriginMove per process, and a
 * new load() ends a move still running for an activity that is gone. Mixed content stays off (the WebView's default):
 * a model server on this phone (http://127.0.0.1, localhost) is not mixed content, and http to other hosts is not
 * allowed by the apps' network security config anyway.
 * Sources: https://developer.android.com/develop/ui/views/layout/webapps/load-local-content (appassets origin,
 * shouldInterceptRequest, setAllowFileAccess(false));
 * https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion;
 * https://developer.android.com/reference/android/webkit/WebSettings#setMixedContentMode(int);
 * https://www.w3.org/TR/mixed-content/#a-priori-authenticated-url (loopback is not mixed content);
 * https://developer.android.com/privacy-and-security/security-config#CleartextTrafficPermitted
 */
public final class AssetOrigin {
    private static final String TAG = "MeridianOrigin";
    private static final String BOOT_TAG = "MeridianBootOrigin";
    private static final String BRIDGE = "MeridianOriginMove";
    private static final String OLD_BASE = "file:///android_asset/www/";
    private static final long STALL_MS = 30_000, TICK_MS = 5_000;
    private static final String PAGE = "meridian-origin-move.html";

    private static OriginMove move;   // one per process (UI thread)
    private static Run running;        // the move in progress, if any (UI thread)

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

    /** Shows the app's page: on the asset origin with file access off once the move is done, else after the move. */
    public static void load(Activity a, WebView w) {
        w.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (move == null) move = new OriginMove(new MoveDir(new File(a.getApplicationContext().getFilesDir(), "origin-move")));
        if (running != null) { running.stop(); running = null; }
        OriginMove.Step before = move.step();
        OriginMove.Step settled = move.settled();
        Log.i(BOOT_TAG, "origin_load package=" + a.getPackageName() + " step_before=" + before + " step_after=" + settled);
        if (settled == OriginMove.Step.DONE) {
            Log.i(BOOT_TAG, "origin_decision package=" + a.getPackageName() + " action=skip_migration reason=already_done");
            open(w);
            return;
        }
        Log.i(BOOT_TAG, "origin_decision package=" + a.getPackageName() + " action=run_migration step=" + settled);
        running = new Run(a, w, move);
        running.start();
    }

    /** Shows another of the app's own pages, without a screen (com.meridian.shell.EngineService): only on the asset origin, so only
     *  once what the app stored under file:// has moved there. False: not yet, the app has to be opened once. */
    public static boolean loadEngines(Context c, WebView w, String page) {
        if (move == null) move = new OriginMove(new MoveDir(new File(c.getApplicationContext().getFilesDir(), "origin-move")));
        if (running != null || move.step() != OriginMove.Step.DONE) return false;
        WebSettings s = w.getSettings(); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); s.setAllowFileAccess(false);
        w.loadUrl(AppAssets.BASE + page);
        return true;
    }

    private static void open(WebView w) {
        Links.moved(true);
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
                if (gone()) { move.abandon(); stop(); return; }
                if (SystemClock.uptimeMillis() - last > STALL_MS) failed("the move page stopped answering");
                else ui.postDelayed(this, TICK_MS);
            }
        };

        Run(Activity a, WebView w, OriginMove move) { this.a = a; this.w = w; this.move = move; }

        void start() {
            w.addJavascriptInterface(new Bridge(this), BRIDGE);
            touch();
            ui.postDelayed(watch, TICK_MS);
            Log.i(BOOT_TAG, "origin_run_start package=" + a.getPackageName() + " step=" + move.step());
            show(move.step());
        }

        void touch() { last = SystemClock.uptimeMillis(); }

        void show(OriginMove.Step s) {
            String url = (s == OriginMove.Step.EXPORT ? OLD_BASE : AppAssets.BASE) + PAGE;
            Log.i(BOOT_TAG, "origin_page package=" + a.getPackageName() + " step=" + s + " url=" + url);
            w.loadUrl(url);
        }

        void exported(boolean ok) {
            ui.post(() -> {
                if (over) return;
                if (!ok) { Log.w(BOOT_TAG, "origin_export_end package=" + a.getPackageName() + " ok=false"); fallBack("the old storage did not arrive complete"); return; }
                Log.i(BOOT_TAG, "origin_export_end package=" + a.getPackageName() + " ok=true staged=" + move.count());
                touch();
                show(OriginMove.Step.IMPORT);
            });
        }

        void verified(OriginMove.Result r) {
            ui.post(() -> {
                if (over) return;
                Log.i(BOOT_TAG, "origin_verify package=" + a.getPackageName() + " result=" + r);
                if (!r.ok) { fallBack("the copy did not verify, " + r); return; }
                stop();
                Log.i(TAG, "storage moved to " + AppAssets.ORIGIN + ", " + r);
                if (!gone()) open(w);
            });
        }

        void failed(String why) {
            ui.post(() -> {
                if (over) return;
                fallBack(why);
            });
        }

        boolean gone() { return a.isFinishing() || a.isDestroyed(); }

        void stop() {
            over = true;
            ui.removeCallbacks(watch);
            w.removeJavascriptInterface(BRIDGE);
            if (running == this) running = null;
        }

        /** The move ends here. Already DONE (saved before something after it failed): the app opens on the asset origin,
         *  never on file://, whose storage is no longer the one the app uses. Else the move is abandoned. */
        void fallBack(String why) {
            Log.w(BOOT_TAG, "origin_fallback package=" + a.getPackageName() + " reason=" + why + " step=" + move.step());
            stop();
            if (move.abandon() == OriginMove.Step.DONE) {
                Log.w(TAG, "the move was already done (" + why + "); opening " + AppAssets.ORIGIN);
                if (!gone()) open(w);
                return;
            }
            Log.w(TAG, "storage stays on file:// for this start (" + why + "); the move starts over at the next start");
            if (!gone()) w.loadUrl(OLD_BASE + "index.html");
        }
    }

    /** window.MeridianOriginMove, only on the move page (meridian-origin-move.js). A failure in any call ends the move. */
    public static final class Bridge {
        private final Run run;
        private int puts, checks;
        private long putTotalMs, putMaxMs, checkTotalMs, checkMaxMs;

        Bridge(Run run) { this.run = run; }

        private <T> T guard(java.util.function.Supplier<T> f) {
            run.touch();
            try { return f.get(); }
            catch (RuntimeException e) { run.failed(String.valueOf(e)); throw e; }
        }

        @JavascriptInterface public String mode() { return guard(() -> run.move.step() == OriginMove.Step.EXPORT ? "export" : "import"); }
        @JavascriptInterface public void begin() { guard(() -> { run.move.exportBegin(); return null; }); }
        @JavascriptInterface public void put(String kind, String store, String key, String value) {
            long started = SystemClock.uptimeMillis();
            try { guard(() -> { run.move.exported(new OriginMove.Entry(kind, store, key, value)); return null; }); }
            finally {
                long ms = SystemClock.uptimeMillis() - started;
                puts++; putTotalMs += ms; putMaxMs = Math.max(putMaxMs, ms);
                if (puts == 1 || puts % 16 == 0) Log.i(BOOT_TAG, "origin_put package=" + run.a.getPackageName() + " count=" + puts + " last_ms=" + ms + " total_ms=" + putTotalMs + " max_ms=" + putMaxMs);
            }
        }
        @JavascriptInterface public void end(int count) {
            guard(() -> {
                boolean ok = run.move.exportEnd(count);
                Log.i(BOOT_TAG, "origin_put_summary package=" + run.a.getPackageName() + " expected=" + count + " calls=" + puts + " total_ms=" + putTotalMs + " max_ms=" + putMaxMs + " ok=" + ok);
                run.exported(ok);
                return null;
            });
        }
        @JavascriptInterface public int count() { return guard(run.move::count); }
        @JavascriptInterface public String entry(int i) { return guard(() -> run.move.entry(i).json()); }
        @JavascriptInterface public void checkBegin() { guard(() -> { run.move.checkBegin(); return null; }); }
        @JavascriptInterface public void check(String kind, String store, String key, String value) {
            long started = SystemClock.uptimeMillis();
            try { guard(() -> { run.move.readBack(new OriginMove.Entry(kind, store, key, value)); return null; }); }
            finally {
                long ms = SystemClock.uptimeMillis() - started;
                checks++; checkTotalMs += ms; checkMaxMs = Math.max(checkMaxMs, ms);
                if (checks == 1 || checks % 16 == 0) Log.i(BOOT_TAG, "origin_check package=" + run.a.getPackageName() + " count=" + checks + " last_ms=" + ms + " total_ms=" + checkTotalMs + " max_ms=" + checkMaxMs);
            }
        }
        @JavascriptInterface public void verify(int count) {
            guard(() -> {
                Log.i(BOOT_TAG, "origin_check_summary package=" + run.a.getPackageName() + " expected=" + count + " calls=" + checks + " total_ms=" + checkTotalMs + " max_ms=" + checkMaxMs);
                run.verified(run.move.verify(count));
                return null;
            });
        }
        @JavascriptInterface public void fail(String why) { run.failed("the move page: " + why); }
        /** the page is still working (a long IndexedDB read or write between bridge calls) */
        @JavascriptInterface public void alive() { run.touch(); }
    }
}
