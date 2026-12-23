package com.meridian.port;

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
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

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
    static final String API = "https://api.github.com/repos/kukirin-ui/meridian-releases/releases/latest";
    static final String[][] APPS = { { "core", "com.meridian.core" }, { "chat", "com.meridian.chat" }, { "gaming", "com.meridian.shell.gaming" },
        { "parallel", "com.meridian.parallel" }, { "nullcloud", "com.meridian.nullcloud" } };
    static final String ACTION = "com.meridian.port.UPDATE_INSTALLED";
    private final Context ctx;
    private final WeakReference<WebView> web;
    private static volatile JSONObject release;
    private static final List<String> queue = new ArrayList<String>();
    private static BroadcastReceiver receiver;

    Update(WebView w) { ctx = w.getContext().getApplicationContext(); web = new WeakReference<WebView>(w); }

    /* ---------------------------------------------------------------- now */
    @JavascriptInterface
    public String versions() {
        try {
            JSONObject o = new JSONObject(), apps = new JSONObject();
            PackageManager pm = ctx.getPackageManager();
            for (String[] a : APPS) {
                JSONObject x = new JSONObject(); x.put("pkg", a[1]);
                try { PackageInfo pi = pm.getPackageInfo(a[1], 0); x.put("installed", true); x.put("version", pi.versionName == null ? "" : pi.versionName); x.put("code", (long) pi.versionCode); }
                catch (Throwable t) { x.put("installed", false); }
                apps.put(a[0], x);
            }
            o.put("self", ctx.getPackageName()); o.put("apps", apps); o.put("dir", dir().getAbsolutePath());
            o.put("canInstall", Build.VERSION.SDK_INT < 26 || pm.canRequestPackageInstalls());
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
        new Thread(new Runnable() { public void run() {
            JSONObject out = new JSONObject(), files = new JSONObject(), errs = new JSONObject();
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
                    File f = new File(dir(), name);
                    try {
                        fetch(as.getString("url"), f, as.optLong("size", 0), id);
                        String want256 = rel.getJSONObject("sums").optString(name, "");
                        String bad = verify(f, pkg, want256);
                        if (bad != null) { f.delete(); errs.put(id, bad); } else files.put(id, f.getAbsolutePath());
                    } catch (Throwable t) { errs.put(id, "download stopped: " + t.getMessage()); }
                }
                out.put("ok", errs.length() == 0); out.put("files", files); out.put("errs", errs);
            } catch (Throwable t) { try { out.put("ok", false); out.put("err", t.getMessage()); } catch (Throwable ignored) { } }
            finally { com.meridian.core.mem.CoreGovernor.release(ctx, lease); }
            emit("downloaded", out.toString());
        } }, "meridian-update-download").start();
        return "ok";
    }

    File dir() {
        File d = ctx.getExternalFilesDir("updates");
        if (d == null) d = new File(ctx.getCacheDir(), "updates");
        d.mkdirs(); return d;
    }

    void fetch(String url, File f, long size, final String id) throws Exception {
        fetch(ctx, url, f, size, new Progress() { public void at(long done, long total) { emit("progress", "{\"app\":\"" + id + "\",\"done\":" + done + ",\"total\":" + total + "}"); } });
    }

    /** where a download says how far it is */
    interface Progress { void at(long done, long total); }

    /** one file from the internet into f, resumed when it was cut; the owner's internet switches first (also Termux's
     *  install, TermuxInstall) */
    static void fetch(Context ctx, String url, File f, long size, Progress p) throws Exception {
        long have = f.exists() ? f.length() : 0;
        if (size > 0 && have == size) return;   /* already here (a checksum still follows) */
        if (size > 0 && have > size) { f.delete(); have = 0; }
        Net.check(ctx, url);   /* 3.0.00: the owner's internet switches */
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true); c.setConnectTimeout(20000); c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", "Meridian-Family");
        if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
        int code = c.getResponseCode();
        if (code == 200) have = 0; else if (code != 206) throw new Exception("HTTP " + code);
        InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(f, have > 0);
        byte[] b = new byte[1 << 16]; int n; long done = have, last = 0; boolean again = false;
        try {
            while ((n = in.read(b)) > 0) {
                o.write(b, 0, n); done += n;
                if (done - last > (1 << 20)) { last = done; if (p != null) p.at(done, size); }
                again = com.meridian.core.mem.CoreGovernor.goOn();   /* paused: the server did not wait, so a new connection goes on from here */
                if (again) break;
            }
        } finally { o.close(); in.close(); c.disconnect(); }
        if (again && done != size) { fetch(ctx, url, f, size, p); return; }
        if (p != null) p.at(done, size);
    }

    /** null when the file is the family's own build of that app, else why not */
    String verify(File f, String pkg, String sha) {
        try {
            if (sha.length() != 64) return "the release has no checksum for it";
            if (!meridian.update.release.ReleasePolicy.sha256FileMatches(f, sha)) return "the file does not match the release's checksum";   /* update/release: the one checksum rule */
            PackageManager pm = ctx.getPackageManager();
            PackageInfo pi = pm.getPackageArchiveInfo(f.getAbsolutePath(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
            if (pi == null) return "Android cannot read the file";
            if (!pkg.equals(pi.packageName)) return "it is " + pi.packageName + ", not " + pkg;
            String mine = signer(pm.getPackageInfo(ctx.getPackageName(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES));
            String its = signer(pi);
            if (mine == null || its == null || !mine.equals(its)) return "it is not signed with the family's key";
            return null;
        } catch (Throwable t) { return "could not be checked: " + t.getMessage(); }
    }

    @SuppressWarnings("deprecation")
    static String signer(PackageInfo pi) throws Exception {
        Signature[] s;
        if (Build.VERSION.SDK_INT >= 28 && pi.signingInfo != null) s = pi.signingInfo.hasMultipleSigners() ? pi.signingInfo.getApkContentsSigners() : pi.signingInfo.getSigningCertificateHistory();
        else s = pi.signatures;
        if (s == null || s.length == 0) return null;
        return meridian.update.release.ReleasePolicy.sha256Hex(s[s.length - 1].toByteArray());
    }

    /* ---------------------------------------------------------------- install, one after another */
    @JavascriptInterface
    public String install(String json) {
        try {
            JSONArray want = new JSONObject(json).getJSONArray("apps");
            String self = ctx.getPackageName(); String last = null;
            synchronized (queue) {
                queue.clear();
                for (int i = 0; i < want.length(); i++) { String id = want.getString(i); if (self.equals(pkgOf(id))) last = id; else queue.add(id); }
                if (last != null) queue.add(last);   /* this app last: installing it restarts it */
            }
            listen();
            next();
            return "ok";
        } catch (Throwable t) { return "error"; }
    }

    void listen() {
        if (receiver != null) return;
        receiver = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                String id = i.getStringExtra("meridian.app");
                if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent confirm = (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (confirm != null) { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); try { c.startActivity(confirm); } catch (Throwable t) { emit("installed", res(id, false, "Android's installer did not open")); next(); } }
                    return;
                }
                boolean ok = st == PackageInstaller.STATUS_SUCCESS;
                String msg = ok ? "installed" : st == PackageInstaller.STATUS_FAILURE_ABORTED ? "not installed (cancelled)" : "not installed: " + String.valueOf(i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
                emit("installed", res(id, ok, msg));
                next();
            }
        };
        if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(receiver, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED);
        else ctx.registerReceiver(receiver, new IntentFilter(ACTION));
    }

    void next() {
        final String id;
        synchronized (queue) { if (queue.isEmpty()) { emit("done", "{}"); return; } id = queue.remove(0); }
        new Thread(new Runnable() { public void run() {
            try {
                File f = new File(dir(), "meridian-" + id + ".apk");
                if (!f.exists()) { emit("installed", res(id, false, "not downloaded")); next(); return; }
                session(ctx, f, pkgOf(id), new Intent(ACTION).setPackage(ctx.getPackageName()).putExtra("meridian.app", id));
            } catch (Throwable t) { emit("installed", res(id, false, "could not start: " + t.getMessage())); next(); }
        } }, "meridian-update-install").start();
    }

    /** one APK through Android's installer (a session): Android asks the owner to confirm; the answer comes to result
     *  (EXTRA_STATUS, and STATUS_PENDING_USER_ACTION with the confirm screen to open). Also Termux's install. */
    static void session(Context ctx, File f, String pkg, Intent result) throws Exception {
        PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(pkg);
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int sid = pi.createSession(sp);
        PackageInstaller.Session s = pi.openSession(sid);
        OutputStream o = s.openWrite("base.apk", 0, f.length()); InputStream in = new FileInputStream(f);
        byte[] b = new byte[1 << 16]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n);
        s.fsync(o); o.close(); in.close();
        PendingIntent p = PendingIntent.getBroadcast(ctx, sid, result, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
        s.commit(p.getIntentSender()); s.close();
    }

    /* ---------------------------------------------------------------- small things */
    static String pkgOf(String id) { for (String[] a : APPS) if (a[0].equals(id)) return a[1]; return null; }
    static String res(String id, boolean ok, String msg) { try { JSONObject o = new JSONObject(); o.put("app", id); o.put("ok", ok); o.put("msg", msg); return o.toString(); } catch (Throwable t) { return "{}"; } }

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
