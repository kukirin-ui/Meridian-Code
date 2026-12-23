package com.meridian.port;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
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
 *
 * Android's confirm screen: Android does not let an app in the background open a screen, and it closes its own screen when
 * the owner turns on "Allow from this source" from it. In both cases the install waited with nothing on screen (Core timed
 * out after 10 minutes, 2026-12-20). So the screen's intent is kept while the install waits: Core opens it again when it
 * comes back to the front (resumed), and after 15 s the page offers "Open Android's installer" (reopen). A refusal because
 * an add-on from another source holds Termux's shared user is said in plain words, with a button that removes it.
 */
public final class TermuxInstall {
    private TermuxInstall() { }

    static final String ACTION = "com.meridian.port.TERMUX_INSTALLED";
    private static volatile boolean running;
    private static volatile String result = "";
    private static final JSONArray STEPS = new JSONArray();
    /* Android's confirm screen for the install that waits now: its intent, whether it was opened, when, and whether Core
       could install apps at that moment; whether a Core screen is in front; the add-ons the last refusal named */
    private static volatile Intent confirm;
    private static volatile boolean confirmShown, allowedWhenShown, front;
    private static volatile long confirmAt;
    private static volatile java.util.List<String> leftovers = new java.util.ArrayList<>();

    /** {running, result, steps: [{title, state, words}], termux, api, canInstall, waiting, offerOpen, remove: [{pkg, name}]} */
    public static synchronized String state(Context c) {
        try {
            PackageManager pm = c.getPackageManager();
            JSONArray remove = new JSONArray();
            for (String p : leftovers) if (has(pm, p)) remove.put(new JSONObject().put("pkg", p).put("name", TermuxRelease.nameOf(p)));
            boolean waiting = confirm != null;
            return new JSONObject().put("ok", true).put("running", running).put("result", result).put("steps", new JSONArray(STEPS.toString()))
                .put("termux", has(pm, TermuxRelease.APP)).put("api", has(pm, TermuxRelease.API))
                .put("canInstall", allowed(c)).put("waiting", waiting)
                .put("offerOpen", waiting && System.currentTimeMillis() - confirmAt >= TermuxRelease.OFFER_OPEN_MS)
                .put("remove", remove).toString();
        } catch (Throwable t) { return "{\"ok\":false}"; }
    }

    /** "Open Android's installer": the waiting confirm screen again (the owner still confirms there) */
    public static synchronized String reopen(Context c) {
        try {
            if (confirm == null) return new JSONObject().put("ok", false).put("why", "Android's installer is not waiting for anything now.").toString();
            return new JSONObject().put("ok", show(c)).put("why", "Android's installer did not open.").toString();
        } catch (Throwable t) { return "{\"ok\":false}"; }
    }

    /** removes one of Termux's add-ons from another source: Android's own uninstall screen asks the owner (else the app's page) */
    public static String remove(Context c, String pkg) {
        try {
            if (TermuxRelease.nameOf(pkg) == null || !has(c.getPackageManager(), pkg))
                return new JSONObject().put("ok", false).put("why", "That is not an installed Termux part.").toString();
            Uri u = Uri.parse("package:" + pkg);
            try { c.startActivity(new Intent(Intent.ACTION_DELETE, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Throwable noUninstaller) { c.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            return new JSONObject().put("ok", true).toString();
        } catch (Throwable t) { return "{\"ok\":false,\"why\":\"Android did not open its uninstall screen.\"}"; }
    }

    /** Core's screen came to the front (on) or left it: on return, the waiting confirm screen opens again when it must */
    public static void resumed(final Activity a, boolean on) {
        front = on;
        if (!on || confirm == null) return;
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() { public void run() {
            if (front && !a.isFinishing() && TermuxRelease.reopenOnReturn(confirm != null, confirmShown, allowed(a), allowedWhenShown,
                System.currentTimeMillis() - confirmAt)) show(a);
        } }, 1200);
    }

    static boolean allowed(Context c) { return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls(); }

    /* opens the kept confirm screen; true when Android took it */
    static synchronized boolean show(Context c) {
        Intent i = confirm; if (i == null) return false;
        try {
            Intent x = new Intent(i); if (!(c instanceof Activity)) x.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(x);
            confirmShown = true; confirmAt = System.currentTimeMillis(); allowedWhenShown = allowed(c);
            return true;
        } catch (Throwable t) { return false; }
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
            running = true; result = ""; leftovers = new java.util.ArrayList<>();
            synchronized (STEPS) { while (STEPS.length() > 0) STEPS.remove(0); }
            final Context ac = c.getApplicationContext();
            new Thread(new Runnable() { public void run() {
                try { result = go(ac); }
                catch (Throwable t) { result = "failed: " + TermuxRelease.plain(t.getMessage() == null ? t.toString() : t.getMessage()); step("Stopped", "failed", result.substring(8)); }
                finally { running = false; confirm = null; }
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
        com.meridian.core.mem.CoreGovernor.works(lease);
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
            final int j = step(what + ": download", "running", TermuxRelease.progressWords(0, a.size));
            File f = new File(dir, pkg + ".apk");
            final long total = a.size;
            Update.fetch(c, a.url, f, a.size, new Update.Progress() { public void at(long d, long t) { done(j, "running", TermuxRelease.progressWords(d, t > 0 ? t : total)); } });
            if (!meridian.update.release.ReleasePolicy.sha256FileMatches(f, sha)) { f.delete(); return fail(j, "The file does not match the SHA-256 the release publishes, so it was deleted and not installed."); }
            PackageInfo pi = pm.getPackageArchiveInfo(f.getAbsolutePath(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
            if (pi == null || !pkg.equals(pi.packageName)) { f.delete(); return fail(j, "The file is not " + pkg + ", so it was deleted and not installed."); }
            done(j, "done", "Checked: its SHA-256 is the one the release publishes.");
            String termuxSigner = signerOf(pm, TermuxRelease.APP);
            if (TermuxRelease.decide(null, termuxSigner, Update.signer(pi), app) == TermuxRelease.Step.OTHER_SOURCE) {
                f.delete();
                String source = TermuxRelease.otherSource(what);
                step(what, "failed", source);
                return "other-source: " + source;
            }
            int m = step(what + ": install", "running", "Android asks you to confirm: tap Install.");
            String r = install(c, f, pkg, what);
            f.delete();
            if (r != null) return fail(m, r);
            done(m, "done", what + " is installed.");
        }
        step("Termux is ready", "done", "Termux and Termux:API are installed.");
        return "ready";
        } finally { com.meridian.core.mem.CoreGovernor.release(c, lease); }
    }

    /** Android's installer for one file; waits for its answer (the confirm screen opens on the way); null when installed */
    static String install(final Context c, File f, final String pkg, final String what) throws Exception {
        if (!allowed(c)) {
            try { c.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Throwable ignored) { }
            return "Core may not install apps right now: turn on \"Allow from this source\" for Meridian Core, come back, and tap Set up Termux again.";
        }
        final CountDownLatch latch = new CountDownLatch(1);
        final String[] out = { "Android did not answer." };
        BroadcastReceiver r = new BroadcastReceiver() {
            @Override public void onReceive(Context x, Intent i) {
                int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent ask = (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (ask == null) { out[0] = "Android's installer did not open."; latch.countDown(); return; }
                    confirm = ask; confirmShown = false; confirmAt = System.currentTimeMillis();
                    /* in the background Android drops the screen without a word: it opens when Core comes back (resumed) */
                    if (!front || !show(x)) step(what + ": waiting", "running", "Android's installer opens when you come back to Meridian Core.");
                    return;
                }
                String says = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                String shared = st == PackageInstaller.STATUS_SUCCESS ? null : TermuxRelease.sharedUserWords(what, says, others(x, pkg));
                if (shared != null) leftovers = others(x, pkg);
                out[0] = st == PackageInstaller.STATUS_SUCCESS ? null : shared != null ? shared
                    : st == PackageInstaller.STATUS_FAILURE_ABORTED ? "The install was cancelled. Tap Set up Termux to try again."
                    : "Android did not install it: " + says;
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
        } finally { confirm = null; try { c.unregisterReceiver(r); } catch (Throwable ignored) { } }
    }

    /* the Termux packages installed now, apart from pkg */
    static java.util.List<String> others(Context c, String pkg) {
        java.util.List<String> l = new java.util.ArrayList<>();
        PackageManager pm = c.getPackageManager();
        for (String[] t : TermuxRelease.FAMILY) if (!t[0].equals(pkg) && has(pm, t[0])) l.add(t[0]);
        return l;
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
