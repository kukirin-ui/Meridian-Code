package com.meridian.glegoo;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import meridian.kernel.json.Json;

/** GleGoo's one screen: its own page from the APK, a bridge with one method, and no network for the page itself. */
public final class GleGooActivity extends Activity {
    private static final String PAGE = "file:///android_asset/www/index.html";
    private static final int PICK = 7, FILE = 8;
    private static ExecutorService work;   // one for the process: a job at Google goes on when Android makes the screen anew
    private static Desk desk;
    private static volatile GleGooActivity shown;
    private WebView web; private volatile String picking;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); shown = this; Fault.start(getApplicationContext());
        synchronized (GleGooActivity.class) {
            if (work == null) work = Executors.newCachedThreadPool();
            if (desk == null) { desk = new Desk(getApplicationContext(), GleGooActivity::browse);   // its own talk and files; Counter has one without a screen
                desk.live = t -> { GleGooActivity a = shown; if (a != null) a.js("window.GleGooLive&&GleGooLive(" + Json.json(t) + ")"); }; }
        }
        web = new WebView(this); web.setBackgroundColor(0xFF0B0F16);
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setBlockNetworkLoads(true); s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {   // the page never goes anywhere: a link is opened by name, through the bridge; only Google's own search words, tapped by the owner, go to his browser
                if (r.hasGesture() && r.getUrl().toString().matches("https://(www\\.google\\.com/search|vertexaisearch\\.cloud\\.google\\.com/grounding-api-redirect/).*")) browse(r.getUrl().toString());
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.addJavascriptInterface(new Bridge(), "GleGooHost");
        getWindow().setStatusBarColor(0xFF0B0F16); getWindow().setNavigationBarColor(0xFF0B0F16);
        android.widget.FrameLayout room = new android.widget.FrameLayout(this); room.setBackgroundColor(0xFF0B0F16); room.addView(web);   // a WebView ignores its own padding
        room.setOnApplyWindowInsetsListener((v, i) -> { android.graphics.Insets x = i.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime()); v.setPadding(x.left, x.top, x.right, x.bottom); return android.view.WindowInsets.CONSUMED; });
        setContentView(room); web.loadUrl(PAGE); if (b == null) shared(getIntent());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); shared(i); }
    /** something shared into GleGoo from another app: it is laid beside the question, and nothing goes out before the owner sends it */
    private void shared(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return;
        final Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); final String t = i.getStringExtra(Intent.EXTRA_TEXT);
        work.execute(() -> {
            Map<String, Object> m = new LinkedHashMap<>(); if (u != null && "content".equals(u.getScheme())) m.putAll(desk.files.take(u));
            if (t != null) m.put("text", t.length() > 50_000 ? t.substring(0, 50_000) : t);
            waiting = m; js("window.GleGooShared&&GleGooShared()");
        });
    }
    private static volatile Map<String, Object> waiting;
    @Override protected void onResume() {
        super.onResume(); js("window.GleGooShown&&GleGooShown()");
        work.execute(() -> { String t = new Door(getApplicationContext()).handed(); if (t.isEmpty()) return; Map<String, Object> m = new LinkedHashMap<>(); m.put("text", t); m.put("mine", true); waiting = m; js("window.GleGooShared&&GleGooShared()"); });
    }
    @Override protected void onDestroy() { if (shown == this) shown = null; if (web != null) { web.removeJavascriptInterface("GleGooHost"); web.destroy(); web = null; } super.onDestroy(); }
    @Override public void onBackPressed() { if (web == null) { super.onBackPressed(); return; } web.evaluateJavascript("window.GleGooBackKey?GleGooBackKey():false", r -> { if (!"true".equals(r)) finish(); }); }

    private void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }
    private static void answer(String id, Map<String, Object> m) { GleGooActivity a = shown; if (a != null) a.js("GleGooBack(" + Json.json(id) + "," + Json.json(Json.json(m)) + ")"); }
    private static boolean browse(String url) {
        GleGooActivity a = shown; if (a == null) return false;
        try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)); return true; } catch (ActivityNotFoundException e) { android.util.Log.w("glegoo", "no browser", e); return false; }
    }

    private static final String LIBRARY = "https://console.cloud.google.com/apis/library/";
    /** the page at Google where the owner switches a service on for his project; null for a service Core does not know */
    private static String library(String service) { String h = desk.host(service); return h == null ? null : LIBRARY + h; }

    private final class Bridge {
        /** starts one piece of work; its answer comes back through GleGooBack(id, json) */
        @SuppressWarnings("unchecked")
        @JavascriptInterface public void start(String id, String method, String args) {
            if (id == null || !id.matches("[a-z0-9]{1,20}") || method == null || args == null || args.length() > 400_000) return;
            if ("client.pick".equals(method) || "file.pick".equals(method)) { picking = id; final int what = "file.pick".equals(method) ? FILE : PICK; runOnUiThread(() -> pick(what)); return; }
            if ("key.add".equals(method)) { runOnUiThread(() -> askKey(id)); return; }
            if ("shared".equals(method)) { Map<String, Object> m = waiting; waiting = null; answer(id, m == null ? new LinkedHashMap<>() : m); return; }
            work.execute(() -> {
                Map<String, Object> out = new LinkedHashMap<>();
                try { Object o = Json.parse(args); out = desk.run(method, o instanceof Map ? (Map<String, Object>) o : out); }
                catch (RuntimeException e) { android.util.Log.w("glegoo", method + " failed", e); out = new LinkedHashMap<>(); out.put("why", "GleGoo made a mistake here. Nothing more was sent."); }
                answer(id, out);
            });
        }
        /** the owner stops the answer that is being written */
        @JavascriptInterface public void hush() { Http.hush(); }
        /** the few pages of Google this page may open in the browser, by name */
        @JavascriptInterface public boolean open(String name) {
            String u = "project".equals(name) ? "https://console.cloud.google.com/projectcreate" : "consent".equals(name) ? "https://console.cloud.google.com/auth/overview" : "client".equals(name) ? "https://console.cloud.google.com/auth/clients"
                : "colabapi".equals(name) ? LIBRARY + "colaboratory.googleapis.com" : name != null && name.startsWith("go-") ? meridian.glegoo.Places.url(name.substring(3)) : name != null && name.matches("api-[a-z]{3,30}") ? library(name.substring(4)) : "account".equals(name) ? "https://myaccount.google.com/connections" : "key".equals(name) ? "https://aistudio.google.com/api-keys" : "pay".equals(name) ? "https://aistudio.google.com/usage" : null;
            return u != null && browse(u);
        }
        /** the page fell over: kept as a file in Download, like a fall of the app itself */
        @JavascriptInterface public void fault(String what) { Fault.page(getApplicationContext(), what); }
        /** a source of an answer, after the owner's tap on it */
        @JavascriptInterface public boolean source(String url) { return url != null && url.length() < 4000 && url.matches("https://[^\\s\"<>]+") && browse(url); }
        /** something made and saved, in the phone's own viewer */
        @JavascriptInterface public boolean show(String id) {
            String[] s = desk.files.saved(id); if (s == null) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(s[0]), s[1]).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); return true; } catch (ActivityNotFoundException e) { android.util.Log.w("glegoo", "nothing opens this", e); return false; }
        }
        @JavascriptInterface public void copy(String text) { ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("GleGoo", text)); }
        @JavascriptInterface public boolean core() {
            Intent i = getPackageManager().getLaunchIntentForPackage("com.meridian.core"); if (i == null) return false;
            runOnUiThread(() -> { try { startActivity(i); } catch (ActivityNotFoundException e) { android.util.Log.w("glegoo", "Core did not open", e); } }); return true;
        }
    }

    /** Android's own window for the key: it never passes through the page */
    private void askKey(String id) {
        final android.widget.EditText e = new android.widget.EditText(this); e.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD); e.setHint("Key from Google AI Studio"); e.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        android.widget.FrameLayout f = new android.widget.FrameLayout(this); int p = Math.round(22 * getResources().getDisplayMetrics().density); f.setPadding(p, p / 2, p, 0); f.addView(e);
        final boolean[] done = { false };
        android.app.AlertDialog d = new android.app.AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle("Your key for Gemini").setMessage("It is kept encrypted on this phone and goes only to Google.").setView(f)
            .setPositiveButton("Keep it", (x, w) -> { done[0] = true; final String k = e.getText().toString(); e.setText(""); work.execute(() -> answer(id, desk.keepKey(k))); })
            .setNegativeButton("Cancel", null).setOnDismissListener(x -> { if (!done[0]) work.execute(() -> answer(id, desk.state())); }).create();
        d.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE); d.show();
    }

    private void pick(int what) {
        try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), what); }
        catch (ActivityNotFoundException e) { String id = picking; picking = null; Map<String, Object> m = new LinkedHashMap<>(); m.put("why", "This phone has no file picker."); answer(id, m); }
    }
    @Override protected void onActivityResult(int q, int r, Intent d) {
        super.onActivityResult(q, r, d);
        if (q != PICK && q != FILE) return;
        final String id = picking == null ? "pick" : picking; picking = null; final Uri u = r == RESULT_OK && d != null ? d.getData() : null;
        work.execute(() -> answer(id, q == FILE ? u == null ? new LinkedHashMap<>() : desk.files.take(u) : u == null ? desk.state() : desk.keep(text(u))));
    }
    private String text(Uri u) {
        try (InputStream in = getContentResolver().openInputStream(u)) {
            if (in == null) return null;
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n; while ((n = in.read(b)) > 0 && o.size() <= 20000) o.write(b, 0, n);
            return new String(o.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException | SecurityException e) { android.util.Log.w("glegoo", "the file was not read", e); return null; }
    }
}
