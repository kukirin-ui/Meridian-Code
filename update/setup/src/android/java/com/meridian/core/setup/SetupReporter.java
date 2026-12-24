package com.meridian.core.setup;

import android.app.ActivityManager;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

import meridian.update.setup.Inventory;
import meridian.update.setup.SetupRecord;

/**
 * The setup's recorder on the phone (SetupRecord in Core's files, setup/record.log): every step change, every Termux
 * job's end and every error of MeridianSetup, as it happens. A run opens with the first change after the last one
 * ended (a tick that finds everything as it was opens nothing); when every step has reached an end, the report is
 * written to Core's files (setup/report.txt), to Core data setup/report (for the pages), and on Android 10 and newer
 * to Download/Meridian/setup-report-<when>.txt (the same file is rewritten when that run changes again), so it is
 * there to read or send even after Termux was wiped. Nothing in it leaves the phone by itself.
 */
public final class SetupReporter {
    private SetupReporter() { }
    private static SetupRecord rec;
    private static boolean open;
    private static long runStart;
    private static final Map<String, String> now = new LinkedHashMap<>();

    static synchronized SetupRecord rec(Context c) {
        if (rec == null) rec = new SetupRecord(new File(c.getFilesDir(), "setup").toPath());
        return rec;
    }

    static String header(Context c) {
        StringBuilder b = new StringBuilder();
        b.append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(" · Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append(')');
        if (Build.SUPPORTED_ABIS.length > 0) b.append(" · ").append(Build.SUPPORTED_ABIS[0]);
        try { ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo(); c.getSystemService(ActivityManager.class).getMemoryInfo(m); b.append(" · ").append(Math.round(m.totalMem / 1e9)).append(" GB RAM"); } catch (Throwable ignored) { }
        try { b.append(" · Core ").append(c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName); } catch (Throwable ignored) { }
        try { b.append(" · Termux ").append(c.getPackageManager().getPackageInfo("com.termux", 0).versionName); } catch (Throwable t) { b.append(" · Termux not installed"); }
        return b.toString();
    }

    /** a step changed (MeridianSetup.set) */
    static synchronized void step(Context c, String id, String state, String detail) {
        try {
            String key = state + "\u0000" + (detail == null ? "" : detail);
            if (!open && key.equals(settled(c).optString(id, null))) return;   /* as it was when the last run ended */
            long t = System.currentTimeMillis();
            if (!open) { open = true; runStart = t; now.clear(); rec(c).begin(t, header(c)); }
            now.put(id, state);
            rec(c).event(t, id, state, detail);
            if (SetupRecord.finished(steps(c))) finish(c);
        } catch (Throwable ignored) { }
    }
    static void job(Context c, String id, JSONObject d, long waitMs) {
        try {
            if (d == null || d.length() == 0) rec(c).note(System.currentTimeMillis(), "Termux job " + id + " gave no answer in " + (waitMs / 1000) + " s");
            else rec(c).job(System.currentTimeMillis(), id, d.optInt("exit", d.optInt("code", -1)), meridian.core.secrets.SecretScan.mask(d.optString("text")), meridian.core.secrets.SecretScan.mask(d.optString("err")));
        } catch (Throwable ignored) { }
    }
    static void note(Context c, String text) { try { rec(c).note(System.currentTimeMillis(), text); } catch (Throwable ignored) { } }

    /** every step's state as the setup has it now (the steps not reached yet count as not ended) */
    static Map<String, String> steps(Context c) {
        Map<String, String> m = new LinkedHashMap<>();
        for (String[] s : MeridianSetup.STEPS) m.put(s[0], "waiting");
        synchronized (MeridianSetup.state) {
            org.json.JSONArray a = MeridianSetup.state.optJSONArray("steps");
            if (a != null) for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null) m.put(o.optString("id"), o.optString("state")); }
        }
        return m;
    }
    static JSONObject settled(Context c) {
        try { return new JSONObject(MeridianSetup.prefs(c).getString("recordSettled", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void finish(Context c) {
        open = false;
        JSONObject s = new JSONObject();
        synchronized (MeridianSetup.state) {
            org.json.JSONArray a = MeridianSetup.state.optJSONArray("steps");
            if (a != null) for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i); if (o == null) continue;
                Object d = o.opt("detail");
                try { s.put(o.optString("id"), o.optString("state") + "\u0000" + (d == null || d == JSONObject.NULL ? "" : String.valueOf(d))); } catch (Exception ignored) { }
            }
        }
        MeridianSetup.prefs(c).edit().putString("recordSettled", s.toString()).apply();
        String text = rec(c).report();
        if (text.isEmpty()) return;
        text = text + ready(c);
        try (FileOutputStream o = new FileOutputStream(new File(new File(c.getFilesDir(), "setup"), "report.txt"))) { o.write(text.getBytes(StandardCharsets.UTF_8)); } catch (Throwable ignored) { }
        try { FamilyDataProvider.write(c, MeridianSetup.NS, "report", text); } catch (Throwable ignored) { }
        exportToDownloads(c, text);
    }

    /** what is on the phone when the run ends: Termux's newest inventory (every part setup installs, the Coder's optional
     *  tools) and which model ports answer now. Read, never guessed: a part Termux did not report is not listed.
     *  Freshness is explicit: if lastAt is from this run, it is current; otherwise the age or "unknown" is stated. */
    static String ready(Context c) {
        StringBuilder b = new StringBuilder("\n\nWHAT IS ON THE PHONE NOW\n");
        Inventory inv = MeridianSetup.last;
        long now = System.currentTimeMillis();
        if (inv == null) {
            b.append("Termux gave no inventory in this run. Current state could not be verified.\n");
        } else if (MeridianSetup.lastAt >= runStart) {
            b.append("Termux's inventory from this run:\n");
            try { b.append(inv.summary(Inventory.plain(MeridianSetup.resource(c, "packages.json")))); } catch (Throwable t) { b.append("(could not be read: ").append(t.getClass().getSimpleName()).append(")\n"); }
        } else {
            long age = (now - MeridianSetup.lastAt) / 1000;
            String ageText = MeridianSetup.lastAt == 0 ? "freshness unknown" : (age < 120 ? age + " s" : (age / 60) + " min") + " old";
            b.append("Termux did not answer in this run; the last known inventory (").append(ageText).append(") said:\n");
            try { b.append(inv.summary(Inventory.plain(MeridianSetup.resource(c, "packages.json")))); } catch (Throwable t) { b.append("(could not be read: ").append(t.getClass().getSimpleName()).append(")\n"); }
        }
        b.append("Model ports answering now:");
        for (int p = 8080; p <= 8086; p++) {
            boolean up = false;
            try (java.net.Socket s = new java.net.Socket()) { s.connect(new java.net.InetSocketAddress("127.0.0.1", p), 300); up = true; } catch (Throwable ignored) { }
            b.append(' ').append(p).append(up ? " up" : " down").append(p < 8086 ? "," : "\n");
        }
        b.append("(A port is down until Core starts it for a job: that is normal right after setup.)\n");
        return b.toString();
    }

    /** Download/Meridian/setup-report-<run start>.txt (Android 10+, no permission needed for Core's own file) */
    static void exportToDownloads(Context c, String text) {
        exportToDownloads(c, "setup-report-" + new SimpleDateFormat("yyyyMMdd-HHmm", Locale.ROOT).format(new Date(runStart)) + ".txt", text);
    }

    /** a report into Download/Meridian/<name> (Android 10+): the setup's report, Self-Test's (SelfTestRun) and the Knowledge
     *  page's export use this one copier; true when the file was written */
    public static boolean exportToDownloads(Context c, String name, String text) {
        if (Build.VERSION.SDK_INT < 29) return false;
        try {
            String was = MeridianSetup.prefs(c).getString("reportUri:" + name, null);
            Uri u = was == null ? null : Uri.parse(was);
            if (u == null) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Meridian");
                u = c.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) return false;
                MeridianSetup.prefs(c).edit().putString("reportUri:" + name, u.toString()).apply();
            }
            try (OutputStream o = c.getContentResolver().openOutputStream(u, "wt")) { if (o == null) return false; o.write(text.getBytes(StandardCharsets.UTF_8)); }
            return true;
        } catch (Throwable t) {
            MeridianSetup.prefs(c).edit().remove("reportUri:" + name).apply();
            note(c, "the report could not be copied to Download/Meridian: " + t.getClass().getSimpleName());
            return false;
        }
    }
}
