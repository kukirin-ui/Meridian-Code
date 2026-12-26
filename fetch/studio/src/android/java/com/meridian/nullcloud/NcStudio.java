package com.meridian.nullcloud;

import android.app.Dialog;
import android.content.Context;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.File;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.meridian.port.Net;

/**
 * 3.0.00: window.MeridianStudio, NullCloud's Studio (Write, Learn, Scrape). Attached after Port.attach in MainActivity.
 *
 *   get(id, url, headersJson)  GET a public HTTPS page with optional headers (a search provider's key). The body is decoded
 *                              as it streams and written to this app's cache in parts of PART characters, so a page of any
 *                              size passes: no byte cap. The only stop is real capacity: free storage below RESERVE (the
 *                              same floor Core's Survival Mode uses). Answer: window.ncStudioGot(id, {status, url, type,
 *                              parts, chars, ms, error?}).
 *   read(id, url)              one page or PDF for research.read (fetch/fetch-page): the reader's fetch (NcNet, NcPdf: its size
 *                              limits, pinned addresses and the internet switch) without a stored body. Answer:
 *                              window.__meridianResearchGot(id, {status, url, type, kind, html | text, pages, truncated, error?}).
 *   part(id, k)                part k of a fetched body ("" past the end).
 *   cancel(id)                 stop a fetch in flight: its connection is closed, so the request ends on the wire too.
 *   drop(id)                   delete one fetched body.
 *   cache()                    {files, bytes, free} for the Storage & Cache Manager.
 *   clear()                    delete every fetched body.
 *   browse(url)                the web, unchanged, in a pane over the app (Google's results page as Google shows it). Its
 *                              bar has "Add to research": window.ncStudioAdd({url, title}) for the page on screen.
 *
 * Only public HTTPS addresses: every DNS result is checked and pinned for each hop. Cleartext HTTP is restricted to loopback by Android network security policy.
 */
public final class NcStudio {
    static final int PART = 262144;                     /* characters per part: one JS string per bridge call, well under Binder */
    static final long RESERVE = 512L * 1024 * 1024;     /* free storage kept for Android and the suite (Survival Mode floor) */
    static final String UA = "Mozilla/5.0 (Linux; Android 16; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36";
    static final Pattern NAME = Pattern.compile("[A-Za-z0-9-]{1,64}");

    private final WeakReference<WebView> web;
    private final meridian.fetch.cache.PartStore store;   /* the fetched bodies, in parts (fetch/cache) */
    private final android.content.Context app;
    private final ExecutorService pool = Executors.newFixedThreadPool(Math.max(2, Runtime.getRuntime().availableProcessors() / 2));
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Dialog pane;
    private final java.util.concurrent.ConcurrentHashMap<String, HttpURLConnection> live = new java.util.concurrent.ConcurrentHashMap<String, HttpURLConnection>();
    private final java.util.Set<String> cancelled = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<String, Boolean>());

    private NcStudio(WebView w) {
        web = new WeakReference<WebView>(w);
        store = new meridian.fetch.cache.PartStore(new File(w.getContext().getCacheDir(), "studio"), PART, RESERVE);
        app = w.getContext().getApplicationContext();
    }

    public static void attach(WebView w) {
        try { w.addJavascriptInterface(new NcStudio(w), "MeridianStudio"); } catch (Throwable t) { Log.w("MeridianStudio", "window.MeridianStudio not attached", t); }
    }

    /* ---------------------------------------------------------------- 3.0.00: the Morning Radar (NcRadar) */

    /** "schedule" (once a day, the morning; idempotent), "now" (a run on its own thread; the page hears ncRadarDone(report)),
        "state" (the last run's report from Core) */
    @JavascriptInterface
    public String radar(String op) {
        if ("schedule".equals(op)) return NcRadar.schedule(app);
        if ("now".equals(op)) {
            pool.execute(new Runnable() { public void run() {
                JSONObject r = NcRadar.collect(app);
                call("ncRadarDone", "radar", r.toString());
                /* the news shows at once; how close each item is to the library comes after it, on a thread of its own */
                new Thread(() -> { NcRadar.rank(app); call("ncRadarDone", "radar", r.toString()); }, "nc-radar-rank").start();
            } });
            return "started";
        }
        if ("state".equals(op)) return NcRadar.list(app, "radar.meta").optString("last", "{}");
        return "";
    }

    /* ---------------------------------------------------------------- fetch */

    @JavascriptInterface
    public void get(final String id, final String url, final String headers) {
        if (!meridian.fetch.cache.PartStore.validId(id)) return;
        // A reused request id starts a fresh generation; cancellation after this point belongs to this run.
        cancelled.remove(id);
        pool.execute(new Runnable() { public void run() {
            JSONObject o = new JSONObject();
            long t0 = System.currentTimeMillis();
            try {
                fetch(id, url, headers, o);
            } catch (Throwable t) {
                try { o.put("status", o.optInt("status", 0)).put("error", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
            }
            live.remove(id);
            cancelled.remove(id);
            try { o.put("ms", System.currentTimeMillis() - t0); } catch (Throwable ignored) { }
            call("ncStudioGot", id, o.toString());
        }});
    }

    @JavascriptInterface
    public void read(final String id, final String url) {
        if (!meridian.fetch.cache.PartStore.validId(id)) return;
        cancelled.remove(id);
        pool.execute(new Runnable() { public void run() {
            JSONObject o = new JSONObject();
            try {
                NcNet.Page p = NcNet.get(url, app, new NcNet.ConnectionObserver() {
                    public void opened(HttpURLConnection c) { live.put(id, c); if (cancelled.contains(id)) c.disconnect(); }
                    public void closed(HttpURLConnection c) { live.remove(id, c); }
                    public boolean cancelled() { return cancelled.contains(id); }
                });
                o.put("status", p.status).put("url", p.url).put("type", p.type).put("truncated", p.truncated);
                if (p.pdfFile != null) {
                    try {
                        NcPdf.Result r = NcPdf.extract(app, null, p.pdfFile);
                        o.put("kind", "pdf").put("text", r.text).put("pages", r.pages).put("truncated", r.truncated || p.truncated);
                        if (r.error != null) o.put("error", r.error);
                    } finally { if (!p.pdfFile.delete()) Log.w("MeridianStudio", "a fetched PDF was not deleted"); }
                } else o.put("kind", "html").put("html", p.body);
            } catch (Throwable t) {
                o = new JSONObject();
                try { o.put("status", 0).put("error", cancelled.contains(id) ? "Stopped." : String.valueOf(t.getMessage())); } catch (Throwable ignored) { /* put refuses only a null name: https://developer.android.com/reference/org/json/JSONObject#put(java.lang.String,%20int) */ }
            }
            cancelled.remove(id);
            call("__meridianResearchGot", id, o.toString());
        }});
    }

    private void fetch(String id, String start, String headers, JSONObject o) throws Exception {
        drop(id);
        String u = start == null ? "" : start.trim();
        JSONObject h = headers == null || headers.isEmpty() ? new JSONObject() : new JSONObject(headers);
        for (int hop = 0; hop < 10; hop++) {
            if (!u.startsWith("https://")) throw new Exception("Public links must use HTTPS; cleartext HTTP is loopback-only.");
            URL url = new URL(u);
            if (!NcNet.publicHost(url.getHost())) throw new Exception("That address is not on the public web.");
            com.meridian.port.Net.check(app, u);   /* 3.0.00: NullCloud's internet switch and the family's master switch */
            if (cancelled.contains(id)) throw new Exception("Stopped.");
            HttpURLConnection c = NcNet.open(u, 15000, 60000);
            live.put(id, c);
            // Close the check/open/register race: cancel() may run after the check but before live.put().
            if (cancelled.contains(id)) {
                live.remove(id, c);
                c.disconnect();
                throw new Exception("Stopped.");
            }
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.5");
            c.setRequestProperty("Accept-Language", "en,hr;q=0.8,*;q=0.5");
            for (Iterator<String> it = h.keys(); it.hasNext(); ) {
                String k = it.next();
                if (!NAME.matcher(k).matches() || k.equalsIgnoreCase("host") || k.equalsIgnoreCase("cookie")) continue;
                c.setRequestProperty(k, h.optString(k, ""));
            }
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                live.remove(id);
                if (loc == null) throw new Exception("Redirect without a target.");
                u = new URL(url, loc).toString();
                continue;
            }
            String type = c.getContentType() == null ? "" : c.getContentType().toLowerCase();
            o.put("status", code).put("url", u).put("type", type);
            long expect = c.getContentLengthLong();
            String range = c.getHeaderField("Content-Range");
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in == null) { c.disconnect(); o.put("parts", 0).put("chars", 0); return; }
            Counting cin = new Counting(in);
            Reader r = new InputStreamReader(cin, charset(type));
            char[] buf = new char[PART];
            int parts = 0;
            long chars = 0;
            boolean cut = false;
            String err = null;
            try {
                while (true) {
                    int got = 0, n;
                    while (got < PART && (n = r.read(buf, got, PART - got)) > 0) got += n;
                    if (got == 0) break;
                    if (cancelled.contains(id)) { cut = true; err = "Stopped."; break; }
                    if (store.nearlyFull()) { cut = true; err = "Storage is nearly full: the page was stopped at " + chars + " characters."; break; }
                    store.write(id, parts, buf, got);
                    parts++;
                    chars += got;
                    if (got < PART) break;
                }
            } catch (java.io.IOException io) {
                cut = true;
                err = cancelled.contains(id) ? "Stopped." : "The connection ended before the page finished.";
            } finally {
                try { r.close(); } catch (Throwable ignored) { }
                c.disconnect();
                live.remove(id);
            }
            if (NcRangeDownload.bodyShort(code, range, expect, cin.n)) cut = true;
            o.put("parts", parts).put("chars", chars);
            if (cut) o.put("truncated", true);
            if (err != null) o.put("error", err);
            return;
        }
        throw new Exception("Too many redirects.");
    }

    /** Counts the bytes read so a short body can be told from a finished one. */
    private static final class Counting extends java.io.FilterInputStream {
        long n;
        Counting(InputStream in) { super(in); }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException {
            int r = super.read(b, off, len);
            if (r > 0) n += r;
            return r;
        }
        @Override public int read() throws java.io.IOException {
            int r = super.read();
            if (r >= 0) n++;
            return r;
        }
    }

    static Charset charset(String type) {
        Matcher m = Pattern.compile("charset=([\\w.:-]+)").matcher(type);
        try { if (m.find()) return Charset.forName(m.group(1)); } catch (Throwable ignored) { }
        return Charset.forName("UTF-8");
    }

    @JavascriptInterface
    public String part(String id, int k) { return store.part(id, k); }

    @JavascriptInterface
    public void cancel(String id) {
        if (!meridian.fetch.cache.PartStore.validId(id)) return;
        cancelled.add(id);
        HttpURLConnection c = live.remove(id);
        // Do not queue disconnect on the same bounded pool as blocking fetches: every worker may be
        // blocked in connect/read, which would put cancellation behind the work it must stop.
        if (c != null) {
            try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }

    @JavascriptInterface
    public void drop(String id) { store.drop(id); }

    @JavascriptInterface
    public String cache() {
        long[] st = store.stats();
        try { return new JSONObject().put("files", st[0]).put("bytes", st[1]).put("free", st[2]).put("reserve", RESERVE).toString(); }
        catch (Throwable t) { return "{}"; }
    }

    @JavascriptInterface
    public String clear() { return String.valueOf(store.clear()); }

    /* ---------------------------------------------------------------- the web, unchanged, in a pane */

    private boolean browseAllowed(String url) {
        if (url == null || !(url.startsWith("https://") || Net.local(url))) return false;
        try { return Net.allowed(app, url); } catch (Throwable ignored) { return false; }
    }

    private WebResourceResponse blockedBrowseResponse(String url) {
        byte[] body = ("Offline: Meridian's app, family or hard-offline network gate blocked " + String.valueOf(url))
            .getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked by Meridian network policy",
            java.util.Collections.<String, String>emptyMap(), new ByteArrayInputStream(body));
    }

    @JavascriptInterface
    public void browse(final String url) {
        final WebView host = web.get();
        if (host == null) return;
        try { Net.check(app, url); }
        catch (java.io.IOException blocked) {
            ui.post(() -> android.widget.Toast.makeText(app, String.valueOf(blocked.getMessage()), android.widget.Toast.LENGTH_SHORT).show());
            return;
        }
        if (!browseAllowed(url)) {
            ui.post(() -> android.widget.Toast.makeText(app, "Only HTTPS or a local destination can be opened here.", android.widget.Toast.LENGTH_SHORT).show());
            return;
        }
        ui.post(new Runnable() { public void run() {
            try { open(host, url); } catch (Throwable t) { Log.w("MeridianStudio", "could not open the web pane", t); }
        }});
    }

    private void open(final WebView host, String url) {
        if (!browseAllowed(url)) {
            android.widget.Toast.makeText(host.getContext(), "Meridian's network switch blocks this page.", android.widget.Toast.LENGTH_SHORT).show();
            return;
        }
        Context ctx = host.getContext();
        if (pane != null) { try { pane.dismiss(); } catch (Throwable ignored) { } }
        final Dialog d = new Dialog(ctx, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout root = new LinearLayout(ctx);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#04120E"));

        LinearLayout bar = new LinearLayout(ctx);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        int pad = (int) (8 * ctx.getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad, pad, pad);
        final TextView title = new TextView(ctx);
        title.setTextColor(Color.WHITE);
        title.setSingleLine(true);
        title.setText(url);
        Button close = new Button(ctx);
        close.setText("Close");
        Button add = new Button(ctx);
        add.setText("Add to research");
        bar.addView(close);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        bar.addView(add);

        final WebView v = new WebView(ctx);
        v.getSettings().setJavaScriptEnabled(true);
        v.getSettings().setDomStorageEnabled(true);
        v.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String target = String.valueOf(req.getUrl());
                return browseAllowed(target) ? null : blockedBrowseResponse(target);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !browseAllowed(String.valueOf(req.getUrl()));
            }
            @Override public void onPageFinished(WebView view, String u) { title.setText(view.getTitle() == null ? u : view.getTitle()); }
        });
        v.setWebChromeClient(new WebChromeClient());
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(v, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        d.setContentView(root);

        close.setOnClickListener(new android.view.View.OnClickListener() { public void onClick(android.view.View b) { d.dismiss(); } });
        add.setOnClickListener(new android.view.View.OnClickListener() { public void onClick(android.view.View b) {
            try {
                JSONObject o = new JSONObject().put("url", String.valueOf(v.getUrl())).put("title", String.valueOf(v.getTitle()));
                host.evaluateJavascript("window.ncStudioAdd&&window.ncStudioAdd(" + o.toString() + ")", null);
                android.widget.Toast.makeText(host.getContext(), "Added to research", android.widget.Toast.LENGTH_SHORT).show();
            } catch (Throwable ignored) { }
        }});
        d.setOnKeyListener(new android.content.DialogInterface.OnKeyListener() {
            public boolean onKey(android.content.DialogInterface di, int key, android.view.KeyEvent e) {
                if (key == android.view.KeyEvent.KEYCODE_BACK && e.getAction() == android.view.KeyEvent.ACTION_UP) {
                    if (v.canGoBack()) v.goBack(); else d.dismiss();
                    return true;
                }
                return false;
            }
        });
        d.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() {
            public void onDismiss(android.content.DialogInterface di) { try { v.destroy(); } catch (Throwable ignored) { } }
        });
        pane = d;
        d.show();
        v.loadUrl(url);
    }

    /* ---------------------------------------------------------------- answers to the page */

    private void call(final String fn, final String id, final String json) {
        final WebView w = web.get();
        if (w == null) return;
        ui.post(new Runnable() { public void run() {
            try { w.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(id) + "," + json + ")", null); } catch (Throwable t) { }
        }});
    }

}
