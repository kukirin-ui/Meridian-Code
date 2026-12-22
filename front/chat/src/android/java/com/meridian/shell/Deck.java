package com.meridian.shell;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.meridian.port.Net;
import meridian.agent.turn.AgentBridge;
import meridian.cloud.platforms.OpenRouterModels;
import meridian.cloud.complete.OnlinePolicy;
import meridian.core.secrets.Secrets;
import meridian.engine.modelstore.HfBridge;
import meridian.fetch.page.PageFetches;
import meridian.fetch.page.WebGet;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import meridian.phone.files.FilesBridge;
import meridian.phone.netswitch.Vpn;
import meridian.phone.termuxjobs.TermuxBridge;
import meridian.voice.ears.Ears;
import org.json.JSONObject;

/**
 * window.MeridianPhone: the old shell's Deck, now only the connections. Every call the pages make is here and goes to
 * the one station that does it; calls no page makes are not carried over.
 */
public final class Deck implements AutoCloseable {
    private final PageFetches fetches;
    final Activity act; final TermuxBridge termux; final FilesBridge files; final AppsBridge apps; final DeviceBridge device;
    final Secrets keys; final HfBridge hf; final Ears ears; final AgentBridge agent;
    private final NativeConfirm confirm;
    /** the app's one native confirm; its shell clears the 10-minute allow when the app goes to the background */
    public NativeConfirm confirm() { return confirm; }

    public Deck(Activity act, WebView web, TermuxBridge termux, FilesBridge files, AppsBridge apps, DeviceBridge device, Secrets keys, HfBridge hf, Ears ears, AgentBridge agent) {
        this.act = act; this.fetches = new PageFetches(act, web); this.termux = termux; this.files = files; this.apps = apps; this.device = device; this.keys = keys; this.hf = hf; this.ears = ears; this.agent = agent;
        this.confirm = ConfirmDialog.on(act);
    }


    /* 10-minute allow for Meridian's own jobs; memory only, cleared when the app backgrounds. */
    /* phone/termux-jobs */
    @JavascriptInterface public String startJob(String cmd) {
        if (!confirm.pass(confirm.job(cmd), "Run in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.startJob(cmd);
    }
    @JavascriptInterface public String jobStatus() { return termux.jobStatus(); }
    @JavascriptInterface public String cancelJob() { return termux.cancelJob(); }
    @JavascriptInterface public String termuxCheck() { return termux.termuxCheck(); }
    @JavascriptInterface public String termuxLinked() { return termux.termuxLinked(); }
    @JavascriptInterface public String askTermuxPermission() { return termux.askTermuxPermission(); }
    @JavascriptInterface public void openTermux() { termux.openTermux(); }
    @JavascriptInterface public String openInTermux(String cmd) {
        if (!confirm.ask("termux.open", "Open in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.openInTermux(cmd);
    }
    @JavascriptInterface public void markLinked() { termux.markLinked(); }
    @JavascriptInterface public String firstConnect(String setup, String note) { return termux.firstConnect(setup, note); }
    @JavascriptInterface public String linkLine() { return termux.linkLine(); }
    @JavascriptInterface public void termuxBattery() { termux.termuxBattery(); }

    /* phone/files */
    @JavascriptInterface public String entries(String p) { return files.entries(p); }
    @JavascriptInterface public String makeDir(String p) {
        if (!NativeConfirm.ownPath(p) && !confirm.ask("file.write", "Create folder?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.makeDir(p);
    }
    @JavascriptInterface public String readFile(String p) { return files.readFile(p); }
    @JavascriptInterface public String writeFile(String p, String text) {
        if (!NativeConfirm.ownPath(p) && !confirm.ask("file.write", "Write file?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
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

    /* fetch/fetch-page (PageFetches): off the page's thread, cancellable from Chat's Stop, closed with the Activity */
    @JavascriptInterface public void webGetAsync(String id, String url, String header, String value, String allowedOrigin) { fetches.get(id, url, header, value, allowedOrigin); }
    @JavascriptInterface public void meshReadPageAsync(String id, String url) { fetches.page(id, url); }
    @JavascriptInterface public void cancelFetch(String id) { fetches.cancel(id); }
    @JavascriptInterface public void cancelFetches() { fetches.cancelAll(); }
    @Override public void close() { fetches.close(); }

    /* fetch/fetch-page */
    @JavascriptInterface public String webGet(String url, String header, String value) {
        try { Net.check(act, url); return WebGet.get(url, header, value); }
        catch (java.io.IOException blocked) { return "ERR " + String.valueOf(blocked.getMessage()); }
    }
    @JavascriptInterface public String meshReadPage(String url) { return PageFetches.now(act, url); }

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
