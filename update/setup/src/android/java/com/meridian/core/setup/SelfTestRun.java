// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.setup;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.elevation.Elevation;
import com.meridian.core.elevation.ElevationResult;
import com.meridian.core.ledger.CoreJournal;
import com.meridian.core.work.CorePorts;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.atomic.AtomicBoolean;

import meridian.update.setup.SelfTest;
import meridian.update.setup.SetupRecord;

/**
 * Self-Test on the phone (docs/history/reviews/SELFTEST-RECON.md): SelfTest's whole-family scenario, Quick or Full, with the phone as
 * its Device.
 * - Core's own checks answer from Core's Java: its services, the Governor, the model ports (started and
 *   stopped only through Core's wake job and engine/stop-port), the embedding port, a test card in Core's data, setup's
 *   inventory in Termux.
 * - It taps and reads through Core's helper, Core-only qa.* entries and app.launch (phone/elevation), as Core.
 * - Port state and the chat model come from Core's own records (core/work CorePorts).
 * - It runs on its own thread in Core's process. Core's page pauses its timers while another app is in front, so the
 *   run cannot live in the page.
 * Each step is kept as it ends:
 * - in files/selftest/record.log (SetupRecord), so a run Core's death cuts short is known as interrupted;
 * - as one line of kind "selftest" in Core's journal, which the Deck's Flight recorder shows.
 * The report goes to files/selftest/report.txt and to Download/Meridian/selftest-<time>.txt.
 * Started from Core's own dialog only (CoreActivity, the Termux line in COMMANDS.md): an intent alone never taps.
 * The other apps follow a run through Core's data, namespace "selftest" (assurance.selftest, meridian-selftest.js):
 * - "state": this class writes it when a run starts, at every step, every BEAT_MS and at the end (words: the result as Aurora
 *   says it); a "running" state older than a few beats means Core stopped in the middle
 * - "stop": an app writes the run's startedAt there; this class stops that run, and no other
 * - "ask", "answer": an app's request to start and the owner's answer in Core's dialog (CoreActivity)
 */
public final class SelfTestRun {
    private SelfTestRun() { }

    static final String CORE = "com.meridian.core";
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static final AtomicBoolean STOP = new AtomicBoolean(false);
    /** peer/online's check of its gate, hung in by Core (that station builds on this one's users, so it cannot be named here) */
    public static volatile java.util.concurrent.Callable<String> gate;
    private static volatile Thread worker = null;
    private static volatile SelfTest.Size currentSize = null;
    private static volatile String currentScope = "";
    private static volatile String currentStep = "";
    private static volatile long startedAt = 0L;
    private static final String NOTIFY_CH = "meridian.selftest";
    private static final int NOTIFY_ID = 4108;
    static final String DOWNLOAD_PATTERN = "Download/Meridian/selftest-<time>.txt";

    public static boolean running() { return RUNNING.get(); }

    static final String NS = "selftest";
    static final long BEAT_MS = 5_000;
    private static final int[] COUNT = new int[SelfTest.Verdict.values().length];
    private static volatile int stepIndex = 0, stepTotal = 0;

    /** the run as the apps read it; result and words only when it ended */
    private static void tell(Context c, boolean on, String result, String words, String downloadPath) {
        try {
            SelfTest.Size sz = currentSize;
            JSONObject o = new JSONObject().put("running", on).put("startedAt", startedAt).put("size", sz == null ? "" : sz.name().toLowerCase(java.util.Locale.ROOT)).put("scope", currentScope)
                .put("step", currentStep).put("index", stepIndex).put("total", stepTotal).put("result", result).put("words", words).put("downloadPath", downloadPath).put("at", System.currentTimeMillis());
            synchronized (COUNT) { for (SelfTest.Verdict v : SelfTest.Verdict.values()) o.put(v.name().toLowerCase(java.util.Locale.ROOT), COUNT[v.ordinal()]); }
            FamilyDataProvider.write(c, NS, "state", o.toString());
        } catch (Exception e) { android.util.Log.w("selftest", "the run's state was not written", e); }
    }
    /** beats while the run goes on, and stops it when an app asks for that (Stop is felt at once: stop() interrupts the wait) */
    private static Thread listener(final Context c, final long run) {
        Thread t = new Thread(() -> {
            long beat = System.currentTimeMillis();
            while (RUNNING.get() && startedAt == run) {
                try { Thread.sleep(500); } catch (InterruptedException e) { return; }
                if (!RUNNING.get() || startedAt != run) return;
                if (!STOP.get() && String.valueOf(run).equals(FamilyDataProvider.read(c, NS, "stop"))) stop(c);
                if (System.currentTimeMillis() - beat >= BEAT_MS) { beat = System.currentTimeMillis(); tell(c, true, "", "", ""); }
            }
        }, "meridian-selftest-listen");
        t.setDaemon(true); t.start();
        return t;
    }
    /** an engine that did not answer its check is an entry in Health until it answers again (care/maintenance reads "engines.down") */
    private static void engine(Context c, String step, SelfTest.Verdict v, String detail) {
        if (!step.startsWith("engines.") || step.equals("engines.open") || step.equals("engines.parallel")) return;
        String ask = step.equals("engines.list") ? "assurance.selftest" : step.substring("engines.".length()), key = "core:" + step;
        try {
            if (v == SelfTest.Verdict.PASS) FamilyDataProvider.write(c, "engines.down", key, "{}");
            else if (v == SelfTest.Verdict.FAIL) FamilyDataProvider.write(c, "engines.down", key, new JSONObject().put("ask", ask).put("app", "core")
                .put("why", "Self-Test: " + (detail.length() > 200 ? detail.substring(0, 200) : detail)).put("at", System.currentTimeMillis()).put("n", 1).toString());
        } catch (Exception e) { android.util.Log.w("selftest", "the engine's record was not written", e); }
    }

    /** request mid-step stop, interrupt any sleep immediately, and let SelfTest undo in-progress changes */
    public static boolean stop(Context context) {
        boolean was = RUNNING.get();
        boolean again = STOP.getAndSet(true);
        Thread w = worker;
        if (w != null && !again) w.interrupt();   /* once: a second press must not break the clean-up that is running */
        if (context != null && was) notifyProgress(context.getApplicationContext(), "Stopping and cleaning up…", 0, 0);
        return was;
    }

    /** start one run on its own thread; false when one is already running or scope is invalid */
    public static boolean start(Context context) { return start(context, SelfTest.Size.QUICK, null); }
    public static boolean start(Context context, final SelfTest.Size size) { return start(context, size, null); }
    public static boolean start(Context context, final SelfTest.Size size, final String scope) {
        if (!SelfTest.isValidScope(scope)) return false;
        final Context c = context.getApplicationContext();
        final SelfTest.Size actual = size == null ? SelfTest.Size.QUICK : size;
        final String actualScope = scope == null ? "" : scope.trim();
        if (!RUNNING.compareAndSet(false, true)) return false;
        STOP.set(false);
        currentSize = actual;
        currentScope = actualScope;
        currentStep = "starting";
        startedAt = System.currentTimeMillis();
        synchronized (COUNT) { java.util.Arrays.fill(COUNT, 0); }
        stepIndex = 0; stepTotal = 0;
        notifyProgress(c, "Starting…", 0, 0);
        tell(c, true, "", "", "");
        Thread t = new Thread(() -> {
            String[] why = new String[1];
            long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "selftest:" + actual.name().toLowerCase(java.util.Locale.ROOT),
                meridian.hardware.memoryguard.Governor.Rank.BUILD,
                meridian.hardware.memoryguard.Governor.Need.of(128, 1), false, 0L, why);
            if (lease == 0L) {
                android.util.Log.w("selftest", "Governor held back self-test: " + why[0]);
                tell(c, false, "BLOCKED", "Self-Test did not start: Core's memory guard held it back" + (why[0] == null ? "." : ": " + why[0]), "");
                currentSize = null; currentScope = ""; currentStep = ""; startedAt = 0L; worker = null; STOP.set(false); RUNNING.set(false); cancelNotify(c);
                return;
            }
            listener(c, startedAt);
            try { run(c, actual, actualScope); }
            catch (Throwable e) { android.util.Log.w("selftest", "the run threw", e); tell(c, false, "BLOCKED", "Self-Test broke off: " + e.getClass().getSimpleName() + ". What it recorded is in Core, System, Self-Test.", ""); }
            finally { com.meridian.core.mem.CoreGovernor.release(c, lease); currentSize = null; currentScope = ""; currentStep = ""; startedAt = 0L; worker = null; STOP.set(false); RUNNING.set(false); cancelNotify(c); }
        }, "meridian-selftest");
        worker = t;
        try {
            t.start();
        } catch (Throwable e) {
            currentSize = null; currentScope = ""; currentStep = ""; startedAt = 0L; worker = null; STOP.set(false); RUNNING.set(false); cancelNotify(c);
            throw e;
        }
        return true;
    }

    static File dir(Context c) { File d = new File(c.getFilesDir(), "selftest"); d.mkdirs(); return d; }

    static void run(final Context c, final SelfTest.Size size) throws Exception { run(c, size, null); }

    static void run(final Context c, final SelfTest.Size size, final String scope) throws Exception {
        final File dir = dir(c);
        final SetupRecord rec = new SetupRecord(dir.toPath());
        final String header = SetupReporter.header(c);
        rec.begin(System.currentTimeMillis(), header);
        SelfTest.Device phone = new SelfTest.Device() {
            public boolean helper() { return Elevation.get(c).liveState() == Elevation.STATE_RUNNING; }
            public SelfTest.Answer op(String name, String... args) {
                ElevationResult r = Elevation.get(c).runOp(CORE, name, args);
                return new SelfTest.Answer(r.exitCode, r.stdout, r.stderr);
            }
            public String port(int port) {
                try {
                    JSONArray ps = new JSONObject(CorePorts.state(c)).optJSONArray("ports");
                    for (int i = 0; ps != null && i < ps.length(); i++) if (ps.getJSONObject(i).optInt("port") == port) return ps.getJSONObject(i).optString("health", "");
                } catch (Exception ignored) { }
                return "";
            }
            @Override public String homeApp() {
                android.content.pm.ResolveInfo r = c.getPackageManager().resolveActivity(new android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_HOME), android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
                return r == null || r.activityInfo == null ? "" : r.activityInfo.packageName;
            }
            public String chatModel() {
                try {
                    JSONObject m = new JSONObject(CorePorts.models(c));
                    JSONObject p = m.optJSONObject("presets");
                    String want = p == null || p.optJSONObject("8080") == null ? "" : p.optJSONObject("8080").optString("model", "");
                    if (want.isEmpty()) return "";
                    JSONArray files = m.optJSONArray("files");
                    for (int i = 0; files != null && i < files.length(); i++) if (want.equals(files.getJSONObject(i).optString("name"))) return want;
                } catch (Exception ignored) { }
                return "";
            }
            public long now() { return System.currentTimeMillis(); }
            public boolean stopped() { return STOP.get() || Thread.currentThread().isInterrupted(); }
            public void sleep(long ms) { if (STOP.get()) return; try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
            public SelfTest.Answer hook(String app, String check, String arg, long waitMs) {
                try { return "core".equals(app) ? askPage(check, arg, waitMs) : CoreChecks.hook(c, app, check, arg, waitMs); }
                catch (Throwable e) { return new SelfTest.Answer(1, "", e.getClass().getSimpleName() + ": " + e.getMessage()); }
            }
            public SelfTest.Answer core(String what, String... a) {
                try { return CoreChecks.answer(c, what, a); }
                catch (Throwable e) { return new SelfTest.Answer(1, "", e.getClass().getSimpleName() + ": " + e.getMessage()); }
            }
        };
        SelfTest.Sink sink = new SelfTest.Sink() {
            @Override public void starting(long t, String step, int index, int total) {
                currentStep = step; stepIndex = index; stepTotal = total;
                tell(c, true, "", "", "");
                notifyProgress(c, step, index, total);
            }
            public void step(long t, String step, SelfTest.Verdict v, String detail) {
                rec.event(t, step, v.name(), detail);
                synchronized (COUNT) { COUNT[v.ordinal()]++; }
                engine(c, step, v, detail);
                try { CoreJournal.write(c, "selftest", step, "", v.name(), detail, ""); } catch (Throwable ignored) { }
            }
            public void evidence(long t, String step, String what, String text) {
                rec.note(t, step + " · " + what + ": " + (text.length() > 1500 ? text.substring(text.length() - 1500) : text));
            }
        };
        SelfTest st = new SelfTest(phone, sink, (step, expect, dump, log) -> suggest(phone, step, expect, dump, log));
        String report = st.run(size, scope, header);
        for (String line : st.summary().split("\n")) try { CoreJournal.write(c, "selftest", "summary", "", "", line, ""); } catch (Throwable ignored) { }
        String v = SelfTest.verdictOf(report), overall = v.isEmpty() ? "BLOCKED" : v;
        rec.event(System.currentTimeMillis(), SelfTest.END, overall, "");
        try (OutputStream o = new FileOutputStream(new File(dir, "report.txt"))) { o.write(report.getBytes(StandardCharsets.UTF_8)); }
        String exportName = "selftest-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmm", java.util.Locale.ROOT).format(new java.util.Date()) + ".txt";
        SetupReporter.exportToDownloads(c, exportName, report);
        try (OutputStream o = new FileOutputStream(new File(dir, "export-path.txt"))) { o.write(("Download/Meridian/" + exportName).getBytes(StandardCharsets.UTF_8)); }
        catch (Exception ignored) { }
        tell(c, false, overall, st.words(), "Download/Meridian/" + exportName);
    }

    /** structured state for Core's page bridge: whether a run is going, where the report is saved, and the last result */
    /* Core's own page has no bus: Self-Test's question waits here until the page fetches it (the bridge's selftest.page, every
       few seconds while it is in front), and the page's answer comes back the same way */
    private static volatile JSONObject pageAsk, pageSaid;
    /** the page: with an id its answer, without one what is asked ("null": nothing) */
    public static String page(JSONObject a) {
        if (a != null && !a.optString("id").isEmpty()) { pageSaid = a; return "{\"ok\":true}"; }
        JSONObject q = pageAsk; return q == null || !running() ? "null" : q.toString();
    }
    /** one check of Core's own page, answered as an app's page answers over the bus */
    static SelfTest.Answer askPage(String check, String arg, long waitMs) throws Exception {
        String id = "st-" + System.currentTimeMillis(); long t0 = System.currentTimeMillis();
        pageSaid = null; pageAsk = new JSONObject().put("id", id).put("check", check).put("arg", arg == null ? "" : arg);
        try {
            while (System.currentTimeMillis() - t0 < waitMs) {
                Thread.sleep(400);
                JSONObject s = pageSaid;
                if (s != null && id.equals(s.optString("id")))
                    return CoreChecks.ok("OK=" + (s.optBoolean("ok") ? 1 : 0) + "\nBLOCKED=0\nSAID=" + CoreChecks.one(s.optString("said")) + "\nMS=" + (System.currentTimeMillis() - t0) + "\n");
            }
            return new SelfTest.Answer(1, "", "no answer from Core's page");
        } finally { pageAsk = null; }
    }

    public static JSONObject state(Context c) {
        JSONObject out = new JSONObject();
        File dir = dir(c), report = new File(dir, "report.txt"), record = new File(dir, "record.log"), exportRef = new File(dir, "export-path.txt");
        boolean isRunning = running();
        SelfTest.Size sz = currentSize;
        String sc = currentScope;
        String downloadPath = DOWNLOAD_PATTERN;
        try {
            if (exportRef.exists()) {
                String saved = new String(Files.readAllBytes(exportRef.toPath()), StandardCharsets.UTF_8).trim();
                if (!saved.isEmpty()) downloadPath = saved;
            }
        } catch (Exception ignored) { }
        boolean interrupted = false;
        String result = "", summary = "";
        try {
            if (!isRunning && record.exists() && SelfTest.interrupted(Files.readAllLines(record.toPath(), StandardCharsets.UTF_8))) {
                interrupted = true;
                result = "INTERRUPTED";
            }
            if (!isRunning) {
                String text = last(c);
                if (!text.isEmpty()) {
                    if (result.isEmpty()) result = SelfTest.verdictOf(text);
                    summary = text.length() > 2400 ? text.substring(0, 2400) + "\n…" : text;
                }
            }
        } catch (Exception ignored) { }
        try {
            out.put("ok", true)
               .put("running", isRunning)
               .put("size", isRunning && sz != null ? sz.name().toLowerCase(java.util.Locale.ROOT) : "")
               .put("scope", isRunning && sc != null ? sc : "")
               .put("startedAt", isRunning ? startedAt : 0L)
               .put("reportPath", report.getAbsolutePath())
               .put("downloadPath", downloadPath)
               .put("hasReport", report.exists())
               .put("interrupted", interrupted)
               .put("result", result)
               .put("reportAt", report.exists() ? report.lastModified() : 0L)
               .put("summary", summary)
               .put("step", isRunning ? currentStep : "").put("index", isRunning ? stepIndex : 0).put("total", isRunning ? stepTotal : 0);
            if (!isRunning) { String told = FamilyDataProvider.read(c, NS, "state"); if (told != null && !told.isEmpty()) out.put("words", interrupted ? "" : new JSONObject(told).optString("words")); }
        } catch (Exception ignored) { }
        return out;
    }

    /** the last run's report; a run Core did not finish is said to be interrupted, with what it recorded */
    public static String last(Context c) {
        File dir = dir(c), report = new File(dir, "report.txt"), record = new File(dir, "record.log");
        try {
            if (record.exists() && SelfTest.interrupted(Files.readAllLines(record.toPath(), StandardCharsets.UTF_8)) && !running())
                return "The last self-test was interrupted (Core stopped in the middle of it). What it recorded:\n\n" + new SetupRecord(dir.toPath()).report();
            if (report.exists()) return new String(Files.readAllBytes(report.toPath()), StandardCharsets.UTF_8);
        } catch (Exception ignored) { }
        return "";
    }

    /** after a FAIL only: Core's chat model is asked why, in one or two sentences; nothing when 8080 is not up */
    static String suggest(SelfTest.Device phone, String step, String expect, String dump, String log) {
        if (!"UP".equals(phone.port(8080))) return "";
        HttpURLConnection h = null;
        try {
            String q = "A self-test step of an Android app failed. Step: " + step + ". Expected: " + expect + ".\nThe app's last log lines:\n"
                + log + "\nThe screen's accessibility dump (end):\n" + dump + "\nIn one or two sentences, the most likely reason. Say if you are unsure.";
            JSONObject body = new JSONObject().put("max_tokens", 160).put("temperature", 0).put("chat_template_kwargs", new JSONObject().put("enable_thinking", false))
                .put("messages", new JSONArray().put(new JSONObject().put("role", "user").put("content", q)));
            h = (HttpURLConnection) new URL("http://127.0.0.1:8080/v1/chat/completions").openConnection();
            h.setConnectTimeout(3000); h.setReadTimeout(60000); h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (h.getResponseCode() != 200) return "";
            java.io.ByteArrayOutputStream got = new java.io.ByteArrayOutputStream();   /* InputStream.readAllBytes is API 33; Core runs from 26 */
            try (InputStream in = h.getInputStream()) { byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0 && got.size() < 1 << 20) got.write(b, 0, n); }
            JSONObject j = new JSONObject(new String(got.toByteArray(), StandardCharsets.UTF_8));
            String text = j.getJSONArray("choices").getJSONObject(0).getJSONObject("message").optString("content", "");
            return text.replaceAll("(?s)<think>.*?(</think>|$)", "").trim();
        } catch (Exception e) {
            return "";
        } finally { if (h != null) h.disconnect(); }
    }

    private static void notifyProgress(Context c, String step, int index, int total) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(NOTIFY_CH, "Self-Test", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("Live Self-Test step progress and one-tap Stop");
                nm.createNotificationChannel(ch);
            }
            Intent stopIntent = new Intent(c, SelfTestStopReceiver.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent stopPi = PendingIntent.getBroadcast(c, NOTIFY_ID, stopIntent, flags);
            String title = index > 0 && total > 0 ? "Self-Test · " + index + "/" + total : "Self-Test running";
            String text = (step == null || step.isEmpty() ? "Running…" : step) + " — tap Stop to abort and clean up";
            int icon = c.getApplicationInfo() != null && c.getApplicationInfo().icon != 0
                ? c.getApplicationInfo().icon : android.R.drawable.ic_dialog_info;
            Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, NOTIFY_CH)
                : new Notification.Builder(c);
            b.setSmallIcon(icon)
                .setContentTitle(title)
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi);
            nm.notify(NOTIFY_ID, b.build());
        } catch (Throwable ignored) { }
    }

    private static void cancelNotify(Context c) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIFY_ID);
        } catch (Throwable ignored) { }
    }
}
