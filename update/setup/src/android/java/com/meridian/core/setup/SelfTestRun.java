// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.setup;

import android.content.Context;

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
 * Self-Test on the phone (docs/audit/SELFTEST-RECON.md): SelfTest's whole-family scenario, Quick or Full, with the phone as
 * its Device.
 * - Core's own checks (CLAUDE2-TASKS-8) answer from Core's Java: its services, the Governor, the model ports (started and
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
 */
public final class SelfTestRun {
    private SelfTestRun() { }

    static final String CORE = "com.meridian.core";
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static volatile SelfTest.Size currentSize = null;
    private static volatile String currentScope = "";
    private static volatile long startedAt = 0L;
    static final String DOWNLOAD_PATTERN = "Download/Meridian/selftest-<time>.txt";

    public static boolean running() { return RUNNING.get(); }

    /** start one run on its own thread; false when one is already running or scope is invalid */
    public static boolean start(Context context) { return start(context, SelfTest.Size.QUICK, null); }
    public static boolean start(Context context, final SelfTest.Size size) { return start(context, size, null); }
    public static boolean start(Context context, final SelfTest.Size size, final String scope) {
        if (!SelfTest.isValidScope(scope)) return false;
        final Context c = context.getApplicationContext();
        final SelfTest.Size actual = size == null ? SelfTest.Size.QUICK : size;
        final String actualScope = scope == null ? "" : scope.trim();
        if (!RUNNING.compareAndSet(false, true)) return false;
        currentSize = actual;
        currentScope = actualScope;
        startedAt = System.currentTimeMillis();
        Thread t = new Thread(() -> {
            String[] why = new String[1];
            long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "selftest:" + actual.name().toLowerCase(java.util.Locale.ROOT),
                meridian.hardware.memoryguard.Governor.Rank.BUILD,
                meridian.hardware.memoryguard.Governor.Need.of(128, 1), false, 0L, why);
            if (lease == 0L) {
                android.util.Log.w("selftest", "Governor held back self-test: " + why[0]);
                currentSize = null; currentScope = ""; startedAt = 0L; RUNNING.set(false);
                return;
            }
            try { run(c, actual, actualScope); }
            catch (Throwable e) { android.util.Log.w("selftest", "the run threw", e); }
            finally { com.meridian.core.mem.CoreGovernor.release(c, lease); currentSize = null; currentScope = ""; startedAt = 0L; RUNNING.set(false); }
        }, "meridian-selftest");
        try {
            t.start();
        } catch (Throwable e) {
            currentSize = null; currentScope = ""; startedAt = 0L; RUNNING.set(false);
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
            public void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
            public SelfTest.Answer hook(String app, String check, String arg, long waitMs) {
                try { return CoreChecks.hook(c, app, check, arg, waitMs); }
                catch (Throwable e) { return new SelfTest.Answer(1, "", e.getClass().getSimpleName() + ": " + e.getMessage()); }
            }
            public SelfTest.Answer core(String what, String... a) {
                try { return CoreChecks.answer(c, what, a); }
                catch (Throwable e) { return new SelfTest.Answer(1, "", e.getClass().getSimpleName() + ": " + e.getMessage()); }
            }
        };
        SelfTest.Sink sink = new SelfTest.Sink() {
            public void step(long t, String step, SelfTest.Verdict v, String detail) {
                rec.event(t, step, v.name(), detail);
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
    }

    /** structured state for Core's page bridge: whether a run is going, where the report is saved, and the last result */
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
               .put("summary", summary);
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
            JSONObject body = new JSONObject().put("max_tokens", 160).put("temperature", 0)
                .put("messages", new JSONArray().put(new JSONObject().put("role", "user").put("content", q)));
            h = (HttpURLConnection) new URL("http://127.0.0.1:8080/v1/chat/completions").openConnection();
            h.setConnectTimeout(3000); h.setReadTimeout(60000); h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (h.getResponseCode() != 200) return "";
            java.io.ByteArrayOutputStream got = new java.io.ByteArrayOutputStream();   /* InputStream.readAllBytes is API 33; Core runs from 26 */
            try (InputStream in = h.getInputStream()) { byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0 && got.size() < 1 << 20) got.write(b, 0, n); }
            JSONObject j = new JSONObject(new String(got.toByteArray(), StandardCharsets.UTF_8));
            String text = j.getJSONArray("choices").getJSONObject(0).getJSONObject("message").optString("content", "");
            return text.replaceAll("(?s)<think>.*?</think>", "").trim();
        } catch (Exception e) {
            return "";
        } finally { if (h != null) h.disconnect(); }
    }
}
