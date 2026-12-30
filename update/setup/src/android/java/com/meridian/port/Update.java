package com.meridian.port;

import android.app.Activity;
import android.app.Application;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

import meridian.update.release.ConfirmGate;
import meridian.update.release.DownloadGate;
import meridian.update.release.InstallQueue;
import meridian.update.release.InstallSessionWriter;
import meridian.update.release.ReleasePolicy;
import meridian.update.release.ResumableFetch;

/**
 * 3.0.00: window.MeridianUpdate in each family app: the whole family from the public release, without leaving the app.
 *   versions()         JSON now: {self, canInstall, dir, apps: {id: {pkg, installed, version, code}}}
 *   check()            the latest release (GitHub API) and its SHA256SUMS.txt          -> __meridianUpdate("check", json)
 *   download(json)     {apps:[id...]}: each APK into dir, resumed if cut, then checked:  -> "progress" per chunk, "downloaded" at the end
 *                      SHA-256 from SHA256SUMS.txt, the package it says it is, and signed by the same certificate as this app
 *   install(json)      {apps:[id...]}: Android's installer, one app after another; Android asks once per app the first time,
 *                      updates from Android 12 on go through without asking. This app goes last.  -> "installed" per app, "done"
 *   allowInstalls()    opens "Install unknown apps" for this app
 * The silent path (all at once, no questions) is Core's helper running pm install on the same checked files (mshell.js).
 * Nothing installs that is not signed by the family's key: a changed or swapped APK is refused before Android sees it.
 */
public final class Update {
    static final String API = "https://api.github.com/repos/kukirin-ui/Meridian-Code/releases/latest";
    static final String[][] APPS = { { "core", "com.meridian.core" }, { "chat", "com.meridian.chat" }, { "gaming", "com.meridian.shell.gaming" },
        { "parallel", "com.meridian.parallel" }, { "nullcloud", "com.meridian.nullcloud" } };
    static final String ACTION = "com.meridian.port.UPDATE_INSTALLED";
    /** a release's files come from here and from nowhere else, whatever GitHub's answer names */
    static final String FILES = "https://github.com/kukirin-ui/Meridian-Code/releases/download/";
    private final Context ctx;
    private final WeakReference<WebView> web;
    private static volatile JSONObject release;
    private static final InstallQueue QUEUE = new InstallQueue();
    private static final DownloadGate DOWNLOADS = new DownloadGate();
    private static final ConfirmGate<Intent> CONFIRM = new ConfirmGate<Intent>();
    private static BroadcastReceiver receiver;
    private static boolean lifecycleRegistered;

    Update(WebView w) {
        Context wc = w.getContext();
        ctx = wc.getApplicationContext();
        web = new WeakReference<WebView>(w);
        registerLifecycle(ctx);
        if (wc instanceof Activity) { attachSink(); CONFIRM.setFront(true); }   /* the page on the screen, not the hidden one of EngineService */
    }

    private void attachSink() {
        QUEUE.attach(new InstallQueue.Sink() {
            public void emit(String kind, String json) { Update.this.emit(kind, json); }
        });
    }

    /* track foreground state across all family apps so background confirm intents wait for resume */
    private static synchronized void registerLifecycle(Context appCtx) {
        if (lifecycleRegistered || !(appCtx instanceof Application)) return;
        lifecycleRegistered = true;
        ((Application) appCtx).registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
            public void onActivityCreated(Activity a, Bundle b) { }
            public void onActivityStarted(Activity a) { }
            public void onActivityResumed(Activity a) { resumed(a, true); }
            public void onActivityPaused(Activity a) { resumed(a, false); }
            public void onActivityStopped(Activity a) { }
            public void onActivitySaveInstanceState(Activity a, Bundle b) { }
            public void onActivityDestroyed(Activity a) { }
        });
    }

    static boolean allowed(Context c) { return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls(); }

    static ConfirmGate.Launcher<Intent> confirmLauncher(final Context c) {
        return new ConfirmGate.Launcher<Intent>() {
            public boolean launch(Intent i) {
                try {
                    Intent x = new Intent(i);
                    if (!(c instanceof Activity)) x.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    c.startActivity(x);
                    return true;
                } catch (Throwable t) { return false; }
            }
        };
    }

    static boolean showConfirm(Context c, ConfirmGate<Intent> gate) {
        return gate.show(System.currentTimeMillis(), allowed(c), confirmLauncher(c));
    }

    static void resumedConfirm(final Activity a, boolean on, final ConfirmGate<Intent> gate) {
        if (!gate.setFront(on)) return;
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            public void run() {
                if (!a.isFinishing()) gate.onResumeCheck(allowed(a), System.currentTimeMillis(), confirmLauncher(a));
            }
        }, 1200);
    }

    static void resumed(Activity a, boolean on) { resumedConfirm(a, on, CONFIRM); }

    /* ---------------------------------------------------------------- now */
    @JavascriptInterface
    public String versions() {
        try {
            JSONObject o = new JSONObject(), apps = new JSONObject();
            PackageManager pm = ctx.getPackageManager();
            for (String[] a : APPS) {
                JSONObject x = new JSONObject(); x.put("pkg", a[1]);
                try { PackageInfo pi = pm.getPackageInfo(a[1], 0); x.put("installed", true); x.put("version", pi.versionName == null ? "" : pi.versionName); x.put("code", versionCode(pi)); }
                catch (Throwable t) { x.put("installed", false); }
                apps.put(a[0], x);
            }
            o.put("self", ctx.getPackageName()); o.put("apps", apps); o.put("dir", dir(ctx).getAbsolutePath());
            o.put("canInstall", allowed(ctx));
            return o.toString();
        } catch (Throwable t) { return "{}"; }
    }

    @JavascriptInterface
    public void allowInstalls() {
        try { ctx.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable ignored) { }
    }

    /* ---------------------------------------------------------------- the release */
    @JavascriptInterface
    public String check() {
        new Thread(new Runnable() { public void run() {
            JSONObject r = new JSONObject();
            try {
                JSONObject j = new JSONObject(get(API, 1 << 20));
                JSONObject assets = new JSONObject(); String sumsUrl = null;
                JSONArray a = j.getJSONArray("assets");
                for (int i = 0; i < a.length(); i++) {
                    JSONObject x = a.getJSONObject(i); String n = x.optString("name", "");
                    if (!x.optString("browser_download_url", "").startsWith(FILES)) continue;
                    if (n.equals("SHA256SUMS.txt")) sumsUrl = x.optString("browser_download_url", "");
                    else if (n.matches("meridian-[a-z]+\\.apk")) { JSONObject y = new JSONObject(); y.put("url", x.optString("browser_download_url", "")); y.put("size", x.optLong("size", 0)); assets.put(n, y); }
                }
                JSONObject sums = new JSONObject();
                if (sumsUrl != null) for (String line : get(sumsUrl, 65536).split("\n")) {
                    String[] f = line.trim().split("\\s+"); if (f.length == 2 && f[0].matches("[0-9a-f]{64}")) sums.put(f[1].replace("*", ""), f[0]);
                }
                String tag = j.optString("tag_name", "");
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d+\\.\\d+\\.\\d+)").matcher(tag);
                r.put("ok", assets.length() > 0); r.put("tag", tag); r.put("version", m.find() ? m.group(1) : ""); r.put("assets", assets); r.put("sums", sums);
                r.put("notes", j.optString("body", "").length() > 1200 ? j.optString("body", "").substring(0, 1200) : j.optString("body", ""));
                if (assets.length() == 0) r.put("err", "The release has no apps in it.");
                release = r;
            } catch (Throwable t) { try { r.put("ok", false); r.put("err", "Could not read the release: " + t.getMessage()); } catch (Throwable ignored) { } }
            emit("check", r.toString());
        } }, "meridian-update-check").start();
        return "ok";
    }

    /* ---------------------------------------------------------------- download and check */
    @JavascriptInterface
    public String download(final String json) {
        final JSONObject rel = release;
        if (rel == null) return "{\"ok\":false,\"err\":\"Check for the release first.\"}";
        if (!DOWNLOADS.tryAcquire("update-batch")) return "{\"ok\":false,\"err\":\"Download is already running.\"}";
        try {
            new Thread(new Runnable() { public void run() {
                JSONObject out = new JSONObject(), files = new JSONObject(), errs = new JSONObject();
                try {
                    String[] why = new String[1];
                    long lease = com.meridian.core.mem.CoreGovernor.acquire(ctx, "apk-update",
                        meridian.hardware.memoryguard.Governor.Rank.DOWNLOAD,
                        meridian.hardware.memoryguard.Governor.Need.of(64, 0).net(true), true, 0L, why);
                    if (lease == 0L) {
                        try { out.put("ok", false); out.put("err", "Governor held back download: " + why[0]); } catch (Throwable ignored) { }
                        emit("downloaded", out.toString());
                        return;
                    }
                    try {
                        com.meridian.core.mem.CoreGovernor.works(lease);
                        JSONArray want = new JSONObject(json).getJSONArray("apps");
                        for (int i = 0; i < want.length(); i++) {
                            String id = want.getString(i), pkg = pkgOf(id), name = "meridian-" + id + ".apk";
                            JSONObject as = rel.getJSONObject("assets").optJSONObject(name);
                            if (pkg == null || as == null) { errs.put(id, "not in the release"); continue; }
                            File f = new File(dir(ctx), name);
                            String want256 = rel.getJSONObject("sums").optString(name, "");
                            String relKey = want256.isEmpty() ? rel.optString("tag", "") + ":" + as.getString("url") : want256;
                            try {
                                fetch(as.getString("url"), relKey, f, as.optLong("size", 0), id);
                                String bad = verify(f, pkg, want256);
                                if (bad != null) { f.delete(); errs.put(id, bad); }
                                else { ctx.getSharedPreferences("meridian_update", Context.MODE_PRIVATE).edit().putString("sha:" + id, want256).apply(); files.put(id, f.getAbsolutePath()); }
                            } catch (Throwable t) { errs.put(id, "download stopped: " + t.getMessage()); }
                        }
                        out.put("ok", errs.length() == 0); out.put("files", files); out.put("errs", errs);
                    } catch (Throwable t) { try { out.put("ok", false); out.put("err", t.getMessage()); } catch (Throwable ignored) { } }
                    finally { com.meridian.core.mem.CoreGovernor.release(ctx, lease); }
                    emit("downloaded", out.toString());
                } finally { DOWNLOADS.release("update-batch"); }
            } }, "meridian-update-download").start();
            return "ok";
        } catch (Throwable t) {
            DOWNLOADS.release("update-batch");
            return "{\"ok\":false,\"err\":\"Could not start download.\"}";
        }
    }

    static File dir(Context ctx) {
        File d = ctx.getExternalFilesDir("updates");
        if (d == null) d = new File(ctx.getCacheDir(), "updates");
        d.mkdirs(); return d;
    }

    void fetch(String url, String releaseKey, File f, long size, final String id) throws Exception {
        fetch(ctx, url, releaseKey, f, size, new Progress() { public void at(long done, long total) { emit("progress", "{\"app\":\"" + id + "\",\"done\":" + done + ",\"total\":" + total + "}"); } });
    }

    /** where a download says how far it is */
    interface Progress { void at(long done, long total); }

    /** one file from the internet into f, resumed when it was cut; the owner's internet switches first (also Termux's
     *  install, TermuxInstall) */
    static void fetch(Context ctx, String url, File f, long size, Progress p) throws Exception {
        fetch(ctx, url, url, f, size, p);
    }

    static void fetch(final Context ctx, String url, String releaseKey, File f, long size, final Progress p) throws Exception {
        ResumableFetch.fetch(
            url, releaseKey, f, size,
            new ResumableFetch.NetCheck() { public void check(String u) throws Exception { Net.check(ctx, u); } },
            new ResumableFetch.GovernorPause() { public boolean paused() throws InterruptedException { return com.meridian.core.mem.CoreGovernor.goOn(); } },
            p == null ? null : new ResumableFetch.Progress() { public void at(long done, long total) { p.at(done, total); } },
            new ResumableFetch.HttpTransport() {
                public ResumableFetch.Response open(String u, long rangeFrom) throws Exception {
                    final HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
                    c.setInstanceFollowRedirects(true); c.setConnectTimeout(20000); c.setReadTimeout(60000);
                    c.setRequestProperty("User-Agent", "Meridian-Family");
                    if (rangeFrom > 0) c.setRequestProperty("Range", "bytes=" + rangeFrom + "-");
                    return new ResumableFetch.Response() {
                        public int statusCode() throws Exception { return c.getResponseCode(); }
                        public InputStream body() throws Exception { return c.getInputStream(); }
                        public void disconnect() { c.disconnect(); }
                    };
                }
            },
            new ResumableFetch.OutputFactory() {
                public OutputStream open(File target, boolean append) throws java.io.IOException { return new java.io.FileOutputStream(target, append); }
            },
            DOWNLOADS
        );
    }

    /** null when the file is the family's own build of that app, else why not */
    String verify(File f, String pkg, String sha) { return verify(ctx, f, pkg, sha); }
    static String verify(Context ctx, File f, String pkg, String sha) {
        try {
            if (sha.length() != 64) return "the release has no checksum for it";
            if (!ReleasePolicy.sha256FileMatches(f, sha)) return "the file does not match the release's checksum";   /* update/release: the one checksum rule */
            PackageManager pm = ctx.getPackageManager();
            PackageInfo pi = pm.getPackageArchiveInfo(f.getAbsolutePath(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
            if (pi == null) return "Android cannot read the file";
            if (!pkg.equals(pi.packageName)) return "it is " + pi.packageName + ", not " + pkg;
            String mine = signer(pm.getPackageInfo(ctx.getPackageName(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES));
            String its = signer(pi);
            if (mine == null || its == null || !mine.equals(its)) return "it is not signed with the family's key";
            try {
                PackageInfo cur = pm.getPackageInfo(pkg, 0);
                String older = ReleasePolicy.checkVersion(versionCode(pi), true, versionCode(cur));
                if (older != null) return older;
            } catch (PackageManager.NameNotFoundException notInstalled) { }
            return null;
        } catch (Throwable t) { return "could not be checked: " + t.getMessage(); }
    }

    @SuppressWarnings("deprecation")
    static long versionCode(PackageInfo pi) {
        return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : (long) pi.versionCode;
    }

    @SuppressWarnings("deprecation")
    static String signer(PackageInfo pi) throws Exception {
        Signature[] s;
        if (Build.VERSION.SDK_INT >= 28 && pi.signingInfo != null) s = pi.signingInfo.hasMultipleSigners() ? pi.signingInfo.getApkContentsSigners() : pi.signingInfo.getSigningCertificateHistory();
        else s = pi.signatures;
        if (s == null || s.length == 0) return null;
        return ReleasePolicy.sha256Hex(s[s.length - 1].toByteArray());
    }

    /* ---------------------------------------------------------------- install, one after another */
    @JavascriptInterface
    public String install(String json) {
        try {
            attachSink();
            JSONArray want = new JSONObject(json).getJSONArray("apps");
            List<String> ids = new ArrayList<String>(want.length());
            for (int i = 0; i < want.length(); i++) ids.add(want.getString(i));
            listen(ctx);
            QUEUE.start(ids, ctx.getPackageName(), new InstallQueue.PkgLookup() {
                public String pkgOf(String id) { return Update.pkgOf(id); }
            }, starterFor(ctx));
            return "ok";
        } catch (Throwable t) { return "error"; }
    }

    private static InstallQueue.Starter starterFor(final Context appCtx) {
        return new InstallQueue.Starter() {
            public void start(final String id) {
                new Thread(new Runnable() { public void run() {
                    try {
                        File f = new File(dir(appCtx), "meridian-" + id + ".apk");
                        if (!f.exists()) { QUEUE.emit("installed", res(id, false, "not downloaded")); QUEUE.next(starterFor(appCtx)); return; }
                        /* the folder of downloads can be written by an app with access to all files: what is installed is a copy in this
                           app's own folder, checked once more against the checksum the download was held to */
                        File own = new File(appCtx.getCacheDir(), "install-" + id + ".apk");
                        String bad;
                        try { java.nio.file.Files.copy(f.toPath(), own.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                            bad = verify(appCtx, own, pkgOf(id), appCtx.getSharedPreferences("meridian_update", Context.MODE_PRIVATE).getString("sha:" + id, ""));
                            if (bad == null) session(appCtx, own, pkgOf(id), new Intent(ACTION).setPackage(appCtx.getPackageName()).putExtra("meridian.app", id));
                        } finally { own.delete(); }
                        if (bad != null) { f.delete(); QUEUE.emit("installed", res(id, false, bad + ": download it again")); QUEUE.next(starterFor(appCtx)); }
                    } catch (Throwable t) { QUEUE.emit("installed", res(id, false, "could not start: " + t.getMessage())); QUEUE.next(starterFor(appCtx)); }
                } }, "meridian-update-install").start();
            }
        };
    }

    private static synchronized void listen(final Context appCtx) {
        if (receiver != null) return;
        receiver = new BroadcastReceiver() {
            @Override public void onReceive(final Context c, Intent i) {
                int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                String id = i.getStringExtra("meridian.app");
                final Intent confirm = st == PackageInstaller.STATUS_PENDING_USER_ACTION ? (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT) : null;
                if (st != PackageInstaller.STATUS_PENDING_USER_ACTION) CONFIRM.clear();
                QUEUE.onStatus(id, st, i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE), confirm != null,
                    confirm == null ? null : new Runnable() {
                        public void run() {
                            if (CONFIRM.onPending(confirm, System.currentTimeMillis(), allowed(c), confirmLauncher(c)) || !CONFIRM.isFront()) return;
                            CONFIRM.clear(); throw new IllegalStateException("the confirm screen did not open");   /* in front and still refused: the next app goes on */
                        }
                    },
                    starterFor(appCtx));
            }
        };
        if (Build.VERSION.SDK_INT >= 33) appCtx.registerReceiver(receiver, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED);
        else appCtx.registerReceiver(receiver, new IntentFilter(ACTION));
    }

    /** one APK through Android's installer (a session): Android asks the owner to confirm; the answer comes to result
     *  (EXTRA_STATUS, and STATUS_PENDING_USER_ACTION with the confirm screen to open). Also Termux's install. */
    static void session(final Context ctx, File f, final String pkg, final Intent result) throws Exception {
        final PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        final PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(pkg);
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        InstallSessionWriter.writeAndCommit(new FileInputStream(f), f.length(), new InstallSessionWriter.SessionFactory() {
            public int createSession() throws Exception { return pi.createSession(sp); }
            public InstallSessionWriter.SessionHandle openSession(final int sid) throws Exception {
                final PackageInstaller.Session s = pi.openSession(sid);
                return new InstallSessionWriter.SessionHandle() {
                    public OutputStream openWrite(String name, long sizeBytes) throws Exception { return s.openWrite(name, 0, sizeBytes); }
                    public void fsync(OutputStream out) throws Exception { s.fsync(out); }
                    public void commit() {
                        PendingIntent p = PendingIntent.getBroadcast(ctx, sid, result, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                        s.commit(p.getIntentSender());
                    }
                    public void abandon() { s.abandon(); }
                    public void close() { s.close(); }
                };
            }
            public void abandonSession(int sid) { pi.abandonSession(sid); }
        });
    }

    /* ---------------------------------------------------------------- small things */
    static String pkgOf(String id) { for (String[] a : APPS) if (a[0].equals(id)) return a[1]; return null; }
    static String res(String id, boolean ok, String msg) { return InstallQueue.resultJson(id, ok, msg); }

    String get(String url, int max) throws Exception { return get(ctx, url, max); }
    /** a small text from the internet (GitHub's API answers), at most max bytes; the owner's internet switches first */
    static String get(Context ctx, String url, int max) throws Exception {
        Net.check(ctx, url);   /* 3.0.00: the owner's internet switches */
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true); c.setConnectTimeout(15000); c.setReadTimeout(30000);
        c.setRequestProperty("Accept", "application/vnd.github+json"); c.setRequestProperty("User-Agent", "Meridian-Family");
        try {
            int code = c.getResponseCode(); if (code != 200) throw new Exception("HTTP " + code);
            InputStream in = c.getInputStream(); ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
            while ((n = in.read(b)) > 0) { bo.write(b, 0, n); if (bo.size() > max) break; }
            in.close(); return bo.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    void emit(final String kind, final String json) {
        final WebView w = web.get(); if (w == null) return;
        w.post(new Runnable() { public void run() {
            try { w.evaluateJavascript("window.__meridianUpdate&&window.__meridianUpdate(" + Port.quote(kind) + "," + Port.quote(json) + ")", null); } catch (Throwable ignored) { }
        } });
    }
}
