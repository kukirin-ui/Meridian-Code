package com.meridian.core.care;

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

import com.meridian.core.constitution.ConstitutionApi;
import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.episodes.EpisodesApi;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;
import com.meridian.core.pulse.Beats;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicBoolean;

import meridian.care.maintenance.CareRun;
import meridian.kernel.json.Json;
import meridian.kernel.rhythm.Rhythm;
import meridian.library.mind.Mind;

/**
 * The Caretaker, the organism looking after itself (CareRun decides; this does the work on the phone). No model, no fixed
 * timetable: Core learns the owner's week (Rhythm), reads the moment (heat, battery, charging, screen, a game in front) and
 * scores every task in that moment. Android runs the rest job only while the phone charges, is idle and has battery.
 *
 * Two kinds of upkeep: the knowledge's own metabolism, always on (fold old outcomes into the arms, compact the index, give
 * back free pages, merge near-duplicate cards and retire cards that kept failing, both restorable for 90 days, keep failing
 * records out of advice, retire work that never got a result, purge what was retired before that); and files, asked first:
 * Core's own temporary files and Parallel Console's old session scripts in Termux, each only with a permitted proof
 * (Constitution C4), verified after. Never: models, the owner's files, another app's data.
 *
 * Every task's result is a learner outcome (learner "core", action "care:<task>"), so the Caretaker learns which upkeep
 * finishes well at which moments. The plan and the last run go on tlm.care; the run's beat on tlm.beat.
 */
public class Caretaker extends JobService {
    static final int JOB_REST = 4301, JOB_DAILY = 4302, NOTICE = 4301;
    static final String STORE = "meridian-care", CH = "meridian-care";
    /** the owner allowed file upkeep for the run going on now ("Allow" on the notice), not for later ones */
    static final AtomicBoolean ONCE = new AtomicBoolean(false);

    /** The rest job (charging + idle + battery not low) and a light daily look, both kept across restarts. */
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
            try { run(getApplicationContext(), rest, false); } catch (Throwable t) { android.util.Log.w("MeridianCare", "run failed", t); }
            jobFinished(p, false);
        }, "meridian-care").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return false; }

    /* ---------------------------------------------------------------- one run */

    private static Mind mind(Context c) { return MindApi.mind(c); }
    /** a change to one of Core's databases with its writer held (library/mind Split: knowledge, learning ...); reads need none */
    private static <T> T db(Context c, String name, Callable<T> work) { return AndroidDb.get(c, name).write(work); }

    /**
     * One run. rest: Android started the rest job. manual: the owner pressed Run now on Core's page (the moment's load is
     * shown but does not stop the run, except a game in front or a hot phone).
     */
    public static synchronized Map<String, Object> run(final Context c, boolean rest, boolean manual) throws Exception {
        String[] govWhy = new String[1];
        long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "caretaker:" + (rest ? "rest" : "day"),
            meridian.hardware.memoryguard.Governor.Rank.UPKEEP,
            meridian.hardware.memoryguard.Governor.Need.of(64, 1), true, 0L, govWhy);
        if (lease == 0L) {
            Beats.mark(c, "core.caretaker", true, 0, "held back by Governor: " + govWhy[0], null);
            return obj("ok", true, "deferred", true, "why", govWhy[0]);
        }
        try {
        com.meridian.core.mem.CoreGovernor.works(lease);
        SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        Rhythm rh = rhythm(sp);
        observe(c, sp, rh);
        CareRun.Moment m = moment(c);
        double load = CareRun.load(m);
        boolean allowFiles = sp.getBoolean("allowFiles", false) || ONCE.get();
        long now = System.currentTimeMillis();
        Map<String, Object> look = mind(c).look();
        long oldOpen = EpisodesApi.store(c).oldOpen();
        long cacheBytes = CareRun.oldBytes(c.getCacheDir(), 3, now);

        Map<String, Callable<String>> work = new LinkedHashMap<>();
        List<CareRun.Task> tasks = new ArrayList<>();
        add(tasks, work, new CareRun.Task("rollup", "Fold old outcomes into what Core learned", num(look, "oldOutcomes") / 5000.0, 0.4, 0.1, false),
            () -> db(c, Split.KNOWLEDGE, () -> mind(c).rollup()) + " outcomes folded");
        add(tasks, work, new CareRun.Task("optimize", "Compact the knowledge index", 0.3, 0.5, 0.2, false),
            () -> { db(c, Split.KNOWLEDGE, () -> { mind(c).optimize(); return null; }); return "index compacted"; });
        add(tasks, work, new CareRun.Task("merge", "Merge near-duplicate cards", num(look, "cards") / 400.0, 0.7, 0.3, false),
            () -> db(c, Split.KNOWLEDGE, () -> mind(c).merge()) + " merged");
        add(tasks, work, new CareRun.Task("retire", "Retire cards that kept failing", num(look, "failing") / 3.0, 0.8, 0.1, false),
            () -> db(c, Split.KNOWLEDGE, () -> mind(c).retireFailing()) + " retired");
        add(tasks, work, new CareRun.Task("vacuum", "Give back unused database space", num(look, "freeShare") * 3, 0.4, 0.6, false),
            () -> { db(c, Split.KNOWLEDGE, () -> { mind(c).vacuum(); return null; }); return "space given back"; });
        add(tasks, work, new CareRun.Task("immune", "Keep failing knowledge out of advice; note what the phone's changes leave untested", 0.6, 0.8, 0.1, false),
            () -> db(c, Split.KNOWLEDGE, () -> mind(c).immune()) + " records quarantined or released");
        if (rest) add(tasks, work, new CareRun.Task("deepcheck", "Check the knowledge database and the whole Trust Ledger chain", 0.5, 0.9, 0.3, false),
            () -> "Survival Mode: " + com.meridian.core.survival.Survival.deepCheck(c).get("state"));
        add(tasks, work, new CareRun.Task("episodes", "Retire work that never got a result in 90 days, and failed work older than 180 days (verified work stays)", oldOpen / 200.0, 0.4, 0.1, false),
            () -> db(c, Split.LEARNING, () -> EpisodesApi.store(c).retireOld((id, why) -> MindApi.recorder().record("care.retire", "core", "episode:" + id, "retired", why))) + " retired");
        add(tasks, work, new CareRun.Task("purge", "Remove records retired 90+ days ago", num(look, "oldRetired") / 20.0, 0.3, 0.1, false),
            () -> (db(c, Split.KNOWLEDGE, () -> mind(c).purgeRetired()) + db(c, Split.LEARNING, () -> EpisodesApi.store(c).purgeRetired())) + " removed");
        add(tasks, work, new CareRun.Task("cache", "Clear Core's temporary files older than 3 days (" + CareRun.mb(cacheBytes) + ")", cacheBytes / (50.0 * 1024 * 1024), 0.5, 0.1, true),
            () -> CareRun.mb(CareRun.clearOld(c.getCacheDir(), 3, System.currentTimeMillis())) + " cleared");
        add(tasks, work, new CareRun.Task("seal", "Look that nothing but Setup changed Meridian's own files in Termux, and put changed ones back", 0.9, 1.0, 0.1, false),
            () -> { String s = com.meridian.core.setup.MeridianSetup.sealed(c); return s.isEmpty() ? "nothing sealed yet: Run setup seals it" : s; });
        add(tasks, work, new CareRun.Task("sessions", "Clear Parallel Console session scripts older than 7 days (in Termux)", rest ? 0.4 : 0.15, 0.3, 0.2, true),
            () -> termuxSessions(c));

        /* the search's bars are measured again when the cards or the search's models changed: only at rest (charging, idle) or asked for */
        if ((rest || manual) && com.meridian.core.engine.FindTuner.due(c))
            add(tasks, work, new CareRun.Task("findtune", "Measure the knowledge search with this phone's models and set its bars (about 170 questions)", 0.9, 0.9, 0.5, false),
                () -> { meridian.library.modelcontext.FindTune.Result r = com.meridian.core.engine.FindTuner.run(c); return "the right card for " + r.examRight + " of " + r.examAsked + " exam questions (words alone " + r.examWordsRight + ")"; });

        /* what the family learned in use goes to the training data every day (LearnExport); Termux merges and pushes */
        long learnNew = com.meridian.core.learn.LearnExport.waiting(c);
        if (learnNew > 0 && now - com.meridian.core.learn.LearnExport.lastAt(c) > 20 * 3600 * 1000L)
            add(tasks, work, new CareRun.Task("learn", "Export the verified work learned in use to the training data (Download/meridian-train), then merge it in Termux", 0.7, 0.9, 0.2, false),
                () -> com.meridian.core.learn.LearnExport.run(c));

        final String ctx = rest ? "rest" : "day";
        java.util.function.ToDoubleFunction<String> arm = name -> { try { return db(c, Split.KNOWLEDGE, () -> mind(c).armMean("core:care:" + name + "|" + ctx)); } catch (Exception e) { return 0.5; } };
        List<Object> ran = new ArrayList<>(), pending = new ArrayList<>(), skipped = new ArrayList<>();
        boolean suspended = ConstitutionApi.suspended(c);
        long t0 = System.currentTimeMillis();
        for (CareRun.Task t : CareRun.order(tasks, load, arm)) {
            String[] why = new String[1];
            CareRun.Step step = CareRun.step(t, load, arm, m, manual, suspended, allowFiles, System.currentTimeMillis() - t0, why);
            if (step == CareRun.Step.NOT_NEEDED) continue;
            if (com.meridian.core.mem.CoreGovernor.paused()) { skipped.add(obj("task", t.name, "why", "the Governor paused upkeep; it is done next time")); continue; }
            if (step == CareRun.Step.SKIP) { skipped.add(obj("task", t.name, "why", why[0])); continue; }
            if (step == CareRun.Step.WAIT_FOR_OWNER) { pending.add(obj("task", t.name, "what", t.what)); continue; }
            /* Constitution C4: file upkeep is consequential; it runs only with a complete, permitted proof, verified after */
            String proofId = null;
            long before = "cache".equals(t.name) ? CareRun.oldBytes(c.getCacheDir(), 3, System.currentTimeMillis()) : 0;
            if (t.files) {
                Map<String, Object> pr = MindApi.core(c, "mind.proof", obj("action", "care.files", "proof", CareRun.proofFor(t, before)));
                if (!"permitted".equals(pr.get("decision"))) { skipped.add(obj("task", t.name, "why", pr.get("why") == null ? "the proof was not permitted" : pr.get("why"))); continue; }
                proofId = String.valueOf(pr.get("id"));
            }
            long s0 = System.currentTimeMillis(); boolean ok; String note;
            try { note = work.get(t.name).call(); ok = true; } catch (Throwable e) { note = String.valueOf(e.getMessage()); ok = false; }
            if (proofId != null) {
                long after = "cache".equals(t.name) ? CareRun.oldBytes(c.getCacheDir(), 3, System.currentTimeMillis()) : 0;
                boolean v = ok && (!"cache".equals(t.name) || after == 0);
                MindApi.core(c, "mind.verify", obj("id", proofId, "ok", v, "result", ("cache".equals(t.name) ? CareRun.mb(before) + " before, " + CareRun.mb(after) + " after; " : "") + note));
            }
            long ms = System.currentTimeMillis() - s0;
            ran.add(obj("task", t.name, "ok", ok, "ms", (double) ms, "note", Mind.clip(note, 120)));
            MindApi.core(c, "mind.outcome", obj("learner", "core", "action", "care:" + t.name, "ctx", ctx, "reward", CareRun.reward(ok, ms, t.cost), "evidence", ok ? "ran " + ms + " ms" : "failed"));
        }
        if (!pending.isEmpty() && !m.game && m.thermal < 3) ask(c, pending);

        Map<String, Object> plan = CareRun.plan(rh, sp.getInt("hours", 0), m, load, sp.getBoolean("allowFiles", false), System.currentTimeMillis(), TimeZone.getDefault());
        plan.put("last", obj("at", (double) System.currentTimeMillis(), "rest", rest, "manual", manual, "ran", ran, "skipped", skipped));
        plan.put("pending", pending);
        String js = Json.json(plan);
        sp.edit().putString("last", js).apply();
        try { FamilyDataProvider.publish(c, "tlm.care", js); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "the result was not published", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        List<String> bad = new ArrayList<>();
        for (Object r : ran) { Map<?, ?> x = (Map<?, ?>) r; if (!Boolean.TRUE.equals(x.get("ok"))) bad.add(x.get("task") + ": " + x.get("note")); }
        Beats.mark(c, "core.caretaker", bad.isEmpty(), System.currentTimeMillis() - t0,
            ran.size() + " ran, " + skipped.size() + " skipped" + (rest ? " (rest window)" : ""), bad.isEmpty() ? null : String.join("; ", bad));
        MindApi.changed();   /* the mirror's "care" section follows */
        return plan;
        } finally { com.meridian.core.mem.CoreGovernor.release(c, lease); }
    }

    private static void add(List<CareRun.Task> tasks, Map<String, Callable<String>> work, CareRun.Task t, Callable<String> w) { tasks.add(t); work.put(t.name, w); }
    private static double num(Map<String, Object> m, String k) { Object v = m.get(k); return v instanceof Number ? ((Number) v).doubleValue() : 0; }
    static Map<String, Object> obj(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    /** the last plan, for the mirror's "care" section and Core's page */
    public static String last(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString("last", "{}"); }

    /* ---------------------------------------------------------------- the moment */

    static CareRun.Moment moment(Context c) {
        CareRun.Moment m = new CareRun.Moment();
        try { PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE); m.thermal = pm.getCurrentThermalStatus(); m.screenOn = pm.isInteractive(); } catch (Throwable t) { android.util.Log.w("care.maintenance", "the screen state was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try { BatteryManager bm = (BatteryManager) c.getSystemService(Context.BATTERY_SERVICE); m.battery = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY); m.charging = bm.isCharging(); } catch (Throwable t) { android.util.Log.w("care.maintenance", "the charge state was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            String w = FamilyDataProvider.portData(c, "tlm.watch", null);
            Object o = w == null ? null : Json.parse(w);
            if (o instanceof Map) { Map<?, ?> x = (Map<?, ?>) o; m.game = Boolean.TRUE.equals(x.get("on")) && x.get("game") instanceof String && !((String) x.get("game")).isEmpty(); }
        } catch (Throwable t) { android.util.Log.w("care.maintenance", "the text was not valid", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        String front = frontApp(c);
        m.focus = m.game ? "gaming" : front.startsWith("com.meridian.parallel") || front.equals("com.termux") ? "building"
            : front.equals("com.meridian.chat") ? "thinking" : front.equals("com.meridian.nullcloud") ? "researching" : m.screenOn ? "using the phone" : "resting";
        return m;
    }

    /** the package in front in the last minute, from usage events (empty without usage access) */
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

    @SuppressWarnings("unchecked")
    static Rhythm rhythm(SharedPreferences sp) {
        Rhythm r = new Rhythm();
        try {
            List<Object> u = (List<Object>) Json.parse(sp.getString("use", "[]")), ch = (List<Object>) Json.parse(sp.getString("charge", "[]"));
            for (int i = 0; i < 168 && i < u.size(); i++) r.use[i] = ((Number) u.get(i)).doubleValue();
            for (int i = 0; i < 168 && i < ch.size(); i++) r.charge[i] = ((Number) ch.get(i)).doubleValue();
            r.weeks = sp.getInt("hours", 0) / 168;
        } catch (Throwable t) { android.util.Log.w("care.maintenance", "a number was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return r;
    }

    /**
     * Learns the hours since the last look (at most 48): screen-on minutes per hour from usage events, charging from this
     * moment for the current hour. No usage access: no guesses.
     */
    static void observe(Context c, SharedPreferences sp, Rhythm r) {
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
                else if (e.getEventType() == UsageEvents.Event.SCREEN_NON_INTERACTIVE && on > 0) { CareRun.spread(minutes, from, on, e.getTimeStamp()); on = -1; }
            }
            if (on > 0) CareRun.spread(minutes, from, on, nowH * hourMs);
        } catch (Throwable t) { return; }
        boolean chargingNow = moment(c).charging;
        TimeZone tz = TimeZone.getDefault();
        for (int i = 0; i < minutes.length; i++) r.observe(CareRun.bin((from + i) * hourMs, tz), minutes[i], i == minutes.length - 1 && chargingNow);
        List<Object> u = new ArrayList<>(), ch = new ArrayList<>();
        for (int i = 0; i < 168; i++) { u.add(r.use[i]); ch.add(r.charge[i]); }
        sp.edit().putString("use", Json.json(u)).putString("charge", Json.json(ch)).putLong("seenHour", nowH)
            .putInt("hours", sp.getInt("hours", 0) + minutes.length).apply();
    }

    /* ---------------------------------------------------------------- files (asked first) */

    /**
     * Through Core's own Termux path (WorkService, kind termux): it waits for Termux's answer (at most 45 s) and returns how
     * many files Termux removed. No answer, or an error, fails the task.
     */
    static String termuxSessions(Context c) throws Exception {
        String id = "care-sessions-" + System.currentTimeMillis();
        /* Caretaker.run already holds the UPKEEP Governor lease; this cleanup step passes LIGHT explicitly to avoid double-acquiring. */
        Intent i = new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", CareRun.SESSIONS_SCRIPT)
            .putExtra(meridian.core.work.TermuxJobClass.EXTRA, meridian.core.work.TermuxJobClass.Kind.LIGHT.govKind);
        c.startForegroundService(i);
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < 45_000) {
            Thread.sleep(1500);
            String d = FamilyDataProvider.portData(c, "tlm.work.core", id);
            if (d == null) continue;
            Object o = Json.parse(d);
            if (!(o instanceof Map)) continue;
            Map<?, ?> j = (Map<?, ?>) o;
            if ("running".equals(j.get("state"))) continue;
            Integer n = CareRun.removedCount(String.valueOf(j.get("text")));
            boolean code0 = j.get("code") instanceof Number && ((Number) j.get("code")).intValue() == 0;
            if (!code0 || n == null) throw new Exception("Termux did not clear the sessions: " + Mind.clip((j.get("err") + " " + j.get("text")).trim(), 160));
            return n + " old session " + (n == 1 ? "file" : "files") + " removed (Termux's count)";
        }
        throw new Exception("Termux gave no answer in 45 s; nothing was checked");
    }

    /** One quiet notice for file upkeep: Allow once, Always allow, Not now. */
    static void ask(Context c, List<Object> pending) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CH, "Caretaker", NotificationManager.IMPORTANCE_LOW));
            StringBuilder b = new StringBuilder();
            for (Object p : pending) b.append(b.length() > 0 ? "\n" : "").append(((Map<?, ?>) p).get("what"));
            Notification n = new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.ic_menu_manage)
                .setContentTitle("Caretaker: temporary files can be cleared")
                .setStyle(new Notification.BigTextStyle().bigText(b.toString())).setContentText(b.toString())
                .addAction(new Notification.Action.Builder(null, "Allow", act(c, "once")).build())
                .addAction(new Notification.Action.Builder(null, "Always allow", act(c, "always")).build())
                .addAction(new Notification.Action.Builder(null, "Not now", act(c, "no")).build())
                .setAutoCancel(true).build();
            nm.notify(NOTICE, n);
        } catch (Throwable t) { android.util.Log.w("care.maintenance", "the notification channel was not created", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    private static PendingIntent act(Context c, String what) {
        Intent i = new Intent(c, CareAction.class).putExtra("what", what);
        return PendingIntent.getBroadcast(c, what.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** The owner's answer (the notice or Core's page): once = this run; always = from now on; off = no longer; no = not now. */
    public static void answer(final Context c, String what) {
        SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NOTICE); } catch (Throwable t) { android.util.Log.w("care.maintenance", "the notification was not cleared", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        if ("no".equals(what)) return;
        if ("always".equals(what)) sp.edit().putBoolean("allowFiles", true).apply();
        if ("off".equals(what)) { sp.edit().putBoolean("allowFiles", false).apply(); return; }
        final boolean once = "once".equals(what);
        new Thread(() -> {
            try { if (once) ONCE.set(true); run(c, false, true); }
            catch (Throwable t) { android.util.Log.w("MeridianCare", "the run the owner allowed failed", t); }
            finally { if (once) ONCE.set(false); }
        }, "meridian-care").start();
    }
}
