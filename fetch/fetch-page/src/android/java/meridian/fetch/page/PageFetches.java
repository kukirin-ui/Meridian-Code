package meridian.fetch.page;

import android.content.Context;
import android.webkit.WebView;

import com.meridian.port.Net;

import org.json.JSONObject;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * An app page's reads from the web (Chat's and Parallel's window.MeridianPhone): never on the page's thread, at most three at
 * once and 16 waiting, each asked at the owner's internet switch first (phone/net-switch), each stoppable by its id. The answer
 * comes to window.__meridianFetchResult(id, text), and no more once the page is closed.
 */
public final class PageFetches implements AutoCloseable {
    private final Context app;
    private final WebView web;
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final ConcurrentHashMap<String, FetchCancellation> open = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor pool = new ThreadPoolExecutor(2, 3, 30, TimeUnit.SECONDS, new LinkedBlockingQueue<>(16), r -> { Thread t = new Thread(r, "meridian-fetch"); t.setDaemon(true); return t; });

    public PageFetches(Context app, WebView web) { this.app = app; this.web = web; }

    public void page(String id, String url) { run(id, true, url, "", "", ""); }
    public void get(String id, String url, String header, String value, String allowedOrigin) { run(id, false, url, header, value, allowedOrigin); }
    public void cancel(String id) { FetchCancellation token = id == null ? null : open.remove(id); if (token != null) token.cancel(); }
    public void cancelAll() { for (FetchCancellation token : open.values()) token.cancel(); open.clear(); }
    @Override public void close() { if (!closed.compareAndSet(false, true)) return; cancelAll(); pool.shutdownNow(); }

    /** a page in one call, for what still asks that way; the switch is asked here too */
    public static String now(Context app, String url) {
        try { Net.check(app, url); return PageReader.read(url); }
        catch (java.io.IOException blocked) { return "ERR " + String.valueOf(blocked.getMessage()); }
    }

    private void run(String id, boolean page, String url, String header, String value, String allowedOrigin) {
        if (id == null || id.isEmpty() || id.length() > 100 || closed.get()) return;
        FetchCancellation token = new FetchCancellation();
        if (open.putIfAbsent(id, token) != null) return;
        try {
            pool.execute(() -> {
                String result;
                try {
                    Net.check(app, url);
                    result = page ? PageReader.read(url, token) : WebGet.get(url, header, value, allowedOrigin, token);
                } catch (java.io.IOException blocked) {
                    result = "ERR " + String.valueOf(blocked.getMessage());
                } catch (RuntimeException e) { result = page ? PageReader.CANNOT : "ERR fetch failed"; }
                finally { open.remove(id, token); }
                deliver(id, result, token);
            });
        } catch (RuntimeException e) {
            open.remove(id, token);
            deliver(id, "ERR fetch queue full", token);
        }
    }

    private void deliver(String id, String text, FetchCancellation token) {
        if (closed.get() || token.isCancelled()) return;
        try {
            web.post(() -> {
                if (!closed.get() && !token.isCancelled()) web.evaluateJavascript(
                        "window.__meridianFetchResult&&window.__meridianFetchResult(" + JSONObject.quote(id) + "," + JSONObject.quote(text) + ")", null);
            });
        } catch (RuntimeException ignored) { }
    }
}
