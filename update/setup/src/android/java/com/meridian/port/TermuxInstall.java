package com.meridian.port;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import meridian.update.setup.TermuxRelease;

/**
 * Core's "Set up Termux": Termux and Termux:API from their own GitHub releases, each file checked against the SHA-256 the
 * release publishes and its package name, then Android's installer (the owner confirms each install, and the first time
 * allows Core to install apps: never worked around). A plugin is installed only when it is signed like the installed
 * Termux: one from F-Droid is not mixed with GitHub's builds, and the owner is told to take the F-Droid route instead.
 * Then Core's own setup goes on (the Termux permission, the helper, the packages). One run at a time; the page reads
 * state() and shows every step on the work-steps sheet.
 */
public final class TermuxInstall {
    private TermuxInstall() { }

    static final String ACTION = "com.meridian.port.TERMUX_INSTALLED";
    private static volatile boolean running;
    private static volatile String result = "";
    private static final JSONArray STEPS = new JSONArray();

    /** {running, result, steps: [{title, state, words}], termux, api, canInstall} */
    public static synchronized String state(Context c) {
        try {
            PackageManager pm = c.getPackageManager();
            return new JSONObject().put("ok", true).put("running", running).put("result", result).put("steps", new JSONArray(STEPS.toString()))
                .put("termux", has(pm, TermuxRelease.APP)).put("api", has(pm, TermuxRelease.API))
                .put("canInstall", Build.VERSION.SDK_INT < 26 || pm.canRequestPackageInstalls()).toString();
        } catch (Throwable t) { return "{\"ok\":false}"; }
    }

    /** starts the install; when Core may not install apps yet, opens Android's switch for that and says so */
    public static synchronized String start(final Context c) {
        try {
            if (running) return new JSONObject().put("ok", true).put("note", "Already working.").toString();
            PackageManager pm = c.getPackageManager();
            if (has(pm, TermuxRelease.APP) && has(pm, TermuxRelease.API)) return new JSONObject().put("ok", true).put("note", "Termux and Termux:API are already installed.").toString();
            if (Build.VERSION.SDK_INT >= 26 && !pm.canRequestPackageInstalls()) {
                c.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return new JSONObject().put("ok", false).put("allow", true)
                    .put("why", "Android asks once: turn on \"Allow from this source\" for Meridian Core, come back, and tap Set up Termux again.").toString();
            }
            running = true; result = "";
            synchronized (STEPS) { while (STEPS.length() > 0) STEPS.remove(0); }
            final Context ac = c.getApplicationContext();
            new Thread(new Runnable() { public void run() {
                try { result = go(ac); }
                catch (Throwable t) { result = "failed: " + (t.getMessage() == null ? t.toString() : t.getMessage()); step("Stopped", "failed", result.substring(8)); }
                finally { running = false; }
                if ("ready".equals(result)) {
                    step("Core's setup goes on", "running", "The Termux permission, Core's helper and the packages.");
                    try { com.meridian.core.setup.MeridianSetup.tick(ac, false); } catch (Throwable ignored) { }
                }
            } }, "meridian-termux-install").start();
            return new JSONObject().put("ok", true).toString();
        } catch (Throwable t) { running = false; return "{\"ok\":false,\"why\":\"" + String.valueOf(t.getMessage()).replace("\"", "'") + "\"}"; }
    }

    /** "ready", "other-source: …" or "failed: …" */
    static String go(Context c) throws Exception {
        String[] why = new String[1];
        long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "termux-install",
            meridian.hardware.memoryguard.Governor.Rank.DOWNLOAD,
            meridian.hardware.memoryguard.Governor.Need.of(64, 0).net(true), true, 0L, why);
        if (lease == 0L) return fail(step("Termux install", "failed", ""), "Governor held back download: " + why[0]);
        try {
        PackageManager pm = c.getPackageManager();
        String abi = Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "";
        File dir = new File(c.getCacheDir(), "termux"); dir.mkdirs();
        for (int k = 0; k < 2; k++) {
            boolean app = k == 0;
            String pkg = app ? TermuxRelease.APP : TermuxRelease.API, what = app ? "Termux" : "Termux:API";
            if (has(pm, pkg)) { step(what, "done", what + " is already installed."); continue; }
            int i = step(what + ": the newest release", "running", "From " + (app ? "github.com/termux/termux-app" : "github.com/termux/termux-api") + ".");
            TermuxRelease.Asset a = TermuxRelease.pick(Update.get(c, app ? TermuxRelease.APP_LATEST : TermuxRelease.API_LATEST, 1 << 20), app, abi);
            String sha = a.sha.isEmpty() && !a.sumsUrl.isEmpty() ? TermuxRelease.sumOf(Update.get(c, a.sumsUrl, 65536), a.name) : a.sha;
            if (sha.length() != 64) return fail(i, "The release publishes no SHA-256 for " + a.name + ", so Core does not install it.");
            done(i, "done", a.name + " (" + a.tag + "), " + mb(a.size) + ".");
            final int j = step(what + ": download", "running", "0 %");
            File f = new File(dir, pkg + ".apk");
            Update.fetch(c, a.url, f, a.size, new Update.Progress() { public void at(long d, long t) { done(j, "running", (t > 0 ? d * 100 / t : 0) + " %, " + mb(d)); } });
            if (!meridian.update.release.ReleasePolicy.sha256FileMatches(f, sha)) { f.delete(); return fail(j, "The file does not match the SHA-256 the release publishes, so it was deleted and not installed."); }
            PackageInfo pi = pm.getPackageArchiveInfo(f.getAbsolutePath(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
            if (pi == null || !pkg.equals(pi.packageName)) { f.delete(); return fail(j, "The file is not " + pkg + ", so it was deleted and not installed."); }
            done(j, "done", "Checked: its SHA-256 is the one the release publishes.");
            String termuxSigner = signerOf(pm, TermuxRelease.APP);
            if (TermuxRelease.decide(null, termuxSigner, Update.signer(pi), app) == TermuxRelease.Step.OTHER_SOURCE) {
                f.delete();
                String why = TermuxRelease.otherSource(what);
                step(what, "failed", why);
                return "other-source: " + why;
            }
            int m = step(what + ": install", "running", "Android asks you to confirm: tap Install.");
            String r = install(c, f, pkg);
            f.delete();
            if (r != null) return fail(m, r);
            done(m, "done", what + " is installed.");
        }
        step("Termux is ready", "done", "Termux and Termux:API are installed.");
        return "ready";
        } finally { com.meridian.core.mem.CoreGovernor.release(c, lease); }
    }

    /** Android's installer for one file; waits for its answer (the confirm screen opens on the way); null when installed */
    static String install(Context c, File f, String pkg) throws Exception {
        final CountDownLatch latch = new CountDownLatch(1);
        final String[] out = { "Android did not answer." };
        BroadcastReceiver r = new BroadcastReceiver() {
            @Override public void onReceive(Context x, Intent i) {
                int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent confirm = (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (confirm != null) { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); try { x.startActivity(confirm); return; } catch (Throwable t) { out[0] = "Android's installer did not open."; } }
                    latch.countDown(); return;
                }
                out[0] = st == PackageInstaller.STATUS_SUCCESS ? null : st == PackageInstaller.STATUS_FAILURE_ABORTED ? "The install was cancelled. Tap Set up Termux to try again."
                    : "Android did not install it: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                latch.countDown();
            }
        };
        String action = ACTION + "." + pkg;
        if (Build.VERSION.SDK_INT >= 33) c.registerReceiver(r, new IntentFilter(action), Context.RECEIVER_NOT_EXPORTED);
        else c.registerReceiver(r, new IntentFilter(action));
        try {
            Update.session(c, f, pkg, new Intent(action).setPackage(c.getPackageName()));
            if (!latch.await(10, TimeUnit.MINUTES)) return "No answer from Android's installer in 10 minutes. Tap Set up Termux to try again.";
            return out[0];
        } finally { try { c.unregisterReceiver(r); } catch (Throwable ignored) { } }
    }

    static boolean has(PackageManager pm, String pkg) { try { pm.getPackageInfo(pkg, 0); return true; } catch (Throwable t) { return false; } }
    static String signerOf(PackageManager pm, String pkg) {
        try { return Update.signer(pm.getPackageInfo(pkg, Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES)); }
        catch (Throwable t) { return null; }
    }
    static String mb(long b) { return b <= 0 ? "size not given" : String.format(java.util.Locale.ROOT, "%.1f MB", b / 1048576.0); }

    /* the steps the page shows on the work-steps sheet */
    static int step(String title, String state, String words) {
        synchronized (STEPS) {
            try { STEPS.put(new JSONObject().put("title", title).put("state", state).put("words", words)); } catch (Throwable ignored) { }
            return STEPS.length() - 1;
        }
    }
    static void done(int i, String state, String words) {
        synchronized (STEPS) { try { STEPS.getJSONObject(i).put("state", state).put("words", words); } catch (Throwable ignored) { } }
    }
    static String fail(int i, String why) { done(i, "failed", why); return "failed: " + why; }
}
