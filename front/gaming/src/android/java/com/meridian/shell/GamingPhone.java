package com.meridian.shell;

import meridian.hardware.system.PhoneRead;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import io.nayuki.qrcodegen.QrCode;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicBoolean;
import meridian.front.shell.Links;
import meridian.hardware.killer.KillerAndroid;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * window.MeridianPhone for Gaming. Methods whose job already lives in a station call that station.
 * The rest is the old Deck, translated. The bench engine is GamingBench; the key is BenchKey.
 */
public final class GamingPhone {
    static final String PREFS = "game_profiles";
    static final String[] SITES = {
        "pcgamingwiki.com", "protondb.com", "github.com", "wikipedia.org", "f-droid.org", "termux.dev", "rikka.app",
        "android.com", "arm.com", "khronos.org", "vulkan.org", "gpuinfo.org", "mesa3d.org", "geekbench.com",
        "chipsandcheese.com", "gsmarena.com", "hwbot.org", "notebookcheck.net", "overclock.net", "techpowerup.com",
        "tomshardware.com", "xda-developers.com", "grapheneos.org", "lineageos.org", "gog.com", "itch.io",
        "steampowered.com", "epicgames.com"
    };

    final Activity act;
    final WebView web;
    final DeviceBridge device;
    final AppsBridge apps;
    final KillerAndroid killer;
    final PhoneRead read;
    final AtomicReference<String> speed = new AtomicReference<String>(null);
    final SpeedRunGate speedRuns = new SpeedRunGate();
    final AtomicReference<SpeedTestCancellation> speedCancellation = new AtomicReference<SpeedTestCancellation>();
    volatile Thread speedWorker;
    final GamingBench bench = new GamingBench();
    final AtomicBoolean benchBusy = new AtomicBoolean(false);
    final AtomicBoolean benchCancelRequested = new AtomicBoolean(false);
    volatile Thread benchWorker;
    volatile Thread saveWorker;
    volatile Thread downloadsWorker;
    final AtomicReference<OutputStream> saveOutput = new AtomicReference<OutputStream>();
    final AtomicReference<HttpURLConnection> downloadsConnection = new AtomicReference<HttpURLConnection>();
    final AtomicBoolean downloadsBusy = new AtomicBoolean(false);
    final AtomicBoolean savePending = new AtomicBoolean(false);
    final AtomicBoolean stopped = new AtomicBoolean(false);
    JSONObject benchCard;
    static final int SAVE_BENCH = 0x1c86;

    public GamingPhone(Activity act, WebView web) {
        this.act = act; this.web = web;
        this.device = new DeviceBridge(act, web);
        this.apps = new AppsBridge(act);
        this.killer = new KillerAndroid(act);
        this.read = new PhoneRead(act);
    }

    /** Pause cancels active device work but keeps the bridge reusable when the Activity resumes. */
    public void pause() {
        stopSpeed();
        stopBench();
        try { if (web != null) web.evaluateJavascript("window.__gamingPause&&window.__gamingPause()", null); }
        catch (RuntimeException e) { android.util.Log.w("front.gaming", "the WebView pause signal was unavailable", e); }
    }

    private void stopBench() {
        benchCancelRequested.set(true);
        bench.abort.set(true);
        bench.result = null;
        bench.status = "aborted";
        Thread worker = benchWorker;
        if (worker != null) worker.interrupt();
    }

    /** Stop every worker owned by this bridge before its Activity/WebView is released. */
    public void stop() {
        if (!stopped.compareAndSet(false, true)) return;
        pause();
        Thread sw = saveWorker;
        if (sw != null) sw.interrupt();
        OutputStream out = saveOutput.getAndSet(null);
        if (out != null) try { out.close(); } catch (Exception ignored) { }
        HttpURLConnection connection = downloadsConnection.getAndSet(null);
        if (connection != null) connection.disconnect();
        Thread dw = downloadsWorker;
        if (dw != null) dw.interrupt();
        benchCard = null;
        savePending.set(false);
    }

    public void result(int request, int result, Intent data) {
        if (request != SAVE_BENCH || stopped.get()) return;
        JSONObject card = benchCard;
        benchCard = null;
        if (result == Activity.RESULT_OK && data != null && data.getData() != null && card != null) {
            final android.net.Uri uri = data.getData();
            final JSONObject kept = card;
            Thread worker = new Thread(() -> {
                String state = "fail";
                OutputStream out = null;
                try {
                    if (stopped.get() || Thread.currentThread().isInterrupted()) return;
                    out = act.getContentResolver().openOutputStream(uri);
                    if (out == null) throw new java.io.IOException("The selected document could not be opened.");
                    saveOutput.set(out);
                    if (stopped.get() || Thread.currentThread().isInterrupted()) return;
                    out.write(Base64.decode(kept.optString("b64"), 0));
                    if (stopped.get() || Thread.currentThread().isInterrupted()) return;
                    state = "saved";
                } catch (Exception e) { state = "fail"; }
                finally {
                    if (out != null) {
                        saveOutput.compareAndSet(out, null);
                        try { out.close(); } catch (Exception ignored) { }
                    }
                    if (saveWorker == Thread.currentThread()) saveWorker = null;
                    savePending.set(false);
                }
                final String s = state;
                if (!stopped.get()) act.runOnUiThread(() -> {
                    if (!stopped.get() && web != null) web.evaluateJavascript("window.onBenchSaved&&window.onBenchSaved(" + JSONObject.quote(s) + ")", null);
                });
            }, "bench-card-save");
            saveWorker = worker;
            try { worker.start(); }
            catch (RuntimeException e) {
                saveWorker = null;
                savePending.set(false);
                if (!stopped.get() && web != null) web.evaluateJavascript("window.onBenchSaved&&window.onBenchSaved(" + JSONObject.quote("fail") + ")", null);
            }
            return;
        }
        savePending.set(false);
        if (!stopped.get() && web != null) web.evaluateJavascript("window.onBenchSaved&&window.onBenchSaved(\"cancel\")", null);
    }

    @JavascriptInterface public boolean appInstalled(String pkg) { return apps.appInstalled(pkg); }
    @JavascriptInterface public boolean openApp(String pkg) {
        if (!apps.appInstalled(pkg)) return false;
        apps.openApp(pkg, (launched, reason) -> {
            try {
                if (web != null) web.evaluateJavascript("window.__gamingAppLaunchResult&&window.__gamingAppLaunchResult("
                    + launched + "," + JSONObject.quote(reason == null ? "" : reason) + ")", null);
            } catch (RuntimeException e) { android.util.Log.w("front.gaming", "the game launch result could not reach the page", e); }
        });
        return true;   // request accepted; the callback reports the actual startActivity result
    }
    @JavascriptInterface public void openDeviceSettings(String which) { apps.openDeviceSettings(which); }
    @JavascriptInterface public void clip(String text) { device.clip(text); }
    @JavascriptInterface public void haptic() { device.haptic(); }
    @JavascriptInterface public void hapticKind(String kind) { device.haptic(kind); }
    @JavascriptInterface public void hideKeyboard() { device.hideKeyboard(); }
    @JavascriptInterface public void showKeyboard() { device.showKeyboard(); }
    @JavascriptInterface public String killerList() { return killer.killerList(); }

    /** Gaming's own site list. The check is Links.hostListed, the same one Chat uses. */
    @JavascriptInterface public void open(String url) {
        if (!Links.hostListed(url, SITES)) return;
        final String u = url.trim();
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { }
        });
    }

    @JavascriptInterface public void share(String title, String text) {
        if (title == null || text == null) return;
        title = title.trim();
        if (title.length() == 0 || text.length() == 0) return;
        if (title.length() > 200 || text.length() > 0x186a0) return;
        final String t = title, b = text;
        act.runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, t).putExtra(Intent.EXTRA_TEXT, b);
                act.startActivity(Intent.createChooser(i, t));
            } catch (Exception e) { }
        });
    }

    @JavascriptInterface public String version() {
        try {
            String n = act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName;
            return n == null ? "" : n;
        } catch (Exception e) { return ""; }
    }

    @JavascriptInterface public String profilesLoad() {
        String j = act.getSharedPreferences(PREFS, 0).getString("profiles_json", "[]");
        return j == null || j.length() == 0 ? "[]" : j;
    }

    @JavascriptInterface public String profilesSave(String json) {
        try {
            JSONArray a = new JSONArray(json == null ? "[]" : json);
            act.getSharedPreferences(PREFS, 0).edit().putString("profiles_json", a.toString()).apply();
            return "ok";
        } catch (Exception e) { return "fail"; }
    }

    private boolean hasUsageAccess(String packageName) {
        try {
            android.app.AppOpsManager appOps = (android.app.AppOpsManager) act.getSystemService("appops");
            if (appOps == null) return false;
            int uid = act.getPackageManager().getApplicationInfo(packageName, 0).uid;
            int mode = Build.VERSION.SDK_INT >= 29
                ? appOps.unsafeCheckOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS, uid, packageName)
                : appOps.checkOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS, uid, packageName);
            return mode == android.app.AppOpsManager.MODE_ALLOWED;
        } catch (Throwable t) { return false; }
    }

    @JavascriptInterface public String profilesStatus() {
        try {
            android.content.SharedPreferences sp = act.getSharedPreferences(PREFS, 0);
            JSONObject o = new JSONObject();
            o.put("watch", sp.getBoolean("watch_on", false));
            o.put("active", sp.getString("active_pkg", ""));
            o.put("pendingRestore", ProfileWatchService.pendingRestore(act));
            o.put("usageAccess", hasUsageAccess(act.getPackageName()));
            o.put("coreUsageAccess", hasUsageAccess("com.meridian.core"));
            boolean write = true;
            if (Build.VERSION.SDK_INT >= 23) write = Settings.System.canWrite(act);
            o.put("writeSettings", write);
            boolean dnd = false;
            try {
                android.app.NotificationManager nm = (android.app.NotificationManager) act.getSystemService("notification");
                dnd = nm != null && nm.isNotificationPolicyAccessGranted();
            } catch (Throwable t) { }
            o.put("dnd", dnd);
            o.put("overlay", Settings.canDrawOverlays(act));
            return o.toString();
        } catch (Throwable t) { return "{}"; }
    }

    @JavascriptInterface public String profilesWatch(String on) {
        boolean start = "1".equals(on) || "true".equalsIgnoreCase(on);
        android.content.SharedPreferences sp = act.getSharedPreferences(PREFS, 0);
        boolean was = sp.getBoolean("watch_on", false);
        sp.edit().putBoolean("watch_on", start).apply();
        Intent i = new Intent(act, ProfileWatchService.class).setAction(start ? "com.meridian.shell.gaming.WATCH_START" : "com.meridian.shell.gaming.WATCH_STOP");
        try {
            if (start) act.startForegroundService(i); else act.startService(i);
        } catch (RuntimeException t) {
            sp.edit().putBoolean("watch_on", was).apply();
            return "fail";
        }
        return start ? "on" : "off";
    }

    /** write, dnd, overlay or usage: the settings screen the old runnable W opened */
    @JavascriptInterface public void profilesOpenPerm(String which) {
        final String w = which == null ? "" : which;
        act.runOnUiThread(() -> {
            String action = "android.settings.SETTINGS";
            if ("write".equals(w)) action = "android.settings.action.MANAGE_WRITE_SETTINGS";
            else if ("dnd".equals(w) || "notification".equals(w)) action = "android.settings.NOTIFICATION_POLICY_ACCESS_SETTINGS";
            else if ("overlay".equals(w)) action = "android.settings.action.MANAGE_OVERLAY_PERMISSION";
            else if ("usage".equals(w)) action = Settings.ACTION_USAGE_ACCESS_SETTINGS;
            try {
                Intent i = new Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if ("write".equals(w) || "overlay".equals(w)) i.setData(Uri.parse("package:" + act.getPackageName()));
                act.startActivity(i);
            } catch (Throwable t) { }
        });
    }

    @JavascriptInterface public String qrMatrix(String text) {
        try {
            if (text == null) text = "";
            if (text.length() > 800) text = text.substring(0, 800);
            QrCode q = QrCode.encodeText(text, QrCode.Ecc.MEDIUM);
            JSONArray rows = new JSONArray();
            for (int y = 0; y < q.size; y++) {
                StringBuilder line = new StringBuilder(q.size);
                for (int x = 0; x < q.size; x++) line.append(q.getModule(x, y) ? '1' : '0');
                rows.put(line.toString());
            }
            return new JSONObject().put("size", q.size).put("rows", rows).toString();
        } catch (Throwable t) { return "{\"size\":0,\"rows\":[]}"; }
    }

    @JavascriptInterface public String startSpeed() {
        final long run;
        final SpeedTestCancellation cancellation = new SpeedTestCancellation();
        synchronized (speed) {
            run = speedRuns.begin();
            if (run < 0) return "run".equals(speed.get()) ? "run" : "busy";
            speedCancellation.set(cancellation);
            speed.set("run");
        }
        Thread t = new Thread(() -> {
            String measured = null;
            try {
                if (speedRuns.isCurrent(run)) measured = GamingSpeed.measure(cancellation);
            } finally {
                synchronized (speed) {
                    boolean publish = speedRuns.finish(run);
                    if (publish && measured != null) speed.set(measured);
                    speedCancellation.compareAndSet(cancellation, null);
                }
                if (speedWorker == Thread.currentThread()) speedWorker = null;
            }
        }, "meridian-speed");
        speedWorker = t;
        try {
            t.start();
            return "run";
        } catch (RuntimeException failure) {
            cancellation.cancel();
            synchronized (speed) {
                speedRuns.finish(run);
                speedCancellation.compareAndSet(cancellation, null);
                speed.set("{\"ok\":false,\"error\":\"Unable to start speed test.\"}");
            }
            speedWorker = null;
            return "fail";
        }
    }

    @JavascriptInterface public String speedStatus() {
        String s = speed.get();
        return s == null || s.length() == 0 ? "run" : s;
    }

    @JavascriptInterface public void stopSpeed() {
        synchronized (speed) {
            if (speedRuns.cancel()) {
                SpeedTestCancellation cancellation = speedCancellation.getAndSet(null);
                if (cancellation != null) cancellation.cancel();
                Thread worker = speedWorker;
                if (worker != null) worker.interrupt();
                speed.set("{\"ok\":false,\"error\":\"The test was cancelled.\"}");
            }
        }
    }

    @JavascriptInterface public String probe() { return read.probe(); }
    @JavascriptInterface public String status() { return read.status(); }
    @JavascriptInterface public String signalBars() { return read.signalBars(); }
    @JavascriptInterface public String networkName() { return read.networkName(); }
    @JavascriptInterface public String networkPosture() { return read.networkPosture(); }
    @JavascriptInterface public String sysRead(String name) { return meridian.hardware.system.SysFiles.read(name); }
    @JavascriptInterface public String deviceFacts() { return read.deviceFacts(); }
    @JavascriptInterface public String installedApps() { return read.installedApps(); }
    @JavascriptInterface public int batteryTemp() { return meridian.hardware.battery.BatteryTemp.read(act); }

    /** d + E. Duration is clamped to 1s..60s. Heat at or under 0 becomes 45 °C, which is what the old method did. */
    @JavascriptInterface public String benchNativeStart(String kind, int n, float heat) {
        if (stopped.get()) return "stopped";
        if (kind == null) kind = "";
        if (!"cpu1".equals(kind) && !"cpuN".equals(kind) && !"ram".equals(kind)) return "bad";
        if (!benchBusy.compareAndSet(false, true)) return "busy";
        final String k = kind;
        final long ms = Math.max(1000, Math.min(60000, n));
        final float limit = heat > 0 ? heat : 45f;
        benchCancelRequested.set(false);
        bench.abort.set(false);
        bench.result = null;
        bench.status = "starting:" + k;
        Thread worker = new Thread(() -> {
            final AtomicBoolean finished = new AtomicBoolean(false);
            Thread cancelWatch = new Thread(() -> {
                while (!finished.get()) {
                    if (benchCancelRequested.get()) bench.abort.set(true);
                    try { Thread.sleep(25L); }
                    catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
                }
            }, "bench-cancel-watch");
            cancelWatch.setDaemon(true);
            try {
                cancelWatch.start();
                if (!stopped.get() && !Thread.currentThread().isInterrupted()) bench.run(k, ms, limit);
            } catch (Exception e) {
                bench.abort.set(true);
                bench.result = null;
                bench.status = "error";
                android.util.Log.w("front.gaming", "the native benchmark worker did not finish normally", e);
            } finally {
                finished.set(true);
                cancelWatch.interrupt();
                benchBusy.set(false);
                if (benchWorker == Thread.currentThread()) benchWorker = null;
            }
        }, "bench-native");
        benchWorker = worker;
        try {
            worker.start();
            return "started";
        } catch (RuntimeException e) {
            benchWorker = null;
            benchBusy.set(false);
            return "fail";
        }
    }

    @JavascriptInterface public void benchNativeAbort() {
        benchCancelRequested.set(true);
        bench.abort.set(true);
        bench.result = null;
        bench.status = "aborted";
        Thread worker = benchWorker;
        if (worker != null) worker.interrupt();
    }

    @JavascriptInterface public String benchNativeStatus() {
        try {
            JSONObject o = new JSONObject();
            o.put("status", bench.status);
            if (bench.result != null) o.put("result", bench.result);
            return o.toString();
        } catch (Exception e) { return "{\"status\":\"error\"}"; }
    }

    @JavascriptInterface public String benchSign(String text) {
        try { return BenchKey.sign(text); }
        catch (Exception e) { return ""; }
    }

    @JavascriptInterface public boolean benchVerify(String text, String sig) {
        try { return BenchKey.verify(text, sig); }
        catch (Exception e) { return false; }
    }

    /** F: the system file picker. "asked" means the picker was posted to the UI thread, not that the user chose a file. */
    @JavascriptInterface public String saveBenchCard(String json) {
        if (stopped.get() || !savePending.compareAndSet(false, true)) return "busy";
        try {
            JSONObject o = new JSONObject(json);
            String file = o.optString("file", "bench.png").replaceAll("[^A-Za-z0-9._-]", "_");
            String mime = o.optString("mime", "image/png");
            if (o.optString("b64", "").length() == 0) { savePending.set(false); return "fail"; }
            benchCard = o;
            final String name = file, type = mime;
            act.runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type);
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    if (stopped.get()) { benchCard = null; savePending.set(false); return; }
                    act.startActivityForResult(i, SAVE_BENCH);
                } catch (Exception e) { benchCard = null; savePending.set(false); }
            });
            return "asked";
        } catch (Exception e) { savePending.set(false); return "fail"; }
    }

    /** L: GitHub release assets whose name ends in .apk, summed, at most five pages. The page hears window.onDownloads. */
    @JavascriptInterface public void loadDownloads() {
        if (stopped.get() || !downloadsBusy.compareAndSet(false, true)) return;
        Thread worker = new Thread(() -> {
            String shown = null;
            String url = "https://api.github.com/repos/kukirin-ui/Meridian/releases?per_page=100";
            long total = 0;
            try {
                for (int page = 0; page < 5 && url != null; page++) {
                    if (stopped.get() || Thread.currentThread().isInterrupted()) { shown = null; break; }
                    if (!githubReleases(url)) { shown = null; break; }
                    HttpURLConnection c = null;
                    try {
                        c = (HttpURLConnection) new URL(url).openConnection();
                        downloadsConnection.set(c);
                        if (stopped.get() || Thread.currentThread().isInterrupted()) { c.disconnect(); break; }
                        c.setInstanceFollowRedirects(false);
                        c.setConnectTimeout(8000);
                        c.setReadTimeout(8000);
                        c.setRequestMethod("GET");
                        c.setRequestProperty("User-Agent", "Meridian");
                        c.setRequestProperty("Accept", "application/vnd.github+json");
                        if (c.getResponseCode() != 200) { shown = null; break; }
                        JSONArray releases = new JSONArray(readLimited(c.getInputStream()));
                        for (int i = 0; i < releases.length(); i++) {
                            JSONObject rel = releases.optJSONObject(i);
                            if (rel == null) continue;
                            JSONArray assets = rel.optJSONArray("assets");
                            if (assets == null) continue;
                            for (int a = 0; a < assets.length(); a++) {
                                JSONObject asset = assets.optJSONObject(a);
                                if (asset == null) continue;
                                String name = asset.optString("name", "").toLowerCase(Locale.US);
                                if (name.endsWith(".apk")) total += asset.optLong("download_count", 0);
                            }
                        }
                        url = nextLink(c.getHeaderField("Link"));
                        shown = String.valueOf(total);
                    } catch (Exception e) {
                        shown = null;
                        break;
                    } finally {
                        if (c != null) {
                            downloadsConnection.compareAndSet(c, null);
                            c.disconnect();
                        }
                    }
                }
            } catch (Exception e) { shown = null; }
            finally {
                downloadsBusy.set(false);
                if (downloadsWorker == Thread.currentThread()) downloadsWorker = null;
            }
            final String n = shown;
            if (!stopped.get()) act.runOnUiThread(() -> {
                if (stopped.get() || web == null) return;
                String q = n == null ? "\"\"" : JSONObject.quote(n);
                web.evaluateJavascript("window.onDownloads && window.onDownloads(" + q + ")", null);
            });
        }, "gaming-release-downloads");
        downloadsWorker = worker;
        try { worker.start(); }
        catch (RuntimeException e) {
            downloadsWorker = null;
            downloadsBusy.set(false);
        }
    }

    /** MainActivity.L: only this repo's release list, no userinfo, space or backslash. */
    static boolean githubReleases(String url) {
        if (url == null || !url.startsWith("https://api.github.com/")) return false;
        if (url.indexOf('@') >= 0 || url.indexOf(' ') >= 0 || url.indexOf('\\') >= 0) return false;
        if (url.startsWith("https://api.github.com/repos/kukirin-ui/Meridian/releases")) return true;
        return url.startsWith("https://api.github.com/repositories/") && url.indexOf("/releases") >= 0;
    }

    /** MainActivity.w: the rel="next" URL, if it is still a release list. */
    static String nextLink(String header) {
        if (header == null) return null;
        for (String part : header.split(",")) {
            String s = part.trim();
            if (s.indexOf("rel=\"next\"") < 0) continue;
            int a = s.indexOf('<');
            int b = s.indexOf('>');
            if (a < 0 || b <= a) return null;
            String url = s.substring(a + 1, b);
            return githubReleases(url) ? url : null;
        }
        return null;
    }

    /** MainActivity.H: at most 1_000_000 characters. */
    static String readLimited(java.io.InputStream in) throws Exception {
        return Utf8LimitedReader.read(in, 0xf4240);
    }
}
