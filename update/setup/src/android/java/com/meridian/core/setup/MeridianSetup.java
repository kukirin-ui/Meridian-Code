package com.meridian.core.setup;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;

import com.meridian.core.auralis.AuralisKeep;
import com.meridian.core.auralis.AuralisModels;
import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.lang.Lang;
import com.meridian.core.ledger.LedgerApi;
import com.meridian.core.settings.SettingsApi;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.Ports;
import meridian.checks.health.SelfCheck;
import meridian.phone.termuxjobs.PageJob;
import meridian.update.setup.Inventory;
import meridian.update.setup.KeptFirst;
import meridian.update.setup.MobileData;

/**
 * Meridian's setup: everything the suite needs, by itself, on Core's first start, with one line for each part saying why.
 * Nothing to install by hand, nothing to type (except the one line that lets Core run Termux commands, which only Termux
 * itself can allow).
 *   1 Aurora (voice, ears, wake word)   in Core   she speaks, hears and wakes on the phone, offline
 *   2 the Croatian translator           in Core   optional: the English-only models understand and answer in Croatian
 *   3 Termux                            an app    it runs the models and Parallel's sandbox
 *   4 Termux's part: packages, search tools, the 0.6B embedding model, the search index (termux/meridian-setup.sh)
 * Presets are asked about once; installed or not is read from the phone's files (self-heal), never remembered. Downloads
 * start on Wi-Fi by themselves; on mobile data they wait for one tap, each time, or for Wi-Fi (whenOnWifi); Core's internet switch is respected. State for the
 * pages: Core data setup/state. The old MeridianSetup.kt, in Java.
 */
public final class MeridianSetup {
    private MeridianSetup() { }

    static final String NS = "setup";
    /** bump when what Termux installs changes: Termux's part runs again after the update */
    static final int VERSION = 5;   /* 5: the search index can be made again (the Knowledge Tree is in the bundle) */
    private static volatile String bundleIs;
    /** what this Core hands Termux: the version and the archive's own checksum, so new cards or scripts reach Termux with an
     *  update by themselves. With the number alone Termux kept the cards of the Core it was first set up from. */
    static String bundle(Context c) {
        String b = bundleIs;
        if (b == null) {
            b = String.valueOf(VERSION);
            try (InputStream in = c.getAssets().open("termux/meridian-termux.tgz")) {
                java.security.MessageDigest d = java.security.MessageDigest.getInstance("SHA-256"); byte[] buf = new byte[1 << 16];
                for (int n; (n = in.read(buf)) > 0; ) d.update(buf, 0, n);
                StringBuilder h = new StringBuilder(); byte[] x = d.digest(); for (int i = 0; i < 4; i++) h.append(String.format("%02x", x[i]));
                b += "-" + h;
            } catch (Exception e) { android.util.Log.w("MeridianSetup", "the bundle's checksum", e); }
            bundleIs = b;
        }
        return b;
    }
    static volatile boolean running;
    static final MobileData mobile = new MobileData();
    static volatile Inventory last;
    /** when Termux's --check gave the last inventory (0: not since Core started) */
    static volatile long lastAt;
    static final JSONObject state = new JSONObject();
    /** one coordinator for every package-management job (full setup, tools install, single package). */
    static final meridian.update.setup.PackageJobCoordinator packages =
        new meridian.update.setup.PackageJobCoordinator(j -> publishPackageState());
    static final String[][] STEPS = {
        { "aurora", "Aurora: voice, ears and wake word", "She speaks, hears you and wakes on her name, on the phone, with the internet off." },
        { "translator", "The Croatian translator (optional)", "The models think in English. To write to them in Croatian, tell Aurora: turn on the translator." },
        { "termux", "Termux", "It runs the models and Parallel's sandbox (where code is built and tested)." },
        { "termuxsetup", "Termux's part", "The model server, Python, Node.js and the compiler; the 0.6B embedding model and search by meaning." } };

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("setup", Context.MODE_PRIVATE); }
    static void publish(Context c) { synchronized (state) { try { state.put("at", System.currentTimeMillis()); } catch (Exception ignored) { } FamilyDataProvider.write(c, NS, "state", state.toString()); } }

    /** reflect the package coordinator into the published state so the UI sees at most one running job. */
    static void publishPackageState() {
        // state is updated by the entry points; this is a hook if the coordinator needs to force a refresh
    }

    static JSONObject step(String id) throws Exception {
        JSONArray a = state.optJSONArray("steps");
        if (a == null) { a = new JSONArray(); state.put("steps", a); }
        for (int i = 0; i < a.length(); i++) if (id.equals(a.getJSONObject(i).optString("id"))) return a.getJSONObject(i);
        for (String[] t : STEPS) if (t[0].equals(id)) { JSONObject o = new JSONObject().put("id", id).put("title", t[1]).put("why", t[2]).put("state", "waiting"); a.put(o); return o; }
        throw new IllegalArgumentException(id);
    }
    static void set(Context c, String id, String st, String detail, Double progress) {
        synchronized (state) { try { step(id).put("state", st).put("detail", detail == null ? JSONObject.NULL : detail).put("progress", progress == null ? JSONObject.NULL : progress); } catch (Exception ignored) { } }
        publish(c);
        SetupReporter.step(c, id, st, detail);   /* the recorder: setup/record.log, and the report when the run ends */
    }
    static void set(Context c, String id, String st) { set(c, id, st, null, null); }

    static String resource(Context c, String name) {
        InputStream in = null;
        try { in = c.getAssets().open("termux/" + name); }
        catch (Exception ignored) { }
        if (in == null) in = MeridianSetup.class.getResourceAsStream("/termux/" + name);
        if (in == null) return null;
        try (InputStream use = in) {
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[1 << 15];
            for (int n; (n = use.read(buf)) > 0; ) b.write(buf, 0, n);
            return new String(b.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }
    public static JSONObject manifest(Context c) { try { String s = resource(c, "models.json"); return s == null ? new JSONObject() : new JSONObject(s); } catch (Exception e) { return new JSONObject(); } }

    static boolean metered(Context c) { try { return c.getSystemService(ConnectivityManager.class).isActiveNetworkMetered(); } catch (Throwable t) { return true; } }
    static boolean netOk(Context c) { return SettingsApi.netAllowed(c, "https://github.com/"); }
    private static boolean waits(Context c) { return mobile.waits(metered(c), SettingsApi.state(c).netMobile, roaming(c)); }
    /** null: downloads may start; else what they wait for ("mobile": one tap on mobile data) */
    static String canDownload(Context c) {
        if (!netOk(c)) return "Core's internet is off: Core › Health switches it on, or ask Aurora";
        if (waits(c)) return MobileData.WAITS;
        return null;
    }

    /** Aurora's models (435 MB) come on mobile data too (the owner, 2026-12-23); only abroad they wait for a tap, because there
     *  the data may cost. A phone whose network does not say counts as at home. */
    static String auroraWaits(Context c) {
        if (!netOk(c)) return "Core's internet is off: Core › Health switches it on, or ask Aurora";
        return mobile.waits(roaming(c)) ? MobileData.WAITS : null;
    }
    private static boolean onMobile(Context c) {
        try { return c.getSystemService(ConnectivityManager.class).getActiveNetwork() != null && netOk(c) && waits(c); } catch (RuntimeException e) { return false; }
    }
    /** what to ask the owner before setup downloads on mobile data; null: nothing to ask (Wi-Fi, no network, all of it is here) */
    public static String mobileAsk(Context c) {
        Inventory seen = last;
        if (!onMobile(c) || (seen != null && seen.ready(bundle(c)) && allReady(c))) return null;
        if (seen != null && !seen.downloads() && allReady(c)) return null;   /* nothing of it comes from the internet */
        long aurora = 0, model = 0;
        for (AuralisModels.Pack p : AuralisModels.PACKS) if (!AuralisModels.ready(c, p)) aurora += p.bytes();
        if (seen == null) return MobileData.question(null, roaming(c));
        Inventory.Item emb = seen.item("model:embedding"); JSONArray files = manifest(c).optJSONArray("embedding");
        if (emb != null && !"ok".equals(emb.state) && files != null)
            for (int i = 0; i < files.length(); i++) { JSONObject f = files.optJSONObject(i); if (f != null) model += f.optLong("size"); }
        java.util.List<String> servers = new java.util.ArrayList<>(); for (Inventory.Item i : seen.items) if (i.id.startsWith("bin:") && !"ok".equals(i.state)) servers.add(i.id.substring(4));
        Map<String, Long> parts = new LinkedHashMap<>();
        if (model > 0) parts.put("The search model (Qwen3-Embedding 0.6B)", model);
        if (aurora > 0) parts.put("Aurora's voice and ears", aurora);
        if (seen.download != null && seen.download > 0) parts.put("Termux packages", seen.download);
        if (!servers.isEmpty()) parts.put("Model servers", Inventory.serverBytes(engines(c), servers));
        return MobileData.question(parts, roaming(c));
    }
    /** one line for the other downloads of this page, whose Allow says nothing about the network; "" on Wi-Fi */
    public static String mobileNote(Context c) { return onMobile(c) ? "This downloads on mobile data now." : ""; }

    private static ConnectivityManager.NetworkCallback wifi;
    /** setup stopped for Wi-Fi: it goes on by itself when the phone is on a network that does not count (while Core runs; Core's
     *  start looks again anyway) */
    private static synchronized void whenOnWifi(final Context c) {
        if (wifi != null) return;
        wifi = new ConnectivityManager.NetworkCallback() {
            @Override public void onCapabilitiesChanged(android.net.Network n, android.net.NetworkCapabilities caps) {
                if (caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED) && caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)) { stopWaiting(c); tick(c, false); }
            }
        };
        try { c.getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(wifi); }
        catch (RuntimeException e) { wifi = null; android.util.Log.w("MeridianSetup", "Wi-Fi is not watched", e); }
    }
    private static synchronized void stopWaiting(Context c) {
        if (wifi == null) return;
        try { c.getSystemService(ConnectivityManager.class).unregisterNetworkCallback(wifi); } catch (RuntimeException ignored) { }
        wifi = null;
    }
    /** a run is over, however it ended */
    private static void over(Context c) {
        java.util.List<String> needs = new java.util.ArrayList<>();
        synchronized (state) { try { for (String[] s : STEPS) { JSONObject st = step(s[0]); if ("needs".equals(st.optString("state"))) needs.add(st.optString("detail")); } } catch (Exception ignored) { } }
        mobile.ended(needs);
        synchronized (MeridianSetup.class) { running = false; }
        if (needs.contains(MobileData.WAITS)) whenOnWifi(c); else stopWaiting(c);
    }
    private static boolean roaming(Context c) {
        try {
            ConnectivityManager m = c.getSystemService(ConnectivityManager.class);
            android.net.NetworkCapabilities n = m.getNetworkCapabilities(m.getActiveNetwork());
            return n != null && android.os.Build.VERSION.SDK_INT >= 28 && !n.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING);
        } catch (RuntimeException e) { return false; }
    }

    /** go on with what is left (Core's start, the page's Continue); onMobile: the owner said yes to mobile data, for this setup */
    public static void tick(Context c0, boolean onMobile) {
        final Context c = c0.getApplicationContext();
        if (onMobile) mobile.allow();
        synchronized (MeridianSetup.class) { if (running) return; running = true; }
        synchronized (state) { state.remove("error"); }
        new Thread(() -> {
            String[] why = new String[1];
            long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "meridian-setup",
                meridian.hardware.memoryguard.Governor.Rank.DOWNLOAD,
                meridian.hardware.memoryguard.Governor.Need.of(64, 0).net(true), true, 0L, why);
            if (lease == 0L) {
                synchronized (state) { try { state.put("error", "Governor held back setup: " + why[0]); } catch (Exception ignored) { } }
                publish(c);
                over(c);
                return;
            }
            boolean handedOff = false;
            try { handedOff = run(c, lease); }
            catch (Throwable t) { synchronized (state) { try { state.put("error", t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage()); } catch (Exception ignored) { } } publish(c); SetupReporter.note(c, "setup stopped: " + t); }
            finally {
                if (!handedOff) {
                    com.meridian.core.mem.CoreGovernor.release(c, lease);
                    over(c);
                }
            }
        }, "meridian-setup").start();
    }

    /** Aurora's missing models from the internet; false when the setup stops here */
    private static boolean fetchAurora(Context c) throws Exception {
        String wait = auroraWaits(c);
        if (wait != null) { set(c, "aurora", "needs", wait, null); return true; }
        for (AuralisModels.Pack p : AuralisModels.PACKS) {
            if (AuralisModels.ready(c, p)) continue;
            set(c, "aurora", "running", p.title, null);
            String no = AuralisModels.download(c, p.id);
            if (no != null) { set(c, "aurora", "failed", no, null); return false; }
            while (true) {
                Thread.sleep(700);
                JSONObject s = AuralisModels.state(c).optJSONObject(p.id);
                set(c, "aurora", "running", p.title, s == null ? null : s.optDouble("progress", 0.0));
                if (s == null || !s.optBoolean("busy")) break;
            }
            if (!AuralisModels.ready(c, p)) { set(c, "aurora", "failed", AuralisModels.state(c).optString("last"), null); return false; }
        }
        set(c, "aurora", "done");
        return true;
    }

    /** returns true when ownership of the governor lease and running flag has been handed off to packages.submit */
    static boolean run(Context c, long lease) throws Exception {
        for (String[] s : STEPS) synchronized (state) { step(s[0]); }
        synchronized (state) { state.put("presets", presetsJson(c)); }
        publish(c);
        /* 1 Aurora */
        List<AuralisModels.Pack> packs = AuralisModels.PACKS;
        if (linked(c)) bringBack(c);
        boolean all = true; for (AuralisModels.Pack p : packs) all &= AuralisModels.ready(c, p);
        boolean later = KeptFirst.from(all, has(c, "com.termux"), linked(c)) == KeptFirst.WAIT;
        if (all) set(c, "aurora", "done");
        else if (later) set(c, "aurora", "waiting", "Termux may still have her voice from before. Core asks it first, once Termux takes Core's commands (below).", null);
        else if (!fetchAurora(c)) return false;
        /* 2 the translator: only while the owner has it switched on (Aurora does that); one download, lang/translate's own */
        if (Lang.pack(c).ready()) set(c, "translator", "done");
        else if (!Lang.on(c)) set(c, "translator", "optional");
        else {
            String wait = canDownload(c);
            if (wait != null) set(c, "translator", "needs", wait, null);
            else {
                Lang.prepare(c);
                while (Lang.downloading()) { set(c, "translator", "running", null, Lang.progress()); Thread.sleep(700); }
                if (Lang.pack(c).ready()) set(c, "translator", "done"); else set(c, "translator", "failed", Lang.failed(), null);   /* optional: the rest goes on */
            }
        }
        /* 3 Termux: only the first thing that is missing, then the inventory */
        if (!has(c, "com.termux")) { set(c, "termux", "needs", "termux", null); return false; }
        if (!has(c, "com.termux.api")) { set(c, "termux", "needs", "termuxapi", null); return false; }
        if (!permitted(c)) { set(c, "termux", "needs", "permission", null); return false; }
        set(c, "termux", "running", "checking that Termux accepts Core", null);
        JSONObject probe = jobDoc(c, "setup-probe-", "echo MERIDIAN_OK", 45_000, false);
        String heard = probe.optString("text") + "\n" + probe.optString("err");
        if ("external".equals(PageJob.refusalKind(heard))) { set(c, "termux", "needs", "external", null); return false; }
        if (!probe.optString("text").contains("MERIDIAN_OK")) { set(c, "termux", "needs", "connect", null); return false; }
        set(c, "termux", "done");
        /* Termux answers now: what it kept of Aurora comes back, and what Core has goes there */
        if (!all && bringBack(c)) set(c, "aurora", "done");
        else if (later && !fetchAurora(c)) return false;
        keepCopy(c);
        /* 4 Termux's part: look first, and run the script only when something is not already ok */
        set(c, "termuxsetup", "running", "looking at what Termux already has", null);
        Inventory inv;
        try { inv = lookTermux(c); }
        catch (Exception e) { set(c, "termuxsetup", "failed", e.getMessage() == null ? "Termux did not answer" : e.getMessage(), null); return false; }
        if (inv.ready(bundle(c))) { prefs(c).edit().putInt("termuxSetupVersion", VERSION).apply(); set(c, "termuxsetup", "done"); look(c); goOn(c); return false; }
        /* small or large, nothing is downloaded on mobile data without the owner's yes */
        String wait = inv.downloads() ? canDownload(c) : null; if (wait != null) { set(c, "termuxsetup", "needs", wait, null); return false; }
        set(c, "termuxsetup", "running", "starting in Termux", null);
        packages.submit("setup", "Termux setup", () -> {
            try {
                termuxSetup(c, null);
                packages.finished(packages.active(), true, "done");
            } catch (Throwable t) {
                set(c, "termuxsetup", "failed", t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage(), null);
                packages.finished(packages.active(), false, t.getMessage());
            } finally {
                com.meridian.core.mem.CoreGovernor.release(c, lease);
                over(c);
            }
        });
        return true;
    }

    /* ---------------------------------------------------------------- Aurora's models, by themselves */
    private static final java.util.concurrent.atomic.AtomicBoolean AURORA = new java.util.concurrent.atomic.AtomicBoolean();
    /** Termux took Core's commands before and may be asked without the owner */
    private static boolean linked(Context c) { return has(c, "com.termux") && permitted(c) && externalApps(c); }

    /** Core's start and every update: while Aurora is on her models are fetched, first from Termux's copy, then from the internet
     *  (Wi-Fi or mobile data, not while roaming), and Termux gets its copy. Nothing is asked and nothing waits for a page. */
    public static void aurora(Context c0) {
        final Context c = c0.getApplicationContext();
        if (!AuralisKeep.enabled(c) || !AURORA.compareAndSet(false, true)) return;
        Thread t = new Thread(() -> {
            try {
                KeptFirst from = KeptFirst.from(allReady(c), has(c, "com.termux"), linked(c));
                if (from == KeptFirst.WAIT) return;   /* Core's setup page says so; her page's Download button does not wait */
                if (from != KeptFirst.NOTHING && !(from == KeptFirst.TERMUX && bringBack(c)) && auroraWaits(c) == null)
                    for (AuralisModels.Pack p : AuralisModels.PACKS) {
                        if (AuralisModels.ready(c, p)) continue;
                        if (AuralisModels.download(c, p.id) != null) break;   /* the Governor or the owner says not now: the next start tries again */
                        do Thread.sleep(1000); while (AuralisModels.busy());
                        if (!AuralisModels.ready(c, p)) break;
                    }
                if (linked(c)) keepCopy(c);
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            catch (Exception e) { android.util.Log.w("core.setup", "Aurora's models were not looked after", e); }
            finally { AURORA.set(false); }
        }, "aurora-models");
        t.setPriority(Thread.MIN_PRIORITY); t.start();
    }
    private static boolean allReady(Context c) { for (AuralisModels.Pack p : AuralisModels.PACKS) if (!AuralisModels.ready(c, p)) return false; return true; }

    private static java.util.Map<String, Long> sizes(AuralisModels.Pack p) { java.util.Map<String, Long> m = new java.util.LinkedHashMap<>(); for (AuralisModels.F f : p.files) m.put(f.name, f.size); return m; }
    private static java.util.Map<String, java.io.File> files(Context c, AuralisModels.Pack p) { java.util.Map<String, java.io.File> m = new java.util.LinkedHashMap<>(); for (AuralisModels.F f : p.files) m.put(f.name, AuralisModels.file(c, p, f.name)); return m; }

    /** what is missing comes back from Termux's copy; true when all of it is there now */
    private static boolean bringBack(Context c) throws Exception {
        boolean came = false;
        for (AuralisModels.Pack p : AuralisModels.PACKS) {
            if (AuralisModels.ready(c, p)) continue;
            try (meridian.update.setup.Vault v = new meridian.update.setup.Vault(files(c, p), (n, in) -> AuralisModels.take(c, p, n, in))) {
                job(c, "vault-bring-", v.bring("aurora-" + p.dir, sizes(p)), 600_000);
                came |= !v.moved().isEmpty();
            }
        }
        if (came) AuralisModels.arrived(c);
        return allReady(c);
    }
    /** Termux gets a copy of each pack that is whole, once */
    private static void keepCopy(Context c) throws Exception {
        for (AuralisModels.Pack p : AuralisModels.PACKS) {
            String mark = p.files.get(0).sha + p.bytes();
            if (!AuralisModels.ready(c, p) || mark.equals(prefs(c).getString("vault." + p.id, ""))) continue;
            try (meridian.update.setup.Vault v = new meridian.update.setup.Vault(files(c, p), null)) {
                String said = job(c, "vault-keep-", v.keep("aurora-" + p.dir, sizes(p)), 600_000);
                if (said.contains("VAULT kept " + p.files.size() + " of " + p.files.size())) prefs(c).edit().putString("vault." + p.id, mark).apply();
            }
        }
    }

    static boolean has(Context c, String pkg) { try { c.getPackageManager().getPackageInfo(pkg, 0); return true; } catch (Exception e) { return false; } }
    static boolean permitted(Context c) { return c.checkSelfPermission("com.termux.permission.RUN_COMMAND") == android.content.pm.PackageManager.PERMISSION_GRANTED; }
    public static boolean externalApps(Context c) { return prefs(c).getBoolean("externalApps", true); }

    /** a job in Termux through Core's own path (WorkService); its record when it ended.
     *  stream is false when the answer we need is Termux's own error (allow-external-apps), which only the result intent carries. */
    static JSONObject jobDoc(Context c, String prefix, String script, long waitMs) throws Exception { return jobDoc(c, prefix, script, waitMs, true, meridian.core.work.TermuxJobClass.Kind.LIGHT); }
    static JSONObject jobDoc(Context c, String prefix, String script, long waitMs, boolean stream) throws Exception { return jobDoc(c, prefix, script, waitMs, stream, meridian.core.work.TermuxJobClass.Kind.LIGHT); }
    static JSONObject jobDoc(Context c, String prefix, String script, long waitMs, boolean stream, meridian.core.work.TermuxJobClass.Kind jobKind) throws Exception {
        String id = prefix + System.currentTimeMillis();
        start(c, id, script, stream, jobKind);
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < waitMs) {
            Thread.sleep(1000);
            JSONObject d = work(c, id);
            if (d == null || "running".equals(d.optString("state"))) continue;
            noteExternal(c, d);
            SetupReporter.job(c, id, d, waitMs);
            return d;
        }
        SetupReporter.job(c, id, null, waitMs);
        return new JSONObject();
    }
    /** one script of an outside agent's allowed call (peer/online), to its end */
    public static JSONObject agentJob(Context c, String script, long waitMs, boolean heavy) throws Exception {
        if (!has(c, "com.termux") || !permitted(c)) return new JSONObject().put("err", "Termux is not connected to Core.").put("code", 1);
        return jobDoc(c, "online-do-", script, waitMs, true, heavy ? meridian.core.work.TermuxJobClass.Kind.BUILD : meridian.core.work.TermuxJobClass.Kind.LIGHT);
    }
    /** externalApps from the job's answer: off only when Termux said allow-external-apps, on when the job actually ran */
    static void noteExternal(Context c, JSONObject d) {
        if (d == null || d.length() == 0) return;
        String heard = d.optString("text") + "\n" + d.optString("err");
        if ("external".equals(PageJob.refusalKind(heard))) prefs(c).edit().putBoolean("externalApps", false).apply();
        else if (heard.contains("MERIDIAN_OK") || d.optString("text").contains("\"schema\"")) prefs(c).edit().putBoolean("externalApps", true).apply();
    }
    /** its text when it ended, "" when it did not in time */
    static String job(Context c, String prefix, String script, long waitMs) throws Exception { return jobDoc(c, prefix, script, waitMs).optString("text"); }
    static void start(Context c, String id, String script) { start(c, id, script, true, meridian.core.work.TermuxJobClass.Kind.LIGHT); }
    static void start(Context c, String id, String script, boolean stream) { start(c, id, script, stream, meridian.core.work.TermuxJobClass.Kind.LIGHT); }
    static void start(Context c, String id, String script, boolean stream, meridian.core.work.TermuxJobClass.Kind jobKind) {
        meridian.core.work.TermuxJobClass.Kind k = jobKind == null ? meridian.core.work.TermuxJobClass.Kind.LIGHT : jobKind;
        c.startForegroundService(new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", script).putExtra("stream", stream)
            .putExtra(meridian.core.work.TermuxJobClass.EXTRA, k.govKind));
    }
    static JSONObject work(Context c, String id) { try { String d = FamilyDataProvider.portData(c, "tlm.work.core", id); return d == null ? null : new JSONObject(d); } catch (Exception e) { return null; } }

    /** each model port's build recipe, from the asset copied out of ports/PORT/conf/build.env. The search index has none. */
    static Map<String, String> recipes(Context c) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String[] row : Ports.MODELS) {
            if ("search".equals(row[1])) continue;
            String text = resource(c, "build-" + row[0] + ".env");
            if (text != null && !text.trim().isEmpty()) out.put(row[0], text.trim());
        }
        return out;
    }

    /** update/setup/conf/engines.json, packed beside the setup script so the phone's want line names each package */
    static String engines(Context c) {
        String s = resource(c, "engines.json");
        return s == null ? "" : s;
    }

    /** the want file and the setup script, as one Termux job that only looks */
    static String checkBody(Context c) {
        String script = resource(c, "meridian-setup.sh");
        if (script == null) return null;
        String want = Inventory.want(manifest(c).toString(), bundle(c), recipes(c), engines(c)) + sealLine(c);
        return Inventory.checkJob(want, script);
    }

    /* the seal over Meridian's own files in Termux (meridian-setup.sh): its SHA-256 is kept here, in Core, where nothing in Termux
       reaches it */
    private static String sealLine(Context c) { String s = prefs(c).getString("seal", ""); return s.isEmpty() ? "" : "seal " + s + "\n"; }

    /** the care's look: is every official file as Setup left it? One that is not is put back by Setup at once. "" when never sealed */
    public static String sealed(Context c) throws Exception {
        String s = prefs(c).getString("seal", ""), script = resource(c, "meridian-setup.sh");
        if (s.isEmpty() || script == null || running) return "";
        List<String> off = Inventory.changed(jobDoc(c, "setup-seal-", "set -- --sealed " + s + "\n" + script, 60_000, false).optString("text"));
        if (off == null) throw new IllegalStateException("Termux did not answer");
        if (off.isEmpty()) return "every official file is as Setup left it";
        LedgerApi.core(c, "setup.seal", String.join(", ", off), "changed", "something other than Setup changed them; Setup puts the originals back");
        redoTermux(c);
        return off.size() + (off.size() == 1 ? " official file was changed by something else" : " official files were changed by something else") + " (" + off.get(0) + "); Setup puts the originals back";
    }

    /** run --check, keep the inventory, and publish the steps. The script changes nothing. */
    static Inventory lookTermux(Context c) throws Exception {
        String body = checkBody(c);
        if (body == null) throw new IllegalStateException("Core's setup script is missing from this build");
        Inventory inv = Inventory.fromOutput(jobDoc(c, "setup-check-", body, 90_000, false).optString("text"));
        remember(c, inv);
        return inv;
    }

    static void remember(Context c, Inventory inv) {
        last = inv; lastAt = System.currentTimeMillis();
        synchronized (state) {
            try {
                JSONArray lines = new JSONArray(), old = new JSONArray();
                for (Inventory.Step s : inv.steps(Inventory.plain(resource(c, "packages.json")))) lines.put(new JSONObject().put("id", s.id).put("state", s.state).put("words", s.words));
                state.put("download", inv.download == null ? JSONObject.NULL : inv.download);
                for (Inventory.Old o : inv.old) old.put(new JSONObject().put("path", o.path).put("what", o.what).put("bytes", o.bytes));
                state.put("lines", lines).put("old", old).put("bundle", inv.bundle == null ? JSONObject.NULL : inv.bundle).put("ready", inv.ready(bundle(c)));
                JSONArray tools = new JSONArray();
                for (Inventory.Step s : inv.toolSteps(Inventory.plain(resource(c, "packages.json")))) tools.put(new JSONObject().put("id", s.id).put("state", s.state).put("words", s.words));
                if (inv.toolsChecked) state.put("tools", tools); else state.remove("tools");
                state.remove("why");
            } catch (Exception ignored) { }
        }
        publish(c);
        com.meridian.core.pulse.CoreBoard.poke(c, "update/setup");
    }

    /** A real, bounded RUN_COMMAND handshake. Installation or permission alone never counts as connected. */
    /** the line that links Termux and brings the owner back to Core (phone/termux-jobs PageJob: the family's one line) */
    public static String linkLine(Context c) { return PageJob.linkLine(c.getPackageName() + "/com.meridian.core.CoreActivity"); }

    public static JSONObject connectionCheck(Context c) {
        JSONObject out = new JSONObject();
        try {
            if (!has(c, "com.termux")) return out.put("ok", false).put("connected", false).put("why", "Termux is not installed");
            if (!permitted(c)) return out.put("ok", false).put("connected", false).put("why", "Allow Core to run commands in Termux first");
            JSONObject probe = jobDoc(c, "termux-connect-", "echo MERIDIAN_OK", 45_000, false);
            String heard = probe.optString("text") + "\n" + probe.optString("err");
            boolean connected = probe.optString("text").contains("MERIDIAN_OK");
            if ("external".equals(PageJob.refusalKind(heard))) {
                prefs(c).edit().putBoolean("externalApps", false).apply();
                return out.put("ok", false).put("connected", false).put("external", true)
                    .put("why", "Termux refuses commands from other apps until it is linked once. Tap Connect Termux: Core copies the line and opens Termux; tap, Paste, Enter, and Termux brings you back.")
                    .put("copy", linkLine(c));
            }
            if (connected) prefs(c).edit().putBoolean("externalApps", true).apply();
            return out.put("ok", connected).put("connected", connected)
                .put("why", connected ? "" : (probe.optString("err").isEmpty() ? "Termux did not answer the connection check" : probe.optString("err")))
                .put("checkedAt", System.currentTimeMillis());
        } catch (Exception e) {
            try { return out.put("ok", false).put("connected", false).put("why", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()); }
            catch (Exception ignored) { return out; }
        }
    }

    /** the page's setup.check: the last inventory, refreshed unless a setup is already running */
    public static JSONObject check(Context c) {
        if (running) return stateJson(c);
        try { lookTermux(c); return stateJson(c); }
        catch (Exception e) {
            String why = e.getMessage() == null ? "Termux did not answer" : e.getMessage();
            synchronized (state) { try { state.put("why", why); } catch (Exception ignored) { } }
            JSONObject o = stateJson(c);
            try { o.put("ok", false).put("why", why); } catch (Exception ignored) { }
            return o;
        }
    }

    static String shQuote(String s) { return "'" + s.replace("'", "'\\''") + "'"; }

    /** the page's setup.removeOld: only a path --check listed, only after the owner taps, then one Trust Ledger record */
    public static JSONObject removeOld(Context c, String path) {
        JSONObject r = new JSONObject();
        try {
            if (path == null || path.isEmpty() || path.indexOf('\n') >= 0 || path.indexOf('\r') >= 0 || (path + "/").contains("/../")) return r.put("ok", false).put("why", "not a leftover");
            Inventory inv = last; boolean listed = false;
            if (inv != null) for (Inventory.Old o : inv.old) if (path.equals(o.path)) listed = true;
            if (!listed) return r.put("ok", false).put("why", "not a leftover");
            String script = "p=" + shQuote(path) + "\n"
                + "case \"$p\" in \"$HOME/.meridian/\"*|\"$HOME/.termux/\"*) ;; *) echo FAILED; exit 1 ;; esac\n"
                + "rm -rf -- \"$p\" && echo REMOVED\n";
            if (!job(c, "setup-remove-", script, 45_000).contains("REMOVED")) return r.put("ok", false).put("why", "it was not removed");
            LedgerApi.core(c, "setup.removeOld", path, "removed", "the owner tapped Remove");
            try { if (!running) lookTermux(c); } catch (Exception ignored) { }
            return stateJson(c).put("ok", true);
        } catch (Exception e) {
            try { return r.put("ok", false).put("why", String.valueOf(e.getMessage())); } catch (Exception ignored) { return r; }
        }
    }

    /** the Coder's optional tools (Setup screen › The Coder's tools › Install): binutils, radare2, openjdk-21, clang, make
     *  in one Termux job, recorded like every setup job; then Termux is looked at again. jadx stays the Coder's own fetch.
     *  Routed through the single package coordinator so it never overlaps another package job. */
    static final String TOOLS = "binutils radare2 openjdk-21 clang make";
    /** every package Meridian can use: the Coder's tools, the other languages and ffmpeg ("Install everything", the owner, 30 December) */
    static final String EVERY = TOOLS + " kotlin rust golang lua54 ruby perl php ffmpeg";
    public static JSONObject installTools(final Context c) { return install(c, TOOLS, "the Coder's tools", false); }
    /** one tap for all of it: setup first, then every other package; asked once, and it goes on by itself after setup */
    public static JSONObject installAll(final Context c) {
        prefs(c).edit().putBoolean("everything", true).apply();
        tick(c, true);
        return stateJson(c);
    }
    /** setup's own part is in place: what "Install everything" promised comes next */
    private static void goOn(Context c) {
        if (!prefs(c).getBoolean("everything", false)) return;
        JSONObject r = install(c, EVERY, "every other package", true);
        if (r.optBoolean("ok")) prefs(c).edit().remove("everything").apply();
    }
    private static JSONObject install(final Context c, final String TOOLS, final String called, final boolean after) {
        JSONObject out = new JSONObject();
        try {
            String wait = netOk(c) ? null : "Core's internet is off: Core › Health switches it on, or ask Aurora";
            if (wait != null) return out.put("ok", false).put("why", wait);
            if (!has(c, "com.termux") || !permitted(c)) return out.put("ok", false).put("why", "Termux first: run setup");
            synchronized (state) {
                if (!after && (running || packages.hasJob("setup"))) return out.put("ok", false).put("why", "setup is running");
                if (state.has("toolsRun") || packages.hasJob("tools")) return out.put("ok", false).put("why", "already installing");
                state.put("toolsRun", new JSONObject().put("detail", "installing " + TOOLS.replace(" ", ", ")).put("since", System.currentTimeMillis()));
            }
            publish(c);
            meridian.update.setup.PackageJobCoordinator.Job job;
            try {
                job = packages.submit("tools", "Installing " + called, () -> {
                    try {
                        SetupReporter.note(c, called + ": pkg install " + TOOLS);
                        JSONObject d = jobDoc(c, "setup-tools-", "pkg install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold " + TOOLS + " 2>&1 | tail -n 5; for t in " + TOOLS + "; do dpkg -s $t >/dev/null 2>&1 && echo \"HAVE $t\" || echo \"MISSING $t\"; done", after ? 5_400_000 : 1_200_000, true, meridian.core.work.TermuxJobClass.Kind.DOWNLOAD);
                        String text = d == null ? "" : d.optString("text");
                        java.util.List<String> left = Inventory.missing(TOOLS, text); String words = left.isEmpty() ? "installed" : "not installed: " + String.join(", ", left);
                        SetupReporter.note(c, called + ": " + words);
                        try { lookTermux(c); } catch (Exception ignored) { }
                        synchronized (state) { state.remove("toolsRun"); if (!left.isEmpty()) state.put("toolsError", text.isEmpty() ? "Termux did not answer; " + words : text.substring(Math.max(0, text.length() - 400))); else state.remove("toolsError"); }
                        packages.finished(packages.active(), left.isEmpty(), words);
                    } catch (Exception e) {
                        synchronized (state) { state.remove("toolsRun"); try { state.put("toolsError", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                        packages.finished(packages.active(), false, e.getMessage());
                    }
                    publish(c);
                });
            } catch (Exception e) {
                synchronized (state) { state.remove("toolsRun"); }
                publish(c);
                throw e;
            }
            return out.put("ok", true).put("queued", job.state.equals("queued"));
        } catch (Exception e) { try { return out.put("ok", false).put("why", String.valueOf(e.getMessage())); } catch (Exception x) { return out; } }
    }

    static String haveOf(String text) {
        StringBuilder b = new StringBuilder("|");
        for (String l : text.split("\n")) if (l.startsWith("HAVE ")) b.append(l.substring(5).trim()).append('|');
        return b.toString();
    }

    /** which models are on the phone, read from Termux's ~/models (self-heal: a deleted model shows as not installed) */
    static void look(Context c) throws Exception {
        String text = job(c, "setup-look-", "for f in \"$HOME\"/models/*.gguf; do [ -f \"$f\" ] && echo \"HAVE $(basename \"$f\")\"; done; echo LOOK_DONE", 45_000);
        if (text.contains("LOOK_DONE")) prefs(c).edit().putString("have", haveOf(text)).apply();
        synchronized (state) { state.put("presets", presetsJson(c)); }
        publish(c);
    }

    /** the presets: on the phone or not (read from Termux's files by the last setup run), and whether we asked */
    static JSONArray presetsJson(Context c) throws Exception {
        JSONArray out = new JSONArray(); String have = prefs(c).getString("have", "");
        JSONArray a = manifest(c).optJSONArray("presets");
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) {
            JSONObject p = a.getJSONObject(i), whole = p.optJSONObject("whole");
            String w = whole == null ? "" : whole.optString("name"); int q = w.indexOf("-Q"); String base = q < 0 ? w : w.substring(0, q);
            boolean all = !w.isEmpty() && have.contains("|" + w + "|");
            JSONArray ad = p.optJSONArray("adapters");
            if (ad != null) for (int j = 0; j < ad.length(); j++) if (!have.contains("|" + base + "." + ad.getString(j) + ".lora.gguf|")) all = false;
            long bytes = whole == null ? 0L : whole.optLong("size", 0L);
            JSONArray fs = p.optJSONArray("files");
            if (fs != null && fs.length() > 0) {
                bytes = 0L;
                for (int j = 0; j < fs.length(); j++) { JSONObject f = fs.optJSONObject(j); if (f != null) bytes += f.optLong("size", 0L); }
            }
            boolean pinned = whole != null && !whole.optString("sha").isEmpty();
            out.put(new JSONObject().put("id", p.optString("id")).put("title", p.optString("title")).put("about", p.optString("about"))
                .put("installed", all).put("asked", prefs(c).getBoolean("asked:" + p.optString("id"), false)).put("available", pinned)
                .put("gb", Math.round(bytes / 1e8) / 10.0)
                .put("busy", p.optString("id").equals(prefs(c).getString("busyPreset", ""))));
        }
        return out;
    }

    /** the one question, answered: yes downloads now; no is never asked again (Settings › Presets keeps the Download) */
    public static void answer(final Context c, final String preset, boolean yes) {
        prefs(c).edit().putBoolean("asked:" + preset, true).apply();
        if (yes) { prefs(c).edit().putString("busyPreset", preset).apply(); packages.submit("preset-" + preset, "Installing preset", () -> {
            try { termuxSetup(c, preset); packages.finished(packages.active(), true, "done"); }
            catch (Exception e) { android.util.Log.w("MeridianSetup", "preset", e); packages.finished(packages.active(), false, e.getMessage()); }
            finally { prefs(c).edit().remove("busyPreset").apply(); }   /* however it ended: a preset never stays "installing" */
        }); }
        else { synchronized (state) { try { state.put("presets", presetsJson(c)); } catch (Exception ignored) { } } publish(c); }
    }

    /** Termux's part: hands Termux Core's bundle over a one-off loopback channel, then runs the setup script as a job */
    static void termuxSetup(Context c, String preset) throws Exception {
        JSONObject m = manifest(c);
        JSONArray emb = m.optJSONArray("embedding");
        boolean unpinned = emb == null; if (emb != null) for (int i = 0; i < emb.length(); i++) if (emb.getJSONObject(i).optString("sha").isEmpty()) unpinned = true;
        if (unpinned) { set(c, "termuxsetup", "needs", "waiting for the models' release (the 0.6B embedding model is not published yet)", null); return; }
        int ep = Ports.model("embedding"), sp = Ports.model("search"), rp = Ports.model("rerank");
        if (ep < 1 || sp < 1 || rp < 1) { set(c, "termuxsetup", "needs", "the port table has no embedding server, reranker or search index", null); return; }
        String release = m.optString("release");
        JSONArray e2 = new JSONArray();
        for (int i = 0; i < emb.length(); i++) { JSONObject f = emb.getJSONObject(i); e2.put(new JSONObject().put("name", f.optString("name")).put("url", f.optString("url", release + f.optString("name"))).put("sha", f.optString("sha")).put("size", f.optLong("size"))); }
        JSONObject man = new JSONObject().put("embedding", e2).put("bundle", bundle(c));
        JSONArray ps = m.optJSONArray("presets");
        if (preset != null && ps != null) for (int i = 0; i < ps.length(); i++) {
            JSONObject p = ps.getJSONObject(i); if (!preset.equals(p.optString("id"))) continue;
            man.put("whole", p.optJSONObject("whole"));
            JSONArray big = new JSONArray(), fs = p.optJSONArray("files");
            if (fs != null) for (int j = 0; j < fs.length(); j++) { JSONObject f = new JSONObject(fs.getJSONObject(j).toString()); big.put(f.put("url", f.optString("url", release + f.optString("name")))); }
            man.put("big", big);
        }
        final byte[] bundle;
        try (InputStream in = c.getAssets().open("termux/meridian-termux.tgz")) { ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[1 << 16]; for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n); bundle = b.toByteArray(); }
        String script = resource(c, "meridian-setup.sh");
        if (script == null) { set(c, "termuxsetup", "failed", "Core's setup script is missing from this build", null); return; }
        String want = Inventory.want(m.toString(), bundle(c), recipes(c), engines(c)) + sealLine(c);
        final ServerSocket ss = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1")); ss.setSoTimeout(15 * 60 * 1000);
        byte[] tb = new byte[16]; new SecureRandom().nextBytes(tb);
        StringBuilder th = new StringBuilder(); for (byte b : tb) th.append(String.format("%02x", b));
        final String tok = th.toString();
        /* the bundle goes to the job's own connection only (the token), once */
        new Thread(() -> {
            try {
                for (int k = 0; k < 3; k++) try (Socket so = ss.accept()) {
                    so.setSoTimeout(30_000);
                    StringBuilder line = new StringBuilder(); InputStream in = so.getInputStream();
                    for (int ch; (ch = in.read()) >= 0 && ch != '\n' && line.length() < 64; ) line.append((char) ch);
                    if (tok.equals(line.toString())) { OutputStream o = so.getOutputStream(); o.write(bundle); o.flush(); return; }
                }
            } catch (Throwable ignored) {
            } finally { try { ss.close(); } catch (Exception ignored) { } }
        }, "meridian-setup-bundle").start();
        String full = "export EP=" + ep + " SP=" + sp + " RP=" + rp + "\n"
            + "M=\"$HOME/.meridian\"; mkdir -p \"$M\"; B=\"$M/bundle.tgz\"\n"
            + "exec 3<>/dev/tcp/127.0.0.1/" + ss.getLocalPort() + " && printf '%s\\n' " + tok + " >&3 && cat <&3 > \"$B\"; exec 3<&-\n"
            + "[ -s \"$B\" ] || { echo 'FAILED Core could not hand Termux its files'; exit 1; }\n"
            + "cat > \"$M/manifest.json\" <<'MERIDIAN_MANIFEST'\n" + man + "\nMERIDIAN_MANIFEST\n"
            + "cat > \"$M/want\" <<'MERIDIAN_WANT'\n" + want + "MERIDIAN_WANT\n"
            + "export MERIDIAN_WANT=\"$M/want\"\n"
            + "set -- \"$B\" \"$M/manifest.json\" " + (preset != null ? "big" : "") + "\n" + script
            + "\n# what is on the phone (Core reads presets as installed from this)\nfor f in \"$HOME\"/models/*.gguf; do [ -f \"$f\" ] && echo \"HAVE $(basename \"$f\")\"; done\n";
        String id = "setup-" + System.currentTimeMillis();
        if (preset == null) set(c, "termuxsetup", "running", "starting in Termux", null);
        start(c, id, full, true, meridian.core.work.TermuxJobClass.Kind.DOWNLOAD);
        /* follow it: the script's STEP / PROGRESS lines become the page's progress */
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < 6 * 3600_000L) {
            Thread.sleep(1500);
            JSONObject d = work(c, id); if (d == null) continue;
            String text = d.optString("text"); String[] lines = text.split("\n");
            String stepLine = null, failed = null, counted = null; Double prog = null;
            String seal = Inventory.seal(text); if (!seal.isEmpty() && !seal.equals(prefs(c).getString("seal", ""))) prefs(c).edit().putString("seal", seal).apply();
            for (String l : lines) {
                if (l.startsWith("STEP ")) stepLine = l.substring(5);
                if (l.startsWith("FAILED ")) failed = l.substring(7);
                if (l.startsWith("PROGRESS ")) {
                    String[] p = l.split(" ");
                    try { double of = Double.parseDouble(p[2]); prog = of > 0 ? Double.parseDouble(p[1]) / of : null; counted = p[1] + " / " + p[2]; } catch (Exception ignored) { }
                }
            }
            String detail = stepLine;
            if (counted != null) detail = (stepLine == null ? "Working" : stepLine) + " - " + counted;
            if (preset == null) set(c, "termuxsetup", "running", detail, prog);
            else { synchronized (state) { state.put("presetRun", new JSONObject().put("id", preset).put("detail", detail == null ? "" : detail).put("progress", prog == null ? JSONObject.NULL : prog)); } publish(c); }
            if ("running".equals(d.optString("state"))) continue;
            boolean ok = text.contains("SETUP_DONE"); String have = haveOf(text);
            if (ok || have.length() > 1) prefs(c).edit().putString("have", have).apply();   /* it stopped before it looked: what is known stands */
            if (preset == null) {
                String owed = ok ? Inventory.notBuilt(text) : "";
                if (!owed.isEmpty()) set(c, "termuxsetup", "failed", owed, null);
                else if (ok) { prefs(c).edit().putInt("termuxSetupVersion", VERSION).apply(); set(c, "termuxsetup", "done"); goOn(c); }
                else set(c, "termuxsetup", "failed", failed != null ? failed : !d.optString("err").isEmpty() ? d.optString("err") : "Termux stopped before the end. Run setup goes on where it stopped", null);
            }
            synchronized (state) { state.put("presets", presetsJson(c)); state.remove("presetRun"); if (preset != null && !ok) state.put("presetError", failed == null ? "stopped" : failed); }
            publish(c); return;
        }
        synchronized (state) { state.remove("presetRun"); }
        if (preset == null) set(c, "termuxsetup", "failed", "Termux did not finish in 6 hours; Continue goes on where it stopped", null);
        throw new IllegalStateException("Termux did not finish in 6 hours");
    }

    /** First-install diagnostics: install the bundled, bounded collector in Termux and export a local report. */
    public static JSONObject diagnostics(Context c) {
        try {
            String body = resource(c, "meridian-diagnostics.sh");
            if (body == null || body.isEmpty()) return new JSONObject().put("ok", false).put("why", "Core diagnostics asset is missing");
            String encoded = android.util.Base64.encodeToString(body.getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP);
            String script = "mkdir -p \"$HOME/.meridian/bin\" && printf %s '" + encoded + "' | base64 -d > \"$HOME/.meridian/bin/meridian-diagnostics.sh\" && chmod 700 \"$HOME/.meridian/bin/meridian-diagnostics.sh\" && bash \"$HOME/.meridian/bin/meridian-diagnostics.sh\"";
            JSONObject result = jobDoc(c, "diagnostics-", script, 120_000, true);
            boolean ok = result != null && result.optInt("exit", result.optInt("code", -1)) == 0;
            return new JSONObject().put("ok", ok).put("exit", result == null ? -1 : result.optInt("exit", result.optInt("code", -1)))
                .put("text", result == null ? "" : result.optString("text")).put("err", result == null ? "Termux did not return a result" : result.optString("err"));
        } catch (Throwable t) {
            try { return new JSONObject().put("ok", false).put("why", t.getClass().getSimpleName() + ": " + String.valueOf(t.getMessage())); }
            catch (Exception ignored) { return new JSONObject(); }
        }
    }

    /** automatic repair's "termuxagain": Termux's part runs again (reinstalls what is missing; models already checked are kept) */
    public static void redoTermux(Context c) { prefs(c).edit().remove("termuxSetupVersion").apply(); tick(c, false); }

    /** what the page shows (Core data setup/state is the same). gate is the one Termux step still missing, or absent. */
    /** the facts on the Board each step stands for; a step is done when all are ok */
    static final String[][] STEP_FACTS = {
        { "aurora", "voice/aurora:ears", "voice/aurora:voice", "voice/aurora:wake" },
        { "termux", "update/setup:termux", "update/setup:permission" } };

    /** a step as the Board sees it now: done, waiting (something it stands for is not there), or null (the Board cannot say) */
    static String fromBoard(Context c, String step) {
        try {
            for (String[] sf : STEP_FACTS) {
                if (!sf[0].equals(step)) continue;
                boolean all = true;
                for (int i = 1; i < sf.length; i++) {
                    String owner = sf[i].substring(0, sf[i].indexOf(':'));
                    meridian.checks.pulse.Fact f = null;
                    for (meridian.checks.pulse.Fact x : com.meridian.core.pulse.CoreBoard.of(c, owner)) if (x.id.equals(sf[i])) f = x;
                    if (f == null || f.state == meridian.checks.pulse.Fact.State.UNKNOWN) return null;
                    all &= f.state == meridian.checks.pulse.Fact.State.OK;
                }
                return all ? "done" : "waiting";
            }
            if ("termuxsetup".equals(step)) {
                List<meridian.checks.pulse.Fact> fs = com.meridian.core.pulse.CoreBoard.of(c, "update/setup");
                boolean seen = false, all = true;
                for (meridian.checks.pulse.Fact f : fs) {
                    if (f.id.equals("update/setup:inventory")) { if (f.state != meridian.checks.pulse.Fact.State.OK) return null; seen = true; continue; }
                    String part = f.part();
                    if (part.equals("termux") || part.equals("termux-api") || part.equals("permission") || part.equals("external") || part.equals("check") || part.equals(Inventory.RUNS.replace(':', '.'))) continue;
                    all &= f.state == meridian.checks.pulse.Fact.State.OK;
                }
                return seen ? (all ? "done" : "waiting") : null;
            }
        } catch (Throwable e) { android.util.Log.w("MeridianSetup", "the Board was not read", e); }
        return null;
    }

    public static JSONObject stateJson(Context c) {
        synchronized (state) {
            try {
                for (String[] s : STEPS) step(s[0]);
                if (!running) for (String[] s : STEPS) {   /* the Board says what is there now; the steps only remember the run */
                    String seen = fromBoard(c, s[0]);
                    JSONObject st = step(s[0]);
                    if ("done".equals(seen)) st.put("state", "done").put("detail", JSONObject.NULL).put("progress", JSONObject.NULL);
                    else if ("waiting".equals(seen) && "done".equals(st.optString("state"))) st.put("state", "waiting");
                }
                state.put("presets", presetsJson(c));
                JSONObject o = new JSONObject(state.toString());
                if (!o.has("ready")) o.put("ready", prefs(c).getInt("termuxSetupVersion", -1) == VERSION);
                SelfCheck.TermuxStep g = SelfCheck.termuxStep(has(c, "com.termux"), has(c, "com.termux.api"), permitted(c), externalApps(c), linkLine(c));
                if (g == null) o.remove("gate");
                else {
                    o.put("ready", false);
                    o.put("gate", new JSONObject().put("id", g.id).put("title", g.title).put("words", g.words)
                        .put("copy", g.copy == null ? JSONObject.NULL : g.copy)
                        .put("link", g.link == null ? JSONObject.NULL : g.link).put("linkName", g.linkName == null ? JSONObject.NULL : g.linkName)
                        .put("link2", g.link2 == null ? JSONObject.NULL : g.link2).put("link2Name", g.link2Name == null ? JSONObject.NULL : g.link2Name));
                }
                return o;
            }
            catch (Exception e) { return new JSONObject(); }
        }
    }
}
