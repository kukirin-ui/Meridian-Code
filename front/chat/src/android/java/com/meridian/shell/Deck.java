package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.meridian.port.Net;
import meridian.agent.turn.AgentBridge;
import meridian.cloud.platforms.OpenRouterModels;
import meridian.cloud.complete.OnlinePolicy;
import meridian.core.secrets.Secrets;
import meridian.engine.modelstore.HfBridge;
import meridian.fetch.page.PageReader;
import meridian.fetch.page.FetchCancellation;
import meridian.fetch.page.WebGet;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import meridian.phone.files.FilesBridge;
import meridian.phone.netswitch.Vpn;
import meridian.phone.termuxjobs.TermuxBridge;
import meridian.voice.ears.Ears;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * window.MeridianPhone: the old shell's Deck, now only the connections. Every call the pages make is here and goes to
 * the one station that does it; calls no page makes are not carried over.
 */
public final class Deck implements AutoCloseable {
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final ConcurrentHashMap<String, FetchCancellation> fetches = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor fetchExecutor = new ThreadPoolExecutor(2, 3, 30, TimeUnit.SECONDS, new LinkedBlockingQueue<>(16), r -> { Thread t = new Thread(r, "meridian-fetch"); t.setDaemon(true); return t; }, new ThreadPoolExecutor.AbortPolicy());
    private WebView webViewForCallback;
    final Activity act; final TermuxBridge termux; final FilesBridge files; final AppsBridge apps; final DeviceBridge device;
    final Secrets keys; final HfBridge hf; final Ears ears; final AgentBridge agent;

    public Deck(Activity act, WebView web, TermuxBridge termux, FilesBridge files, AppsBridge apps, DeviceBridge device, Secrets keys, HfBridge hf, Ears ears, AgentBridge agent) {
        this.act = act; this.webViewForCallback = web; this.termux = termux; this.files = files; this.apps = apps; this.device = device; this.keys = keys; this.hf = hf; this.ears = ears; this.agent = agent;
    }


    /** Native confirmation that page script cannot auto-accept. Blocks the bridge thread until the owner taps. */
    private boolean confirmNative(String title, String message) {
        final boolean[] ok = { false };
        final CountDownLatch latch = new CountDownLatch(1);
        act.runOnUiThread(() -> {
            new AlertDialog.Builder(act)
                .setTitle(title)
                .setMessage(message)
                .setNegativeButton("Cancel", (d, w) -> { ok[0] = false; latch.countDown(); })
                .setPositiveButton("Allow", (d, w) -> { ok[0] = true; latch.countDown(); })
                .setOnCancelListener(d -> { ok[0] = false; latch.countDown(); })
                .show();
        });
        try { latch.await(30, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        return ok[0];
    }

    /* phone/termux-jobs */
    @JavascriptInterface public String startJob(String cmd) {
        if (!confirmNative("Run in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.startJob(cmd);
    }
    @JavascriptInterface public String jobStatus() { return termux.jobStatus(); }
    @JavascriptInterface public String cancelJob() { return termux.cancelJob(); }
    @JavascriptInterface public String termuxCheck() { return termux.termuxCheck(); }
    @JavascriptInterface public String termuxLinked() { return termux.termuxLinked(); }
    @JavascriptInterface public String askTermuxPermission() { return termux.askTermuxPermission(); }
    @JavascriptInterface public void openTermux() { termux.openTermux(); }
    @JavascriptInterface public String openInTermux(String cmd) {
        if (!confirmNative("Open in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.openInTermux(cmd);
    }
    @JavascriptInterface public void markLinked() { termux.markLinked(); }
    @JavascriptInterface public String firstConnect(String setup, String note) { return termux.firstConnect(setup, note); }
    @JavascriptInterface public void termuxBattery() { termux.termuxBattery(); }

    /* phone/files */
    @JavascriptInterface public String entries(String p) { return files.entries(p); }
    @JavascriptInterface public String makeDir(String p) { return files.makeDir(p); }
    @JavascriptInterface public String readFile(String p) { return files.readFile(p); }
    @JavascriptInterface public String writeFile(String p, String text) {
        if (!confirmNative("Write file?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.writeFile(p, text);
    }
    @JavascriptInterface public void pickAttach(String kind) { files.pickAttach(kind); }

    /* phone/apps */
    @JavascriptInterface public boolean appInstalled(String pkg) { return apps.appInstalled(pkg); }
    @JavascriptInterface public void open(String url) { apps.open(url); }
    @JavascriptInterface public void openApp(String pkg) { apps.openApp(pkg); }
    @JavascriptInterface public void openScreen(String pkg, String what) { apps.openScreen(pkg, what); }
    @JavascriptInterface public void openDeviceSettings(String which) { apps.openDeviceSettings(which); }

    /* phone/device-actions, phone/net-switch, hardware */
    @JavascriptInterface public void clip(String text) { device.clip(text); }
    @JavascriptInterface public void haptic() { device.haptic(); }
    @JavascriptInterface public void hapticKind(String kind) { device.haptic(kind); }
    @JavascriptInterface public void hideKeyboard() { device.hideKeyboard(); }
    @JavascriptInterface public boolean vpnActive() { return Vpn.active(act); }

    /* core/secrets, cloud/platforms */
    @JavascriptInterface public boolean hasApiKey() { return keys != null && keys.hasApiKey(); }
    @JavascriptInterface public boolean hasProviderKey(String p) { return keys != null && keys.hasProviderKeyFor(p); }
    @JavascriptInterface public String saveApiKey(String k) { return keys == null ? "fail" : keys.saveApiKey(k); }
    @JavascriptInterface public String saveProviderKey(String p, String k) { return keys == null ? "fail" : keys.saveProviderKey(p, k); }
    @JavascriptInterface public String openRouterModels() {
        if (keys == null || !keys.hasApiKey()) return "{\"ok\":false,\"error\":\"no-key\"}";
        if (OnlinePolicy.ONLINE_OFF) {
            try { return new JSONObject().put("ok", false).put("error", "online-off").put("message", OnlinePolicy.OFF_WHY).toString(); }
            catch (Exception ignored) { return "{\"ok\":false,\"error\":\"online-off\"}"; }
        }
        try { Net.check(act, "https://openrouter.ai/api/v1/models"); return OpenRouterModels.fetch(keys.apiKey()); }
        catch (Exception blocked) {
            try { return new JSONObject().put("ok", false).put("error", "offline").put("message", String.valueOf(blocked.getMessage())).toString(); }
            catch (Exception ignored) { return "{\"ok\":false,\"error\":\"offline\"}"; }
        }
    }

    /* fetch/fetch-page: asynchronous calls are cancellable from Chat Stop and Activity teardown. */
    private void deliverFetchResult(String id, String payload, FetchCancellation token) {
        if (closed.get() || token.isCancelled()) return;
        try {
            webViewForCallback.post(() -> {
                if (!closed.get() && !token.isCancelled()) webViewForCallback.evaluateJavascript(
                        "window.__meridianFetchResult&&window.__meridianFetchResult(" + JSONObject.quote(id) + "," + JSONObject.quote(payload) + ")", null);
            });
        } catch (RuntimeException ignored) { }
    }

    private void fetchAsync(String id, String kind, String url, String header, String value, String allowedOrigin) {
        if (id == null || id.isEmpty() || id.length() > 100 || closed.get()) return;
        FetchCancellation token = new FetchCancellation();
        if (fetches.putIfAbsent(id, token) != null) return;
        try {
            fetchExecutor.execute(() -> {
                String result;
                try {
                    Net.check(act, url);
                    result = "page".equals(kind) ? PageReader.read(url, token) : WebGet.get(url, header, value, allowedOrigin, token);
                } catch (java.io.IOException blocked) {
                    result = "ERR " + String.valueOf(blocked.getMessage());
                } catch (RuntimeException e) { result = "page".equals(kind) ? PageReader.CANNOT : "ERR fetch failed"; }
                finally { fetches.remove(id, token); }
                deliverFetchResult(id, result, token);
            });
        } catch (RuntimeException e) {
            fetches.remove(id, token);
            deliverFetchResult(id, "ERR fetch queue full", token);
        }
    }
    @JavascriptInterface public void webGetAsync(String id, String url, String header, String value, String allowedOrigin) { fetchAsync(id, "get", url, header, value, allowedOrigin); }
    @JavascriptInterface public void meshReadPageAsync(String id, String url) { fetchAsync(id, "page", url, "", "", ""); }
    @JavascriptInterface public void cancelFetch(String id) { FetchCancellation token = fetches.remove(id); if (token != null) token.cancel(); }
    @JavascriptInterface public void cancelFetches() { for (FetchCancellation token : fetches.values()) token.cancel(); fetches.clear(); }
    @Override public void close() { if (!closed.compareAndSet(false, true)) return; cancelFetches(); fetchExecutor.shutdownNow(); }

    /* fetch/fetch-page */
    @JavascriptInterface public String webGet(String url, String header, String value) {
        try { Net.check(act, url); return WebGet.get(url, header, value); }
        catch (java.io.IOException blocked) { return "ERR " + String.valueOf(blocked.getMessage()); }
    }
    @JavascriptInterface public String meshReadPage(String url) {
        try { Net.check(act, url); return PageReader.read(url); }
        catch (java.io.IOException blocked) { return "ERR " + String.valueOf(blocked.getMessage()); }
    }

    /* engine/model-store */
    @JavascriptInterface public void hfSearch(String q, boolean vpnOnly) { hf.search(q, vpnOnly); }
    @JavascriptInterface public void hfFiles(String repo, boolean vpnOnly) { hf.files(repo, vpnOnly); }

    /* voice/ears */
    @JavascriptInterface public void startMeshListen() { ears.start(); }
    @JavascriptInterface public void stopMeshListen() { ears.stop(); }

    /* agent/turn */
    @JavascriptInterface public String agentStart(String json) { return agent.start(json); }
    @JavascriptInterface public void agentCancel(String id) { agent.cancel(id); }

    /* the app */
    @JavascriptInterface public String version() { try { return act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }
    @JavascriptInterface public String appId() { return act.getPackageName(); }
}
