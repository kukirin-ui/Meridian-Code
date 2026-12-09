package com.meridian.nullcloud;

import android.app.Dialog;
import android.content.Context;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Reader;
import java.io.Writer;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.Charset;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 3.0.00: window.MeridianStudio, NullCloud's Studio (Write, Learn, Scrape). Attached after Port.attach in MainActivity.
 *
 *   get(id, url, headersJson)  GET a public http(s) page with optional headers (a search provider's key). The body is decoded
 *                              as it streams and written to this app's cache in parts of PART characters, so a page of any
 *                              size passes: no byte cap. The only stop is real capacity: free storage below RESERVE (the
 *                              same floor Core's Survival Mode uses). Answer: window.ncStudioGot(id, {status, url, type,
 *                              parts, chars, ms, error?}).
 *   part(id, k)                part k of a fetched body ("" past the end).
 *   cancel(id)                 stop a fetch in flight: its connection is closed, so the request ends on the wire too.
 *   drop(id)                   delete one fetched body.
 *   cache()                    {files, bytes, free} for the Storage & Cache Manager.
 *   clear()                    delete every fetched body.
 *   browse(url)                the web, unchanged, in a pane over the app (Google's results page as Google shows it). Its
 *                              bar has "Add to research": window.ncStudioAdd({url, title}) for the page on screen.
 *
 * Only public addresses: this phone, the local network and link-local addresses are refused, on every redirect too.
 */
public final class NcStudio {
    static final int PART = 262144;                     /* characters per part: one JS string per bridge call, well under Binder */
    static final long RESERVE = 512L * 1024 * 1024;     /* free storage kept for Android and the suite (Survival Mode floor) */
    static final String UA = "Mozilla/5.0 (Linux; Android 16; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36";
    static final Pattern NAME = Pattern.compile("[A-Za-z0-9-]{1,64}");
    static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final WeakReference<WebView> web;
    private final File dir;
    private final android.content.Context app;
    private final ExecutorService pool = Executors.newFixedThreadPool(Math.max(2, Runtime.getRuntime().availableProcessors() / 2));
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Dialog pane;
    private final java.util.concurrent.ConcurrentHashMap<String, HttpURLConnection> live = new java.util.concurrent.ConcurrentHashMap<String, HttpURLConnection>();
    private final java.util.Set<String> cancelled = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<String, Boolean>());

    private NcStudio(WebView w) {
        web = new WeakReference<WebView>(w);
        dir = new File(w.getContext().getCacheDir(), "studio");
        app = w.getContext().getApplicationContext();
        dir.mkdirs();
    }

    public static void attach(WebView w) {
        try { w.addJavascriptInterface(new NcStudio(w), "MeridianStudio"); } catch (Throwable t) { }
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
            } });
            return "started";
        }
        if ("state".equals(op)) return NcRadar.list(app, "radar.meta").optString("last", "{}");
        return "";
    }

    /* ---------------------------------------------------------------- fetch */

    @JavascriptInterface
    public void get(final String id, final String url, final String headers) {
        if (id == null || !ID.matcher(id).matches()) return;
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

    private void fetch(String id, String start, String headers, JSONObject o) throws Exception {
        drop(id);
        String u = start == null ? "" : start.trim();
        JSONObject h = headers == null || headers.isEmpty() ? new JSONObject() : new JSONObject(headers);
        for (int hop = 0; hop < 10; hop++) {
            if (!(u.startsWith("https://") || u.startsWith("http://"))) throw new Exception("Only http and https links.");
            URL url = new URL(u);
            if (!NcNet.publicHost(url.getHost())) throw new Exception("That address is not on the public web.");
            com.meridian.port.Net.check(app, u);   /* 3.0.00: NullCloud's internet switch and the family's master switch */
            if (cancelled.remove(id)) throw new Exception("Stopped.");
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            live.put(id, c);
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
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in == null) { c.disconnect(); o.put("parts", 0).put("chars", 0); return; }
            Reader r = new InputStreamReader(in, charset(type));
            char[] buf = new char[PART];
            int parts = 0;
            long chars = 0;
            try {
                while (true) {
                    int got = 0, n;
                    while (got < PART && (n = r.read(buf, got, PART - got)) > 0) got += n;
                    if (got == 0) break;
                    if (cancelled.remove(id)) { o.put("error", "Stopped."); break; }
                    if (dir.getUsableSpace() < RESERVE) { o.put("error", "Storage is nearly full: the page was stopped at " + chars + " characters."); break; }
                    Writer wr = new OutputStreamWriter(new FileOutputStream(new File(dir, id + "." + parts)), "UTF-8");
                    try { wr.write(buf, 0, got); } finally { wr.close(); }
                    parts++;
                    chars += got;
                    if (got < PART) break;
                }
            } finally {
                try { r.close(); } catch (Throwable ignored) { }
                c.disconnect();
                live.remove(id);
            }
            o.put("parts", parts).put("chars", chars);
            return;
        }
        throw new Exception("Too many redirects.");
    }

    static Charset charset(String type) {
        Matcher m = Pattern.compile("charset=([\\w.:-]+)").matcher(type);
        try { if (m.find()) return Charset.forName(m.group(1)); } catch (Throwable ignored) { }
        return Charset.forName("UTF-8");
    }

    @JavascriptInterface
    public String part(String id, int k) {
        if (id == null || !ID.matcher(id).matches() || k < 0) return "";
        File f = new File(dir, id + "." + k);
        if (!f.isFile()) return "";
        try {
            Reader r = new InputStreamReader(new FileInputStream(f), "UTF-8");
            StringBuilder s = new StringBuilder((int) Math.min(f.length(), PART * 2L));
            char[] b = new char[16384];
            int n;
            try { while ((n = r.read(b)) > 0) s.append(b, 0, n); } finally { r.close(); }
            return s.toString();
        } catch (Throwable t) {
            return "";
        }
    }

    @JavascriptInterface
    public void cancel(String id) {
        if (id == null || !ID.matcher(id).matches()) return;
        cancelled.add(id);
        final HttpURLConnection c = live.remove(id);
        if (c != null) pool.execute(new Runnable() { public void run() { try { c.disconnect(); } catch (Throwable ignored) { } } });
    }

    @JavascriptInterface
    public void drop(String id) {
        if (id == null || !ID.matcher(id).matches()) return;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) if (f.getName().startsWith(id + ".")) f.delete();
    }

    @JavascriptInterface
    public String cache() {
        long bytes = 0;
        int files = 0;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) { bytes += f.length(); files++; }
        try { return new JSONObject().put("files", files).put("bytes", bytes).put("free", dir.getUsableSpace()).put("reserve", RESERVE).toString(); }
        catch (Throwable t) { return "{}"; }
    }

    @JavascriptInterface
    public String clear() {
        long bytes = 0;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) { bytes += f.length(); f.delete(); }
        return String.valueOf(bytes);
    }

    /* ---------------------------------------------------------------- the web, unchanged, in a pane */

    @JavascriptInterface
    public void browse(final String url) {
        final WebView host = web.get();
        if (host == null || url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
        ui.post(new Runnable() { public void run() {
            try { open(host, url); } catch (Throwable t) { }
        }});
    }

    private void open(final WebView host, String url) {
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
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String s = String.valueOf(req.getUrl());
                return !(s.startsWith("https://") || s.startsWith("http://"));   /* other schemes (intent:, market:) stay out */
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
