// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Caretaker.java, whole file (lines 1-461)
package com.meridian.core.mind;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.BatteryManager;
import android.os.PowerManager;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * 3.0.00: the Caretaker, the organism looking after itself. No model, no fixed timetable: Core learns the owner's week (Rhythm),
 * reads the moment (heat, battery, charging, screen, a game in front) and scores every upkeep task in that moment (Kernel.Care).
 * Heavy upkeep waits for the rest window: Android runs the rest job only while the phone charges, is idle and has battery.
 *
 * Two kinds of upkeep:
 *   the body's own metabolism, always on: roll old outcomes into the arms, compact the search index, give back free pages,
 *     merge near-duplicate cards and retire cards that kept failing (both restorable for 90 days), purge what was retired
 *     before that;
 *   files, asked first: Core's own temporary files and Parallel Console's old session scripts in Termux. Core shows a notice
 *     with Allow / Always allow / Not now until the owner chooses "Caretaker may clean temporary files on its own".
 * Never: models, the owner's files, another app's data.
 *
 * Every task's result is a learner outcome (learner "core", action "care:<task>"), so the Caretaker learns which upkeep
 * finishes well at which moments. The plan and the last run are published on tlm.care.
 */
public class Caretaker extends JobService {
    static final int JOB_REST = 4301, JOB_DAILY = 4302;
    static final String STORE = "meridian-care", CH = "meridian-care";
    static final long BUDGET_MS = 60_000;
    /** the owner allowed file upkeep for the run going on now ("Allow" on the notice), not for later ones */
    static final java.util.concurrent.atomic.AtomicBoolean ONCE = new java.util.concurrent.atomic.AtomicBoolean(false);
    private static final String[] DAYS = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };

    /**
     * The rest job (charging + idle + battery not low) and a light daily look. Called when Core opens and, 3.0.32, after the
     * phone starts and after an update (RefreshReceiver). Both are persisted: before 3.0.32 they were not, so a restart
     * dropped them and no upkeep or automatic repair ran until the owner opened Core. A job an older Core left (not
     * persisted) is replaced once.
     */
    public static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) { android.util.Log.w("MeridianCare", "no JobScheduler: the Caretaker cannot be scheduled"); return; }
        ComponentName me = new ComponentName(c, Caretaker.class);
        try {
            JobInfo rest = js.getPendingJob(JOB_REST);
            if (rest == null || !rest.isPersisted())
                js.schedule(new JobInfo.Builder(JOB_REST, me).setRequiresCharging(true).setRequiresDeviceIdle(true)
                    .setRequiresBatteryNotLow(true).setPeriodic(12L * 60 * 60 * 1000).setPersisted(true).build());
            JobInfo daily = js.getPendingJob(JOB_DAILY);
            if (daily == null || !daily.isPersisted())
                js.schedule(new JobInfo.Builder(JOB_DAILY, me).setRequiresBatteryNotLow(true).setPeriodic(24L * 60 * 60 * 1000).setPersisted(true).build());
        } catch (RuntimeException e) { android.util.Log.w("MeridianCare", "the Caretaker's jobs were not scheduled", e); }
    }

    @Override public boolean onStartJob(final JobParameters p) {
        final boolean rest = p.getJobId() == JOB_REST;
        new Thread(() -> {
            try { run(getApplicationContext(), rest, false); } catch (Throwable t) { }
            try { Maintenance.auto(getApplicationContext()); } catch (Throwable t) { }   /* read-write only; read does nothing */
            jobFinished(p, false);
        }, "meridian-care").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return false; }

    /* ---------------------------------------------------------------- one run */

    interface Work { String run(Context c) throws Exception; }

    static final class Task {
        final String name, what; final double urgency, benefit, cost; final boolean files; final Work work;
        Task(String name, String what, double urgency, double benefit, double cost, boolean files, Work work) {
            this.name = name; this.what = what; this.urgency = urgency; this.benefit = benefit; this.cost = cost; this.files = files; this.work = work;
        }
    }

    /**
     * One Caretaker run. rest: Android started the rest job (charging, idle). manual: the owner pressed Run now on Core's page
     * (then the moment's load is shown but does not stop the run, except a game in front or a hot phone).
     */
    public static synchronized JSONObject run(Context c, boolean rest, boolean manual) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        Kernel.Rhythm rh = rhythm(sp);
        observe(c, sp, rh);
        Moment m = moment(c);
        double load = Kernel.Care.load(m.thermal, m.battery, m.charging, m.screenOn, m.game);
        boolean allowFiles = sp.getBoolean("allowFiles", false) || ONCE.get();
        JSONObject look = Mind.careLook(c);
        long cacheBytes = oldBytes(c.getCacheDir(), 3);

        List<Task> tasks = new ArrayList<>();
        tasks.add(new Task("rollup", "Fold old outcomes into what Core learned", Math.min(1, look.getLong("oldOutcomes") / 5000.0), 0.4, 0.1, false,
            ctx -> Mind.careRollup(ctx) + " outcomes folded"));
        tasks.add(new Task("optimize", "Compact the knowledge index", Math.min(1, look.getInt("writes") / 200.0), 0.5, 0.2, false,
            ctx -> { Mind.careOptimize(ctx); return "index compacted"; }));
        tasks.add(new Task("merge", "Merge near-duplicate cards", Math.min(1, look.getLong("cards") / 400.0), 0.7, 0.3, false,
            ctx -> Mind.careMerge(ctx) + " merged"));
        tasks.add(new Task("retire", "Retire cards that kept failing", Math.min(1, look.getInt("failing") / 3.0), 0.8, 0.1, false,
            ctx -> Mind.careRetireFailing(ctx) + " retired"));
        tasks.add(new Task("vacuum", "Give back unused database space", Math.min(1, look.getDouble("freeShare") * 3), 0.4, 0.6, false,
            ctx -> { Mind.careVacuum(ctx); return "space given back"; }));
        tasks.add(new Task("immune", "Keep failing knowledge out of advice; note what the phone's changes leave untested", 0.6, 0.8, 0.1, false,
            ctx -> Mind.careImmune(ctx) + " records quarantined or released"));
        if (rest) tasks.add(new Task("deepcheck", "Check the knowledge database and the whole Trust Ledger chain", 0.5, 0.9, 0.3, false,
            ctx -> { JSONObject h = Health.deepCheck(ctx); return "Survival Mode: " + h.optString("state", "?"); }));
        tasks.add(new Task("episodes", "Retire work that never got a result in 90 days, and failed work older than 180 days (verified work stays)",
            Math.min(1, look.getLong("oldEpisodes") / 200.0), 0.4, 0.1, false,
            ctx -> Mind.careEpisodes(ctx) + " retired"));
        tasks.add(new Task("purge", "Remove records retired 90+ days ago", Math.min(1, look.getLong("oldRetired") / 20.0), 0.3, 0.1, false,
            ctx -> Mind.carePurgeRetired(ctx) + " removed"));
        tasks.add(new Task("cache", "Clear Core's temporary files older than 3 days (" + mb(cacheBytes) + ")", Math.min(1, cacheBytes / (50.0 * 1024 * 1024)), 0.5, 0.1, true,
            ctx -> mb(clearOld(ctx.getCacheDir(), 3)) + " cleared"));
        tasks.add(new Task("sessions", "Clear Parallel Console session scripts older than 7 days (in Termux)", rest ? 0.4 : 0.15, 0.3, 0.2, true,
            ctx -> termuxSessions(ctx)));

        /* 3.0.00: what the family learned in use goes to the training data every day (LearnExport); Termux merges and pushes */
        long learnAt = c.getSharedPreferences(LearnExport.PREFS, Context.MODE_PRIVATE).getLong("at", 0), learnNew = LearnExport.waiting(c);
        if (learnNew > 0 && System.currentTimeMillis() - learnAt > 20 * 3600 * 1000L)
            tasks.add(new Task("learn", "Export the verified work learned in use to the training data (Download/meridian-train), then merge it in Termux",
                0.7, 0.9, 0.2, false, ctx -> LearnExport.run(ctx)));

        long moved = Library.movedAt(c);
        if (moved > 0 && System.currentTimeMillis() - moved > 30 * Mind.DAY && Library.backupLeft(c))
            tasks.add(new Task("backup", "Remove the old library files, kept as a backup since the move to one library", 0.6, 0.3, 0.1, true,
                ctx -> Library.removeBackup(ctx)));

        JSONArray ran = new JSONArray(), pending = new JSONArray(), skipped = new JSONArray();
        long t0 = System.currentTimeMillis();
        boolean blocked = m.game || m.thermal >= 3;
        /* Constitution C5: while the owner has suspended autonomy, the Caretaker only observes */
        boolean suspended = Constitution.suspended(c);
        Random rnd = new Random();
        tasks.sort((a, b) -> Double.compare(score(c, b, load, rnd), score(c, a, load, rnd)));
        for (Task t : tasks) {
            double s = score(c, t, manual ? Math.min(load, 0.2) : load, rnd);
            if (suspended) { skipped.put(new JSONObject().put("task", t.name).put("why", "autonomy is suspended by the owner")); continue; }
            if (blocked) { skipped.put(new JSONObject().put("task", t.name).put("why", m.game ? "a game is in front" : "the phone is hot")); continue; }
            if (s <= 0 && !(manual && t.urgency > 0)) continue;
            if (System.currentTimeMillis() - t0 > BUDGET_MS) { skipped.put(new JSONObject().put("task", t.name).put("why", "time budget used")); continue; }
            if (t.files && !allowFiles) { pending.put(new JSONObject().put("task", t.name).put("what", t.what)); continue; }
            /* Constitution C4: file upkeep is consequential; it runs only with a complete, permitted proof, verified after */
            String proofId = null;
            if (t.files) {
                JSONObject pr = Mind.coreProof(c, "care.files", proofFor(c, t));
                if (!"permitted".equals(pr.optString("decision"))) { skipped.put(new JSONObject().put("task", t.name).put("why", pr.optString("why", "the proof was not permitted"))); continue; }
                proofId = pr.optString("id");
            }
            long before = "cache".equals(t.name) ? oldBytes(c.getCacheDir(), 3) : 0;
            long s0 = System.currentTimeMillis(); boolean ok; String note;
            try { note = t.work.run(c); ok = true; } catch (Throwable e) { note = String.valueOf(e.getMessage()); ok = false; }
            if (proofId != null) {
                /* verification: for the cache, what was older than 3 days must be gone; elsewhere the task's own result */
                boolean v = ok && (!"cache".equals(t.name) || oldBytes(c.getCacheDir(), 3) == 0);
                Mind.coreVerify(c, proofId, v, ("cache".equals(t.name) ? mb(before) + " before, " + mb(oldBytes(c.getCacheDir(), 3)) + " after; " : "") + note);
            }
            long ms = System.currentTimeMillis() - s0;
            ran.put(new JSONObject().put("task", t.name).put("ok", ok).put("ms", ms).put("note", Mind.clip(note, 120)));
            /* finished well = ok and quick for its cost; slow upkeep teaches the Caretaker to wait for a better moment */
            double reward = !ok ? 0 : ms < 5000 + 30000 * t.cost ? 1 : 0.5;
            try { Mind.coreCall(c, "mind.outcome", new JSONObject().put("learner", "core").put("action", "care:" + t.name).put("ctx", rest ? "rest" : "day").put("reward", reward).put("evidence", ok ? "ran " + ms + " ms" : "failed")); } catch (Throwable ignored) { }
        }
        if (pending.length() > 0 && !blocked) ask(c, pending);

        JSONObject plan = plan(c, sp, rh, m, load, sp.getBoolean("allowFiles", false));   /* the stored choice, not a one-time Allow */
        JSONObject last = new JSONObject().put("at", System.currentTimeMillis()).put("rest", rest).put("manual", manual).put("ran", ran).put("skipped", skipped);
        plan.put("last", last).put("pending", pending);
        sp.edit().putString("last", plan.toString()).apply();
        try { FamilyDataProvider.publish(c, "tlm.care", plan.toString()); } catch (Throwable ignored) { }
        /* 3.0.32 the pulse: the Caretaker ran; it failed when one of its tasks did */
        java.util.List<String> bad = new java.util.ArrayList<>();
        for (int i = 0; i < ran.length(); i++) { JSONObject r = ran.optJSONObject(i); if (r != null && !r.optBoolean("ok")) bad.add(r.optString("task") + ": " + r.optString("note")); }
        Beat.mark(c, "core.caretaker", bad.isEmpty(), System.currentTimeMillis() - t0,
            ran.length() + " ran, " + skipped.length() + " skipped" + (rest ? " (rest window)" : ""), bad.isEmpty() ? null : String.join("; ", bad));
        Mind.changed();   /* the mirror's "care" section follows */
        return plan;
    }

    private static double score(Context c, Task t, double load, Random rnd) {
        return Kernel.Care.score(t.urgency, t.benefit, t.cost, load, armMean(c, t.name));
    }

    private static double armMean(Context c, String task) {
        try {
            JSONArray arms = new JSONArray(Mirror.arms());
            double best = 0.5;
            for (int i = 0; i < arms.length(); i++) {
                JSONObject a = arms.getJSONObject(i);
                if (a.optString("key").startsWith("core:care:" + task + "|")) best = a.optDouble("mean", 0.5);
            }
            return best;
        } catch (Throwable t) { return 0.5; }
    }

    /** The eight parts for a file task (Kernel.Proof.FIELDS), from what the Caretaker measured. */
    static JSONObject proofFor(Context c, Task t) {
        try {
            JSONObject p = new JSONObject().put("intent", t.what)
                .put("justification", "temporary data that nothing reads any more takes storage; upkeep keeps the phone light")
                .put("uncertainty", "a file that another process still uses could be recreated at once; nothing else is touched");
            switch (t.name) {
                case "cache":
                    long b = oldBytes(c.getCacheDir(), 3);
                    p.put("evidence", new JSONArray().put(mb(b) + " in Core's cache directory older than 3 days (measured now)"))
                     .put("preconditions", new JSONArray().put("only Core's own cache directory").put("only files not modified for 3 days"))
                     .put("expected", mb(b) + " freed; no file newer than 3 days touched")
                     .put("verification", "measure the cache again: nothing older than 3 days remains")
                     .put("rollback", "none: these are temporary files Core recreates when needed");
                    break;
                case "sessions":
                    p.put("evidence", new JSONArray().put("Parallel Console keeps one script and state file per session in ~/.meridian/sessions"))
                     .put("preconditions", new JSONArray().put("only *.sh and *.tmp in ~/.meridian/sessions").put("only files not modified for 7 days").put("Termux reachable"))
                     .put("expected", "old session files removed; current sessions untouched")
                     .put("verification", "Termux answers with how many files it removed (REMOVED n); no answer fails the task")
                     .put("rollback", "none: an old session's saved shell state is lost; its commands and files are not");
                    break;
                default:
                    p.put("evidence", new JSONArray().put("the move to one library finished more than 30 days ago (Trust Ledger: library.move)"))
                     .put("preconditions", new JSONArray().put("the one library holds everything that was moved").put("the owner allowed file upkeep"))
                     .put("expected", "family-library.db and the old learned rows removed")
                     .put("verification", "the files are gone and the Mind still answers")
                     .put("rollback", "none for the files themselves; everything they held was copied into the Mind and checked by the move");
            }
            return p;
        } catch (Throwable e) { return new JSONObject(); }
    }

    /* ---------------------------------------------------------------- the moment */

    static final class Moment { int thermal, battery = 100; boolean charging, screenOn, game; String focus = "idle"; }

    static Moment moment(Context c) {
        Moment m = new Moment();
        try { PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE); m.thermal = pm.getCurrentThermalStatus(); m.screenOn = pm.isInteractive(); } catch (Throwable t) { }
        try { BatteryManager bm = (BatteryManager) c.getSystemService(Context.BATTERY_SERVICE); m.battery = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY); m.charging = bm.isCharging(); } catch (Throwable t) { }
        try {
            String w = FamilyDataProvider.portData(c, "tlm.watch", null);
            if (w != null) { JSONObject o = new JSONObject(w); m.game = o.optBoolean("on", false) && o.optString("game", "").length() > 0; }
        } catch (Throwable t) { }
        String front = frontApp(c);
        m.focus = m.game ? "gaming" : front.startsWith("com.meridian.parallel") || front.equals("com.termux") ? "building"
            : front.equals("com.meridian.chat") ? "thinking" : front.equals("com.meridian.nullcloud") ? "researching" : m.screenOn ? "using the phone" : "resting";
        return m;
    }

    /** The package in front in the last minute, from usage events (empty without usage access). */
    public static String frontApp(Context c) {
        try {
            UsageStatsManager um = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long now = System.currentTimeMillis();
            UsageEvents ev = um.queryEvents(now - 60_000, now);
            UsageEvents.Event e = new UsageEvents.Event();
            String last = "";
            while (ev.hasNextEvent()) { ev.getNextEvent(e); if (e.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) last = e.getPackageName(); }
            return last;
        } catch (Throwable t) { return ""; }
    }

    /* ---------------------------------------------------------------- the rhythm */

    static Kernel.Rhythm rhythm(SharedPreferences sp) {
        Kernel.Rhythm r = new Kernel.Rhythm();
        try {
            JSONArray u = new JSONArray(sp.getString("use", "[]")), ch = new JSONArray(sp.getString("charge", "[]"));
            for (int i = 0; i < 168 && i < u.length(); i++) r.use[i] = u.getDouble(i);
            for (int i = 0; i < 168 && i < ch.length(); i++) r.charge[i] = ch.getDouble(i);
            r.weeks = sp.getInt("hours", 0) / 168;
        } catch (Throwable t) { }
        return r;
    }

    /**
     * Learns the hours since the last look (at most 48): screen-on minutes per hour from usage events (screen interactive /
     * not interactive), charging from this moment for the current hour and from the rest job itself (it only runs on charge).
     */
    static void observe(Context c, SharedPreferences sp, Kernel.Rhythm r) {
        long hourMs = 3_600_000L, nowH = System.currentTimeMillis() / hourMs;
        long from = Math.max(sp.getLong("seenHour", nowH - 48), nowH - 48);
        if (from >= nowH) return;
        double[] minutes = new double[(int) (nowH - from)];
        try {
            UsageStatsManager um = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            UsageEvents ev = um.queryEvents(from * hourMs, nowH * hourMs);
            UsageEvents.Event e = new UsageEvents.Event();
            long on = -1;
            while (ev.hasNextEvent()) {
                ev.getNextEvent(e);
                if (e.getEventType() == UsageEvents.Event.SCREEN_INTERACTIVE) on = e.getTimeStamp();
                else if (e.getEventType() == UsageEvents.Event.SCREEN_NON_INTERACTIVE && on > 0) { spread(minutes, from, on, e.getTimeStamp()); on = -1; }
            }
            if (on > 0) spread(minutes, from, on, nowH * hourMs);
        } catch (Throwable t) { return; }   /* no usage access: no guesses */
        boolean chargingNow = moment(c).charging;
        for (int i = 0; i < minutes.length; i++) {
            long h = from + i;
            r.observe(bin(h * hourMs), minutes[i], i == minutes.length - 1 && chargingNow);
        }
        JSONArray u = new JSONArray(), ch = new JSONArray();
        try { for (int i = 0; i < 168; i++) { u.put(r.use[i]); ch.put(r.charge[i]); } } catch (Throwable t) { }
        sp.edit().putString("use", u.toString()).putString("charge", ch.toString()).putLong("seenHour", nowH)
            .putInt("hours", sp.getInt("hours", 0) + minutes.length).apply();
    }

    private static void spread(double[] minutes, long fromHour, long start, long end) {
        long hourMs = 3_600_000L;
        for (long t = start; t < end; ) {
            long h = t / hourMs, next = Math.min(end, (h + 1) * hourMs);
            int i = (int) (h - fromHour);
            if (i >= 0 && i < minutes.length) minutes[i] = Math.min(60, minutes[i] + (next - t) / 60_000.0);
            t = next;
        }
    }

    /** Monday 00:00 = bin 0, in the phone's time zone. */
    static int bin(long ms) {
        Calendar k = Calendar.getInstance(); k.setTimeInMillis(ms);
        return ((k.get(Calendar.DAY_OF_WEEK) + 5) % 7) * 24 + k.get(Calendar.HOUR_OF_DAY);
    }

    static JSONObject plan(Context c, SharedPreferences sp, Kernel.Rhythm rh, Moment m, double load, boolean allowFiles) throws Exception {
        int now = bin(System.currentTimeMillis());
        double[] w = rh.restWindow(now);
        int start = (int) w[0];
        boolean sure = sp.getInt("hours", 0) >= 72 && w[2] > 0.5;
        return new JSONObject().put("at", System.currentTimeMillis())
            .put("focus", m.focus).put("load", Mind.round(load))
            .put("moment", new JSONObject().put("thermal", m.thermal).put("battery", m.battery).put("charging", m.charging).put("screenOn", m.screenOn).put("game", m.game))
            .put("rest", new JSONObject().put("day", DAYS[start / 24]).put("from", String.format(Locale.ROOT, "%02d:00", start % 24))
                .put("hours", (int) w[1]).put("quiet", Mind.round(w[2])).put("sure", sure).put("learnedHours", sp.getInt("hours", 0)))
            .put("allowFiles", allowFiles);
    }

    /* ---------------------------------------------------------------- files (asked first) */

    static long oldBytes(File dir, int days) {
        long cut = System.currentTimeMillis() - days * Mind.DAY, n = 0;
        File[] fs = dir == null ? null : dir.listFiles();
        if (fs == null) return 0;
        for (File f : fs) n += f.isDirectory() ? oldBytes(f, days) : f.lastModified() < cut ? f.length() : 0;
        return n;
    }

    static long clearOld(File dir, int days) {
        long cut = System.currentTimeMillis() - days * Mind.DAY, n = 0;
        File[] fs = dir == null ? null : dir.listFiles();
        if (fs == null) return 0;
        for (File f : fs) {
            if (f.isDirectory()) { n += clearOld(f, days); File[] left = f.listFiles(); if (left != null && left.length == 0) f.delete(); }
            else if (f.lastModified() < cut) { long l = f.length(); if (f.delete()) n += l; }
        }
        return n;
    }

    /**
     * Through Core's own Termux path (WorkService, kind termux): only *.sh and their state files, only older than 7 days.
     * 3.0.32: it waits for Termux's answer (at most 45 s) and returns how many files Termux removed; before, it returned as soon
     * as the job was sent and the proof was verified without anything checked. No answer, or an error, fails the task.
     */
    static String termuxSessions(Context c) throws Exception {
        String id = "care-sessions-" + System.currentTimeMillis();
        Intent i = new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id)
            .putExtra("script", "d=\"$HOME/.meridian/sessions\"; n=0; [ -d \"$d\" ] && n=$(find \"$d\" -maxdepth 1 -type f \\( -name '*.sh' -o -name '*.tmp' \\) -mtime +7 -print -delete | wc -l); echo \"REMOVED $n\"");
        c.startForegroundService(i);
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < 45_000) {
            Thread.sleep(1500);
            String d = FamilyDataProvider.portData(c, "tlm.work.core", id);
            if (d == null) continue;
            JSONObject j = new JSONObject(d);
            if ("running".equals(j.optString("state"))) continue;
            Integer n = removedCount(j.optString("text"));
            if (j.optInt("code", -1) != 0 || n == null) throw new Exception("Termux did not clear the sessions: " + Mind.clip((j.optString("err") + " " + j.optString("text")).trim(), 160));
            return n + " old session " + (n == 1 ? "file" : "files") + " removed (Termux's count)";
        }
        throw new Exception("Termux gave no answer in 45 s; nothing was checked");
    }

    /** the number in Termux's "REMOVED n" line, or null when there is none */
    static Integer removedCount(String text) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?m)^REMOVED\\s+(\\d+)\\s*$").matcher(String.valueOf(text));
        Integer n = null; while (m.find()) n = Integer.valueOf(m.group(1));
        return n;
    }

    static String mb(long b) { return String.format(Locale.ROOT, "%.1f MB", b / 1048576.0); }

    /** One quiet notice for file upkeep: Allow once, Always allow, Not now. */
    static void ask(Context c, JSONArray pending) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CH, "Caretaker", NotificationManager.IMPORTANCE_LOW));
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < pending.length(); i++) b.append(i > 0 ? "\n" : "").append(pending.getJSONObject(i).getString("what"));
            Notification n = new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.ic_menu_manage)
                .setContentTitle("Caretaker: temporary files can be cleared")
                .setStyle(new Notification.BigTextStyle().bigText(b.toString())).setContentText(b.toString())
                .addAction(new Notification.Action.Builder(null, "Allow", act(c, "once")).build())
                .addAction(new Notification.Action.Builder(null, "Always allow", act(c, "always")).build())
                .addAction(new Notification.Action.Builder(null, "Not now", act(c, "no")).build())
                .setAutoCancel(true).build();
            nm.notify(4301, n);
        } catch (Throwable t) { }
    }

    private static PendingIntent act(Context c, String what) {
        Intent i = new Intent(c, CareAction.class).putExtra("what", what);
        return PendingIntent.getBroadcast(c, what.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** The owner's answer (notice or Core's page): once = this time; always = from now on (switchable off on Core's page). */
    static void answer(Context c, String what) {
        SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(4301); } catch (Throwable t) { }
        if ("no".equals(what)) return;
        if ("always".equals(what)) sp.edit().putBoolean("allowFiles", true).apply();
        if ("off".equals(what)) { sp.edit().putBoolean("allowFiles", false).apply(); return; }
        final boolean once = "once".equals(what);
        /* 3.0.32: "once" allows this one run without touching the stored choice, so an "Always allow" tapped meanwhile stays */
        new Thread(() -> {
            try { if (once) ONCE.set(true); run(c, false, true); }
            catch (Throwable t) { android.util.Log.w("MeridianCare", "the run the owner allowed failed", t); }
            finally { if (once) ONCE.set(false); }
        }, "meridian-care").start();
    }

    /** Core's page answers the same way as the notice (it is public: HubData lives in another package). */
    public static void answerFromPage(Context c, String what) { answer(c, what); }

    /** Core's page: the last plan (or a fresh one), and the retired records. */
    public static String state(Context c) {
        try {
            JSONObject o = new JSONObject(c.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString("last", "{}"));
            o.put("retired", Mind.retiredList(c, 30));
            return o.toString();
        } catch (Throwable t) { return "{}"; }
    }
}
