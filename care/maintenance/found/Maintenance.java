// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java, whole file (lines 1-716)
package com.meridian.core.mind;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/**
 * 3.0.00: Maintenance, Core's one view of what is wrong (Settings › Health). It does not invent new checks: it collects what
 * Core already knows (Survival Mode, the deep check, the Caretaker's last run, Meridian setup, Termux's search, the apps'
 * crash records) and says each problem in one sentence, why it matters, and what Repair does.
 *
 * Two modes, Settings › Health › Mode:
 *   read        (default) Core only shows problems; Repair runs when you tap it.
 *   read-write  Core also repairs the safe ones by itself (on Core's start and in the Caretaker's runs): at most 3 tries a
 *               day for each problem, never while "Suspend all autonomy" is on. After that it waits for you.
 * Safe repairs are only actions Core already has: start Termux's search again, continue setup, the deep check, the
 * Caretaker's upkeep. Things only you can do (a permission, installing Termux) say where to tap and are never automatic.
 * Every repair, by you or by Core, is written to the Trust Ledger with its result, checked again afterwards.
 * State for the pages: Core data health/maint.
 */
public final class Maintenance {
    private Maintenance() { }

    static final String STORE = "meridian-maint";
    public static final String READ = "read", WRITE = "write";
    static final int MAX_AUTO_PER_DAY = 3;
    private static final long DAY = 24L * 3600_000L, DEEP_EVERY = 7 * DAY, CRASH_DAYS = 7 * DAY;

    /** One problem. fix: what Repair does (null: only you can fix it, see where). auto: Core may do it by itself in read-write. */
    static final class Finding {
        final String id, title, why, fix, where; final boolean auto; final int level;   /* level 2 needs you, 1 worth a look */
        Finding(String id, int level, String title, String why, String fix, boolean auto, String where) {
            this.id = id; this.level = level; this.title = title; this.why = why; this.fix = fix; this.auto = auto; this.where = where;
        }
        JSONObject json() throws Exception {
            return new JSONObject().put("id", id).put("level", level).put("title", title).put("why", why)
                .put("fix", fix == null ? JSONObject.NULL : fix).put("auto", auto).put("where", where == null ? JSONObject.NULL : where);
        }
    }

    /* ---------------------------------------------------------------- the rules (pure, tested) */

    /** May Core repair this by itself now? Only in read-write, never suspended, only safe repairs, at most 3 tries a day. */
    public static boolean autoAllowed(String mode, boolean suspended, boolean safe, int triesToday) {
        return WRITE.equals(mode) && !suspended && safe && triesToday < MAX_AUTO_PER_DAY;
    }

    /** The one line at the top. */
    public static String summary(int needYou, int worthALook) {
        if (needYou == 0 && worthALook == 0) return "All good. Nothing needs you.";
        if (needYou == 0) return worthALook == 1 ? "All works. One thing is worth a look." : "All works. " + worthALook + " things are worth a look.";
        return needYou == 1 ? "One thing needs you." : needYou + " things need you.";
    }

    /* ---------------------------------------------------------------- mode */

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    public static String mode(Context c) { return WRITE.equals(prefs(c).getString("mode", READ)) ? WRITE : READ; }

    public static void setMode(Context c, String m) {
        String to = WRITE.equals(m) ? WRITE : READ, was = mode(c);
        if (to.equals(was)) return;
        prefs(c).edit().putString("mode", to).apply();
        ledger(c, "maint.mode", "owner", "Maintenance mode", was + "->" + to, "set on Core's page");
        publish(c);
    }

    /* ---------------------------------------------------------------- what is wrong now */

    static List<Finding> look(Context c) {
        List<Finding> out = new ArrayList<>();
        SharedPreferences hp = c.getSharedPreferences(Health.STORE, Context.MODE_PRIVATE);
        /* 1 Survival Mode */
        JSONObject h = Health.publish(c);
        String st = h.optString("state", "ONLINE");
        String reasons = joined(h.optJSONArray("reasons"));
        if ("STORAGE_CRITICAL".equals(st))
            out.add(new Finding("storage", 2, "The phone is almost out of space.", "Core takes only small writes now, so new cards and learning wait. " + reasons,
                "Run the Caretaker's upkeep: it compacts the knowledge and gives space back (your files are never touched)", true, null));
        else if ("RECOVERY".equals(st))
            out.add(new Finding("recovery", 2, "Core's knowledge failed its check.", "The apps' writes wait until it passes, so nothing wrong spreads. " + reasons,
                "Check the knowledge database and the Trust Ledger again", true, null));
        else if ("DEGRADED".equals(st))
            out.add(new Finding("degraded", 1, "One part of Core is isolated.", "The rest works. " + reasons,
                "Check the knowledge database and the Trust Ledger again", true, null));
        /* 2 the deep check, if it is old */
        long checked = hp.getLong("checkedAt", 0);
        if (!"RECOVERY".equals(st) && System.currentTimeMillis() - checked > DEEP_EVERY)
            out.add(new Finding("deepcheck", 1, checked == 0 ? "The knowledge was never fully checked." : "The knowledge was last fully checked " + days(checked) + " days ago.",
                "A full check finds damage early, before an app reads a wrong card. It usually runs while the phone charges.",
                "Check the knowledge database and the Trust Ledger now (a few seconds)", true, null));
        /* 3 the Caretaker's last run */
        try {
            JSONObject care = new JSONObject(Caretaker.state(c));
            JSONArray ran = care.optJSONObject("last") == null ? null : care.getJSONObject("last").optJSONArray("ran");
            List<String> failed = new ArrayList<>();
            if (ran != null) for (int i = 0; i < ran.length(); i++) if (!ran.getJSONObject(i).optBoolean("ok", true)) failed.add(ran.getJSONObject(i).optString("task") + ": " + ran.getJSONObject(i).optString("note"));
            if (!failed.isEmpty())
                out.add(new Finding("care", 1, "Part of the last upkeep failed.", String.join("; ", failed) + ".",
                    "Run the Caretaker's upkeep again", true, null));
        } catch (Throwable ignored) { }
        /* 4 Meridian setup */
        JSONObject setup = new JSONObject();
        try { setup = com.meridian.core.setup.MeridianSetup.INSTANCE.stateJson(c); } catch (Throwable ignored) { }
        JSONArray steps = setup.optJSONArray("steps");
        boolean termuxReady = false;
        if (steps != null) for (int i = 0; i < steps.length(); i++) {
            JSONObject s = steps.optJSONObject(i); if (s == null) continue;
            String id = s.optString("id"), state = s.optString("state"), detail = s.optString("detail", "");
            if ("termuxsetup".equals(id) && "done".equals(state)) termuxReady = true;
            if ("done".equals(state) || "running".equals(state) || "optional".equals(state)) continue;
            String title = s.optString("title") + (state.equals("failed") ? " failed." : " is not set up yet.");
            if ("termux".equals(detail))
                out.add(new Finding("setup:" + id, 2, "Termux is not installed.", s.optString("why"), null, false, "Settings › Meridian setup › Get Termux (F-Droid)"));
            else if ("termuxapi".equals(detail))
                out.add(new Finding("setup:" + id, 2, "Termux:API is not installed.", s.optString("why"), null, false, "Settings › Meridian setup › Get Termux:API (F-Droid)"));
            else if ("connect".equals(detail))
                out.add(new Finding("setup:" + id, 2, "Core is not allowed to run Termux commands yet.", s.optString("why"), null, false, "Settings › Termux › Connect Termux (once)"));
            else if ("mobile".equals(detail))
                out.add(new Finding("setup:" + id, 1, s.optString("title") + " waits for Wi-Fi.", s.optString("why") + " It downloads by itself on Wi-Fi.", null, false, "Settings › Meridian setup › Download now (uses mobile data)"));
            else if (detail.startsWith("Core's internet is off"))
                out.add(new Finding("setup:" + id, 1, s.optString("title") + " waits: Core's internet is off.", s.optString("why"), null, false, "Settings › Internet"));
            else if ("translator".equals(id) && detail.contains("HTTP 404"))
                /* not a fault on the phone: Mozilla closed the repository the pack came from (Dec 2025). Trying again cannot help. */
                out.add(new Finding("setup:" + id, 1, "The Croatian translator cannot be downloaded now.", "Its source (Mozilla's old model repository) was closed. It is optional: Meridian works in English without it.",
                    null, false, "Nothing to do now: a new source comes with an update"));
            else
                out.add(new Finding("setup:" + id, 2, title, s.optString("why") + (detail.isEmpty() ? "" : " Last: " + detail + "."),
                    "Continue setup where it stopped", true, null));
        }
        /* 5 Termux's search by meaning (only once Termux's part is set up) */
        /* 3.0.10: search by meaning is kept running by Core itself (keepSearch), in either mode, without a word; it is
           shown here only when starting it failed, with what Termux said */
        String sWhy = prefs(c).getString("searchWhy", "");
        if (termuxReady && !sWhy.isEmpty() && !(up(8085) && up(8086)))
            out.add(new Finding("search", 2, "Search by meaning could not be started.", "Core keeps it running by itself; " + (sWhy.matches("(?s).*[A-Za-z0-9].*") ? "this time Termux said: " + sWhy.trim() : "this time Termux gave no answer: it may not be running, or Meridian may not be allowed to run commands in it (Core's helper or Termux's permission).") + " Plain word search still works.",
                "Try to start it again in Termux and wait until it answers", true, null));
        /* 6 Termux's run permission */
        try {
            c.getPackageManager().getPackageInfo("com.termux", 0);
            if (c.checkSelfPermission("com.termux.permission.RUN_COMMAND") != android.content.pm.PackageManager.PERMISSION_GRANTED)
                out.add(new Finding("termuxperm", 2, "Core may not start Termux jobs.", "Models, search and Parallel's sandbox all run in Termux.", null, false,
                    "Android Settings › Apps › Meridian Core › Permissions › Additional permissions › Run commands in Termux"));
        } catch (Throwable notInstalled) { }
        /* 7 apps that stopped, not seen yet */
        long seen = crashSeen(c), newest = 0; int n = 0; String first = null;
        try {
            for (String v : FamilyDataProvider.values(c, "crash")) {
                JSONObject r = new JSONObject(v); long at = r.optLong("at");
                if (at <= seen || System.currentTimeMillis() - at > CRASH_DAYS) continue;
                n++; if (at > newest) { newest = at; first = name(r.optString("app")) + " " + r.optString("what"); }
            }
        } catch (Throwable ignored) { }
        if (n > 0)
            out.add(new Finding("crash", 1, n == 1 ? "An app stopped: " + Mind.clip(first, 140) + "." : n + " times an app stopped this week. Last: " + Mind.clip(first, 120) + ".",
                "Android's own reason is kept in that app's Flight recorder (the orb › Flight recorder). Tell me if it happens again.",
                "Mark as seen", false, null));
        /* 8 every other error the suite reported in the last day: failed jobs of all five apps, the event log, the crash
              records' text. Each goes through the catalogue (MaintRules); the same error repeated shows once. */
        errors(c, out);
        /* 9 3.0.15: apps whose Basic Maintainer is out of step with Core (Roster): it must open once with the new code.
              A crash is already item 7, so DEGRADED is only on tlm.roster; only the owner can open an app, so no repair. */
        JSONObject ro = roster(c).optJSONObject("apps");
        if (ro != null) for (String app : FAMILY) {
            JSONObject a = ro.optJSONObject(app);
            if (a != null && "STALE".equals(a.optString("status")))
                out.add(new Finding("roster:" + app, 1, name(app) + " is out of step with Core.", a.optString("why") + ".", null, false,
                    "Open " + name(app) + " once (update the family together if it is on another release)"));
            /* 3.0.30: part of the app's page did not start (a script not found, or stopped with an error while starting).
               The app works without that part, but that feature is off, so it is said here and not left silent. */
            JSONArray miss = a == null ? null : a.optJSONArray("miss");
            if (miss != null && miss.length() > 0 && "DEGRADED".equals(a.optString("status")))
                out.add(new Finding("roster-miss:" + app, 1, name(app) + ": " + (miss.length() == 1 ? "one part" : miss.length() + " parts") + " of the app did not start.",
                    a.optString("why") + ". The rest of " + name(app) + " works; what those parts do is off until they start.", null, false,
                    "Update " + name(app) + " to a complete build of this release (its Flight recorder has the error)"));
        }
        /* 3.0.32 the pulse: a node with a cadence that is late or has never run, and any node that failed, with its real repair
           when it has one (otherwise the manual's answer). A node whose repair already has its own finding is not said twice. */
        try {
            java.util.Set<String> said = new java.util.HashSet<>();
            for (Finding f : out) said.add(f.id);
            JSONArray nodes = Beat.all(c);
            for (int i = 0; i < nodes.length(); i++) out.addAll(beatFindings(nodes.optJSONObject(i), said));
        } catch (Throwable t) { android.util.Log.w("MeridianMaint", "the pulse was not read", t); }
        return out;
    }

    /**
     * 3.0.32 the repairs' score from Trust Ledger rows (event, decision): how many worked (PASS), did not (FAIL), are not
     * known yet (UNRESOLVED), were not allowed (BLOCKED) or met a broken tool (INFRASTRUCTURE_ERROR). A later confirmation
     * (maint.verify PASS) moves one UNRESOLVED to worked. pure, tested
     */
    static JSONObject repairScore(List<JSONObject> rows) throws Exception {
        int pass = 0, fail = 0, open = 0, blocked = 0, broken = 0, later = 0;
        for (JSONObject r : rows) {
            String d = r.optString("decision");
            if ("maint.verify".equals(r.optString("event"))) { if ("PASS".equals(d)) later++; continue; }
            if ("PASS".equals(d)) pass++; else if ("FAIL".equals(d)) fail++; else if ("UNRESOLVED".equals(d)) open++;
            else if ("BLOCKED".equals(d)) blocked++; else broken++;
        }
        later = Math.min(later, open);
        int worked = pass + later, tried = worked + fail + (open - later);
        return new JSONObject().put("days", 30).put("worked", worked).put("failed", fail).put("open", open - later).put("blocked", blocked).put("broken", broken)
            .put("rate", tried == 0 ? JSONObject.NULL : (Object) Math.round(100.0 * worked / tried));
    }

    /** the finding for one judged node (Beat.all): LATE and NEVER are worth a look, FAILING needs the owner (pure, tested) */
    static List<Finding> beatFindings(JSONObject n, java.util.Set<String> said) {
        List<Finding> out = new ArrayList<>();
        if (n == null || n.isNull("say")) return out;
        String st = n.optString("state"), repair = n.optString("repair", "");
        if (!repair.isEmpty() && said.contains(repair)) return out;
        String fix = repair.isEmpty() ? null : FIX_TEXT.get(repair);
        out.add(new Finding("beat:" + n.optString("id"), "FAILING".equals(st) ? 2 : 1, n.optString("say"), n.optString("manual"),
            fix, false, fix == null ? "Ask Aurora about " + n.optString("name") : null));
        return out;
    }

    /* ---------------------------------------------------------------- 3.0.15 the family roster (Roster.java) */

    static final String[] FAMILY = { "chat", "gaming", "parallel", "nullcloud" };
    private static String lastRoster = "";

    /**
     * Every app's check-in (tlm.app.<app>) judged against what Android says is installed, Core's own release and port
     * topology, the owner's helper switches (prm.suite) and Core's crash records. Published on tlm.roster when it changed;
     * each change of an app's status is a Trust Ledger record (roster.status). Called when an app checks in
     * (FamilyDataProvider) and on every look.
     */
    public static JSONObject roster(Context c) {
        /* its own lock, not Maintenance's: auto() may hold that for minutes (setup), and an app's check-in must not wait */
        synchronized (ROSTER_LOCK) { return rosterLocked(c); }
    }
    private static final Object ROSTER_LOCK = new Object();

    private static JSONObject rosterLocked(Context c) {
        JSONObject o = new JSONObject();
        try {
            long now = System.currentTimeMillis(), coreCode = 0; String coreName = "";
            android.content.pm.PackageManager pm = c.getPackageManager();
            try { android.content.pm.PackageInfo me = pm.getPackageInfo(c.getPackageName(), 0); coreCode = me.getLongVersionCode(); coreName = me.versionName == null ? "" : me.versionName; }
            catch (android.content.pm.PackageManager.NameNotFoundException e) { android.util.Log.w("MeridianRoster", "Core cannot read its own package", e); }
            java.util.Map<String, Long> crashes = new java.util.HashMap<>();
            for (String v : FamilyDataProvider.values(c, "crash")) {
                try { JSONObject r = new JSONObject(v); String a = r.optString("app"); long at = r.optLong("at"); if (at > (crashes.containsKey(a) ? crashes.get(a) : 0L)) crashes.put(a, at); }
                catch (org.json.JSONException bad) { android.util.Log.w("MeridianRoster", "a crash record is not JSON; skipped"); }
            }
            JSONObject helpers = null;
            String suite = FamilyDataProvider.portData(c, "prm.suite", null);
            if (suite != null) { try { helpers = new JSONObject(suite).optJSONObject("helpers"); } catch (org.json.JSONException bad) { helpers = null; } }
            JSONObject apps = new JSONObject();
            SharedPreferences sp = prefs(c);
            for (String app : FAMILY) {
                Roster.Facts f = new Roster.Facts();
                try {
                    android.content.pm.PackageInfo pi = pm.getPackageInfo(com.meridian.core.data.PortRules.pkgOf(app), 0);
                    f.installed = true; f.versionCode = pi.getLongVersionCode(); f.versionName = pi.versionName == null ? "" : pi.versionName; f.lastUpdate = pi.lastUpdateTime;
                } catch (android.content.pm.PackageManager.NameNotFoundException notInstalled) { f.installed = false; }
                String ci = FamilyDataProvider.portData(c, "tlm.app." + app, null);
                if (ci != null) { try { f.checkin = new JSONObject(ci); } catch (org.json.JSONException bad) { f.checkin = null; } }
                f.lastCrash = crashes.containsKey(app) ? crashes.get(app) : 0L;
                Boolean h = helpers == null || !helpers.has(app) ? null : helpers.optBoolean(app, true);
                Roster.Verdict v = Roster.judge(f, coreCode, com.meridian.core.data.PortRules.topo(), h, now);
                apps.put(app, new JSONObject().put("status", v.status.name()).put("synced", v.synced()).put("why", Mind.clip(v.why, 290))
                    .put("seen", v.seen).put("version", Mind.clip(f.versionName, 24)).put("mods", Roster.modules(f.checkin))
                    .put("miss", Roster.missing(f.checkin)));
                String was = sp.getString("roster:" + app, "");
                if (!was.equals(v.status.name())) {
                    sp.edit().putString("roster:" + app, v.status.name()).apply();
                    ledger(c, "roster.status", "core", app, (was.isEmpty() ? "?" : was) + "->" + v.status.name(), v.why);
                }
            }
            o.put("at", now).put("topo", com.meridian.core.data.PortRules.topo()).put("core", Mind.clip(coreName, 24)).put("apps", apps);
            String same = apps.toString();
            if (!same.equals(lastRoster)) {
                android.os.Bundle r = FamilyDataProvider.publish(c, "tlm.roster", o.toString());
                if (r.getString("err") != null) android.util.Log.w("MeridianRoster", "tlm.roster refused: " + r.getString("err"));
                else lastRoster = same;
            }
        } catch (org.json.JSONException e) {
            android.util.Log.w("MeridianRoster", "roster not built", e);
        }
        return o;
    }

    static final String[] APPS = { "core", "chat", "gaming", "parallel", "nullcloud" };

    /** One error the suite reported: where it came from, when, its text. */
    static final class Err { final String from, text; final long at; Err(String from, long at, String text) { this.from = from; this.at = at; this.text = text; } }

    static List<Err> recentErrors(Context c) {
        List<Err> all = new ArrayList<>();
        /* "errSeen" (one time for every error) was written by repairs before 3.0.32; it is only read now, for what was seen then */
        long since = Math.max(System.currentTimeMillis() - DAY, prefs(c).getLong("errSeen", 0));
        for (String app : APPS) {
            try {
                for (String env : FamilyDataProvider.values(c, "port.tlm.work." + app)) {
                    JSONObject e = new JSONObject(env), d = e.optJSONObject("data"); if (d == null) continue;
                    long at = d.optLong("at", e.optLong("at")); if (at <= since) continue;
                    String s = d.optString("state"); String text = d.optString("err") + "\n" + d.optString("text");
                    boolean failed = "error".equals(s) || "timeout".equals(s) || ("done".equals(s) && d.optInt("code") != 0);
                    if (failed) all.add(new Err(name(app) + " · " + d.optString("kind", "job"), at, "timeout".equals(s) && text.trim().isEmpty() ? "timed out" : text));
                }
            } catch (Throwable ignored) { }
        }
        try {
            for (String env : FamilyDataProvider.values(c, "port.evr.log")) {
                JSONObject e = new JSONObject(env), d = e.optJSONObject("data"); if (d == null) continue;
                long at = e.optLong("at"); String lv = d.optString("level", "info");
                if (at > since && ("error".equals(lv) || "warn".equals(lv))) all.add(new Err(name(e.optString("from")) + " · log", at, d.optString("what")));
            }
        } catch (Throwable ignored) { }
        try {
            for (String v : FamilyDataProvider.values(c, "crash")) {
                JSONObject r = new JSONObject(v); long at = r.optLong("at"); if (at <= since) continue;
                all.add(new Err(name(r.optString("app")) + " · stopped", at, r.optString("what") + "\n" + r.optString("android")));
            }
        } catch (Throwable ignored) { }
        return all;
    }

    private static void errors(Context c, List<Finding> out) {
        java.util.Map<String, Integer> count = new java.util.LinkedHashMap<>();
        java.util.Map<String, Err> last = new java.util.HashMap<>();
        java.util.Map<String, MaintRules.Rule> rule = new java.util.HashMap<>();
        for (Err e : recentErrors(c)) {
            MaintRules.Rule r = MaintRules.match(e.text);
            if (r == null && e.from.endsWith("· stopped")) continue;   /* a crash with no known cause is already shown by 7 */
            String key = r != null ? "err:" + r.key : "err:?" + Integer.toHexString(MaintRules.sameAs(e.text).hashCode());
            if (!stillShown(e.at, prefs(c).getLong(seenKey(key), 0))) continue;   /* repaired: only this error, not every other one */
            count.put(key, count.containsKey(key) ? count.get(key) + 1 : 1);
            if (!last.containsKey(key) || last.get(key).at < e.at) last.put(key, e);
            if (r != null) rule.put(key, r);
        }
        java.util.Set<String> have = new java.util.HashSet<>(); for (Finding f : out) have.add(f.id);
        for (String key : count.keySet()) {
            Err e = last.get(key); MaintRules.Rule r = rule.get(key); int n = count.get(key);
            String times = n == 1 ? "" : " (" + n + " times today)";
            if (r != null) {
                if (r.fix != null && have.contains(r.fix)) continue;   /* the same problem is already listed with its repair */
                out.add(new Finding(key, r.fix != null ? 2 : 1, r.plain + times, "Seen in " + e.from + ": " + MaintRules.gist(e.text),
                    r.fix == null ? null : FIX_TEXT.get(r.fix), r.fix != null, r.where));
            } else {
                out.add(new Finding(key, 1, "An error Core does not know yet" + times + ".", "Seen in " + e.from + ": " + MaintRules.gist(e.text)
                    + " Core will not guess at a repair. If it keeps coming back, copy it to the owner so a rule can be added.", null, false, "Leave it, or copy the text from the Flight recorder"));
            }
        }
    }

    /** the time an error's repair ran (per error key; 3.0.32) */
    static String seenKey(String key) { return "errSeen:" + key; }
    /** an error is shown when it came after the last repair of that same error */
    static boolean stillShown(long errorAt, long repairedAt) { return errorAt > repairedAt; }

    static final java.util.Map<String, String> FIX_TEXT = new java.util.HashMap<>();
    static {
        FIX_TEXT.put("storage", "Run the Caretaker's upkeep: it compacts the knowledge and gives space back (your files are never touched)");
        FIX_TEXT.put("deepcheck", "Check the knowledge database and the Trust Ledger");
        FIX_TEXT.put("care", "Run the Caretaker's upkeep now");   /* 3.0.32: the pulse offers it when the Caretaker is late */
        FIX_TEXT.put("search", "Start search by meaning again in Termux and wait until it answers");
        FIX_TEXT.put("termuxagain", "Run Termux's part of setup again: it reinstalls what is missing (models already on the phone stay)");
        FIX_TEXT.put("setup", "Continue setup: a damaged download is fetched again and checked");
    }

    /* ---------------------------------------------------------------- repair */

    /**
     * Repair one problem (you tapped it, or Core in read-write). The result is checked by looking again.
     * 3.0.15: every repair answers and records a Recovery.Outcome (PASS, FAIL, UNRESOLVED, BLOCKED, INFRASTRUCTURE_ERROR)
     * with a request id, the target, who approved it and the attempt against the daily bound. A repair that only starts
     * something (Termux's setup again, setup continues) is UNRESOLVED until a later look, never "repaired". Core's own
     * call is checked against the policy here as well as in auto(): outside it, BLOCKED.
     */
    /** 3.0.15: repairs running now (id -> {since, step}), so the page shows progress and a second tap starts nothing twice */
    static final java.util.concurrent.ConcurrentHashMap<String, JSONObject> BUSY = new java.util.concurrent.ConcurrentHashMap<>();
    static void progress(String id, String step) {
        JSONObject b = BUSY.get(id); if (b == null || step == null || step.isEmpty()) return;
        try { b.put("step", step); } catch (org.json.JSONException ignored) { }
    }

    public static JSONObject repair(Context c, String id, String by) {
        JSONObject busy = new JSONObject();
        try { busy.put("since", System.currentTimeMillis()).put("by", by).put("step", "starting"); } catch (org.json.JSONException ignored) { }
        if (BUSY.putIfAbsent(id, busy) != null) {
            JSONObject r = new JSONObject();
            try { r.put("ok", false).put("busy", true).put("why", "this repair is already running"); } catch (org.json.JSONException ignored) { }
            return r;
        }
        try { return repairOnce(c, id, by); } finally { BUSY.remove(id); publish(c); }
    }

    private static JSONObject repairOnce(Context c, String id, String by) {
        JSONObject r = new JSONObject();
        String req = "m-" + Long.toString(System.currentTimeMillis(), 36);
        boolean byCore = "core".equals(by);
        String approval = byCore ? "auto (read-write mode)" : "owner tap";
        try {
            if (byCore && !autoAllowed(mode(c), Constitution.suspended(c), true, tries(c, id))) {
                Recovery.Outcome o = Recovery.Outcome.BLOCKED;
                ledger(c, "maint.repair", by, id, o.name(), Recovery.record(req, id, "-", approval, o, tries(c, id), MAX_AUTO_PER_DAY, "outside the policy: mode, suspension or the daily bound"));
                return r.put("ok", false).put("outcome", o.name()).put("why", "Core may not repair this by itself now");
            }
            String note;
            boolean searchLoading = false;
            if (id.startsWith("beat:")) {
                /* 3.0.32 a node of the pulse: its own real repair (Organism), or none, and then the manual's answer stands */
                String fix = Beat.repairOf(id.substring(5));
                if (fix.isEmpty()) return r.put("ok", false).put("why", "This part has no repair of its own; Aurora has the answer");
                JSONObject inner = repair(c, fix, by);
                String io = inner.optString("outcome", inner.optBoolean("ok") ? "PASS" : "FAIL");
                ledger(c, "maint.repair", by, id, io, "req=" + req + "; target=" + id + "; action=" + fix + "; approval=" + approval + "; outcome=" + io);
                publish(c);
                return inner;
            }
            boolean fromErr = id.startsWith("err:");
            if (fromErr) {
                /* an error from the catalogue: its rule's repair; afterwards the errors seen so far count as handled */
                MaintRules.Rule rule = null;
                for (MaintRules.Rule x : MaintRules.RULES) if (id.equals("err:" + x.key)) rule = x;
                if (rule == null || rule.fix == null) return r.put("ok", false).put("why", "Core has no repair for this; see where to tap");
                JSONObject inner = repair(c, rule.fix, by);
                /* 3.0.32: only this error counts as handled; before, one repair hid every other error of the day */
                prefs(c).edit().putLong(seenKey(id), System.currentTimeMillis()).apply();
                String io = inner.optString("outcome", inner.optBoolean("ok") ? "PASS" : "FAIL");
                ledger(c, "maint.repair", by, id, io, "req=" + req + "; target=" + id + "; action=" + rule.fix + "; approval=" + approval + "; outcome=" + io);
                if (byCore) prefs(c).edit().putInt(triesKey(id), tries(c, id) + 1).apply();
                publish(c);
                return inner;
            }
            if ("termuxagain".equals(id)) { com.meridian.core.setup.MeridianSetup.INSTANCE.redoTermux(c); note = "Termux's part runs again"; }
            else if ("setup".equals(id)) { com.meridian.core.setup.MeridianSetup.INSTANCE.tick(c, false); note = "setup continues"; }
            else if ("storage".equals(id) || "care".equals(id)) { Caretaker.run(c, false, true); note = "upkeep ran"; }
            else if ("recovery".equals(id) || "degraded".equals(id) || "deepcheck".equals(id)) { JSONObject h = Health.deepCheck(c); note = "deep check: " + h.optString("state"); }
            else if (id.startsWith("setup:")) note = setupResult(c, id.substring(6));
            else if ("search".equals(id)) {
                String w = startSearch(c);
                if (OFF.equals(w)) { prefs(c).edit().putString("searchWhy", "").putLong("searchOffAt", System.currentTimeMillis()).apply(); w = null; note = "search by meaning is turned off by you (Chat › Tweaks › Search model); nothing to repair"; }
                else { prefs(c).edit().putString("searchWhy", w == null ? "" : w).apply();
                note = w == null ? "search answers again (a real search came back)" : w; }
                if (w != null && w.startsWith(STILL_LOADING)) searchLoading = true;
            }
            else if ("crash".equals(id)) { seeCrashes(c); note = "marked as seen"; }
            else return r.put("ok", false).put("why", "Core has no repair for this; see where to tap");
            Boolean still = Boolean.FALSE;
            /* setup repairs report what setup itself says after it ran (setupResult waits for it), never "worked" on starting */
            if (id.startsWith("setup:")) still = !note.startsWith("done");
            /* these only start work that runs on; nothing has rechecked it yet: UNRESOLVED (the next look decides) */
            else if ("termuxagain".equals(id) || "setup".equals(id) || searchLoading) still = null;
            else for (Finding f : look(c)) if (f.id.equals(id)) still = Boolean.TRUE;
            Recovery.Outcome o = Recovery.of(true, false, false, true, still);
            boolean ok = o == Recovery.Outcome.PASS;
            int attempt = byCore ? tries(c, id) + 1 : tries(c, id);
            ledger(c, "maint.repair", by, id, o.name(), Recovery.record(req, id, id, approval, o, attempt, MAX_AUTO_PER_DAY, note));
            if (byCore) prefs(c).edit().putInt(triesKey(id), attempt).apply();
            prefs(c).edit().putString("last:" + id, new JSONObject().put("at", System.currentTimeMillis()).put("by", by).put("ok", ok).put("outcome", o.name()).put("req", req).put("note", note).toString()).apply();
            r.put("ok", ok).put("outcome", o.name()).put("note", o == Recovery.Outcome.UNRESOLVED ? note + "; not checked yet" : note);
        } catch (Exception t) {
            Recovery.Outcome o = Recovery.Outcome.INFRASTRUCTURE_ERROR;
            ledger(c, "maint.repair", by, id, o.name(), Recovery.record(req, id, id, approval, o, tries(c, id), MAX_AUTO_PER_DAY, String.valueOf(t.getMessage())));
            android.util.Log.w("MeridianMaint", "repair " + id + " could not run", t);
            try { r.put("ok", false).put("outcome", o.name()).put("why", String.valueOf(t.getMessage())); } catch (org.json.JSONException ignored) { /* the answer object only; the ledger has the record */ }
        }
        publish(c);
        return r;
    }

    /** "Leave it": hidden until it changes or a day passes. Written to the ledger like a repair. */
    public static void leave(Context c, String id) {
        prefs(c).edit().putLong("left:" + id, System.currentTimeMillis()).apply();
        if ("crash".equals(id)) seeCrashes(c);
        ledger(c, "maint.leave", "owner", id, "left as it is", "Leave it on Core's page");
        publish(c);
    }

    /** read-write: repair the safe ones by itself (Core's start, the Caretaker's runs). One at a time, never on the UI thread. */
    public static synchronized void auto(Context c) {
        try {
            String m = mode(c); boolean sus = Constitution.suspended(c);
            if (!WRITE.equals(m) || sus) { publish(c); return; }
            for (Finding f : look(c)) if (autoAllowed(m, sus, f.auto && f.fix != null, tries(c, f.id))) repair(c, f.id, "core");
        } catch (RuntimeException e) { android.util.Log.w("MeridianMaint", "automatic repairs stopped", e); }
        publish(c);
    }

    /** continue setup, then wait (3 minutes at most) for that step to stop running: its state is the repair's result */
    private static String setupResult(Context c, String step) throws InterruptedException {
        com.meridian.core.setup.MeridianSetup S = com.meridian.core.setup.MeridianSetup.INSTANCE;
        S.tick(c, false);
        long t0 = System.currentTimeMillis(); String st = "", detail = "";
        while (System.currentTimeMillis() - t0 < 180_000) {
            Thread.sleep(2000);
            JSONArray a = S.stateJson(c).optJSONArray("steps"); if (a == null) continue;
            for (int i = 0; i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null && step.equals(x.optString("id"))) { st = x.optString("state"); detail = x.optString("detail", ""); } }
            if (!"running".equals(st) && !"waiting".equals(st) && System.currentTimeMillis() - t0 > 4000) break;
        }
        return "running".equals(st) ? "still running after 3 minutes (setup goes on)" : st + (detail.isEmpty() ? "" : ": " + detail);
    }

    /* ---------------------------------------------------------------- the page */

    public static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try {
            int need = 0, worth = 0; JSONArray items = new JSONArray(), left = new JSONArray();
            String m = mode(c); boolean sus = Constitution.suspended(c);
            for (Finding f : look(c)) {
                JSONObject j = f.json();
                String last = prefs(c).getString("last:" + f.id, null); if (last != null) j.put("last", new JSONObject(last));
                int t = tries(c, f.id);
                JSONObject b = BUSY.get(f.id); if (b != null) j.put("busy", new JSONObject(b.toString()));
                j.put("triesToday", t).put("autoNow", autoAllowed(m, sus, f.auto && f.fix != null, t));
                if (System.currentTimeMillis() - prefs(c).getLong("left:" + f.id, 0) < DAY) { left.put(j); continue; }
                if (f.level >= 2) need++; else worth++;
                items.put(j);
            }
            JSONObject busy = new JSONObject();
            for (java.util.Map.Entry<String, JSONObject> e : BUSY.entrySet()) busy.put(e.getKey(), new JSONObject(e.getValue().toString()));
            /* the last repair of each problem, also once it is gone from the list: the page shows its outcome */
            JSONObject lastAll = new JSONObject();
            for (java.util.Map.Entry<String, ?> e : prefs(c).getAll().entrySet())
                if (e.getKey().startsWith("last:") && e.getValue() instanceof String) try { lastAll.put(e.getKey().substring(5), new JSONObject((String) e.getValue())); } catch (Exception ignored) { }
            o.put("busy", busy).put("last", lastAll);
            /* 3.0.32 a repair that ended UNRESOLVED gets its answer later: when its problem is gone from Health, the Trust Ledger
               records that it held (maint.verify PASS, the same req), once */
            java.util.Set<String> shown = new java.util.HashSet<>();
            for (int i = 0; i < items.length(); i++) shown.add(items.getJSONObject(i).optString("id"));
            java.util.Iterator<String> ks = lastAll.keys();
            while (ks.hasNext()) {
                String id = ks.next(); JSONObject l = lastAll.getJSONObject(id);
                if (!"UNRESOLVED".equals(l.optString("outcome")) || shown.contains(id)) continue;
                ledger(c, "maint.verify", "core", id, "PASS", "req=" + l.optString("req") + "; the problem is gone since the repair; outcome=PASS (confirmed later)");
                l.put("outcome", "PASS").put("confirmed", System.currentTimeMillis());
                prefs(c).edit().putString("last:" + id, l.toString()).apply();
            }
            /* 3.0.32 what the repairs really did, from the Trust Ledger: the last 30 days, a later confirmation counted as a pass */
            try { o.put("repairs", repairScore(Mind.sql(c, "SELECT event, decision FROM trust WHERE (event='maint.repair' OR event='maint.verify') AND at>?",
                new Object[] { System.currentTimeMillis() - 30 * DAY }, "event", "decision"))); } catch (Throwable t) { android.util.Log.w("MeridianMaint", "repair score", t); }
            /* 3.0.32 the pulse of every node, for the page's graph and Aurora */
            try { o.put("pulse", Beat.all(c)); } catch (Throwable t) { android.util.Log.w("MeridianMaint", "pulse", t); }
            o.put("ok", true).put("mode", m).put("suspended", sus).put("summary", summary(need, worth)).put("needYou", need).put("worthALook", worth)
                .put("items", items).put("left", left).put("at", System.currentTimeMillis());
        } catch (Throwable t) { try { o.put("ok", false).put("why", String.valueOf(t.getMessage())); } catch (Throwable ignored) { } }
        return o;
    }

    static void publish(Context c) {
        try { FamilyDataProvider.write(c, "health", "maint", state(c).toString()); } catch (Throwable ignored) { }
    }

    /* ---------------------------------------------------------------- helpers */

    /** one "seen" for crashes, shared with every app's Deck (Core data health/crashSeen) */
    static long crashSeen(Context c) {
        long d = 0; try { d = Long.parseLong(FamilyDataProvider.read(c, "health", "crashSeen")); } catch (Throwable ignored) { }
        return Math.max(prefs(c).getLong("crashSeen", 0), d);
    }
    static void seeCrashes(Context c) {
        long now = System.currentTimeMillis();
        prefs(c).edit().putLong("crashSeen", now).apply();
        try { FamilyDataProvider.write(c, "health", "crashSeen", String.valueOf(now)); } catch (Throwable ignored) { }
    }

    private static String triesKey(String id) { return "tries:" + id + ":" + (System.currentTimeMillis() / DAY); }
    static int tries(Context c, String id) { return prefs(c).getInt(triesKey(id), 0); }

    private static void ledger(Context c, String event, String actor, String subject, String decision, String reason) {
        try { synchronized (Mind.class) { Mind.db(c); Mind.ledger(event, actor, subject, decision, Mind.clip(reason, 200)); } } catch (Throwable ignored) { }
    }

    private static boolean up(int port) {
        HttpURLConnection h = null;
        try { h = (HttpURLConnection) new URL("http://127.0.0.1:" + port + "/health").openConnection(); h.setConnectTimeout(700); h.setReadTimeout(1500); return h.getResponseCode() == 200; }
        catch (Throwable t) { return false; } finally { if (h != null) h.disconnect(); }
    }

    /**
     * 3.0.10: search by meaning (the 0.6B in Termux, ports 8085 and 8086) always on, like the fixer needs it: when Core
     * opens and when it comes back to the front (at most every 5 minutes), down means started again, in silence. Only a
     * failed start is remembered, with Termux's own words, and shown in Health. Never on the UI thread.
     */
    public static void keepSearch(Context c) {
        try {
            SharedPreferences p = prefs(c);
            if (System.currentTimeMillis() - p.getLong("searchLook", 0) < 5 * 60_000) return;
            /* 3.0.32 turned off by the owner (Chat › Tweaks › Search model): Core leaves it off; it looks again only every 30 minutes
               (Chat starts it itself the moment it is turned back on) */
            if (System.currentTimeMillis() - p.getLong("searchOffAt", 0) < 30 * 60_000) return;
            p.edit().putLong("searchLook", System.currentTimeMillis()).apply();
            try { c.getPackageManager().getPackageInfo("com.termux", 0); } catch (Throwable notThere) { return; }
            if (c.checkSelfPermission("com.termux.permission.RUN_COMMAND") != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
            if (up(8085) && up(8086)) {
                Beat.mark(c, "core.search", true, 0, "both servers answer", null);   /* 3.0.32 the pulse */
                if (!p.getString("searchWhy", "").isEmpty()) { p.edit().putString("searchWhy", "").apply(); publish(c); }
                return;
            }
            if (BUSY.containsKey("search")) return;
            long t0 = System.currentTimeMillis();
            String why = startSearch(c);
            if (OFF.equals(why)) {
                Beat.mark(c, "core.search", true, System.currentTimeMillis() - t0, "turned off by you", null);
                p.edit().putLong("searchOffAt", System.currentTimeMillis()).putString("searchWhy", "").apply(); publish(c); return;
            }
            p.edit().putLong("searchOffAt", 0).apply();
            Beat.mark(c, "core.search", why == null || STILL_LOADING.equals(why), System.currentTimeMillis() - t0,
                why == null ? "started and answers" : STILL_LOADING.equals(why) ? "started, still loading" : "not started", why == null || STILL_LOADING.equals(why) ? null : why);
            p.edit().putString("searchWhy", why == null ? "" : why).apply();
            if (why != null) ledger(c, "maint.search", "core", "search by meaning", "not started", why);
            publish(c);
        } catch (Throwable ignored) { }
    }

    static final String STILL_LOADING = "still loading";
    /** 3.0.32 the starter's answer when the owner turned the search model off */
    static final String OFF = "off by you";
    private static final long SEARCH_WAIT_MS = 240_000;

    /**
     * 3.0.15: start search by meaning with Core's own starter (asset termux/search-up.sh = knowledge/pack/scripts/search-up.sh),
     * not the scripts an older setup left in Termux. It starts both servers detached and says READY only when an embedding
     * really comes back; before, the job's last line was an echo, so a start that never answered still ended "exit 0".
     * Progress goes to the page while it runs. null: it answers; else why not, in plain words.
     */
    private static String startSearch(Context c) throws InterruptedException {
        String id = "maint-search-" + System.currentTimeMillis();
        String script;
        try (java.io.InputStream in = c.getAssets().open("termux/search-up.sh")) {
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            script = b.toString("UTF-8");
        } catch (java.io.IOException e) { return "Core's search starter is missing from this build (" + e.getMessage() + ")."; }
        progress("search", "asking Termux to start it");
        c.startForegroundService(new Intent("com.meridian.core.WORK").setClassName(c.getPackageName(), "com.meridian.core.work.WorkService")
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", script).putExtra("stream", true));
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < SEARCH_WAIT_MS) {
            Thread.sleep(1500);
            String d = FamilyDataProvider.portData(c, "tlm.work.core", id);
            if (d == null) { if (System.currentTimeMillis() - t0 > 30_000) progress("search", "waiting for Termux to take the job"); continue; }
            try {
                JSONObject j = new JSONObject(d);
                String text = j.optString("text");
                String step = stepOf(text); if (step != null) progress("search", step + " · " + (System.currentTimeMillis() - t0) / 1000 + " s");
                if ("running".equals(j.optString("state"))) continue;
                String v = searchVerdict(text, j.optInt("code", -1), j.optString("err"));
                return v == null && !(up(8085) && up(8086)) ? "Termux said READY, but Core cannot reach it on 8085 and 8086." : v;
            } catch (org.json.JSONException ignored) { }
        }
        return up(8085) && up(8086) ? null : "Termux gave no answer in 4 minutes: open Termux once (so Android lets it run), then Repair again.";
    }

    /** the starter's last STEP / WAIT / OK line, for the page (null: nothing yet) */
    static String stepOf(String text) {
        String step = null;
        for (String l : String.valueOf(text).split("\n")) {
            l = l.trim();
            if (l.startsWith("STEP ")) step = l.replaceFirst("^STEP \\d+/\\d+ ", "");
            else if (l.startsWith("OK ")) step = l.substring(3);
            else if (l.startsWith("WAIT ") && step != null && !step.contains("loading")) step = step + " (loading the model)";
        }
        return step;
    }

    /** what the starter's output means: null = READY (exit 0); else the reason in plain words */
    static String searchVerdict(String text, int code, String err) {
        String t = String.valueOf(text);
        if (code == 0 && java.util.regex.Pattern.compile("(?m)^READY ").matcher(t).find()) return null;
        if (java.util.regex.Pattern.compile("(?m)^OFF ").matcher(t).find()) return OFF;
        return plainWhy(t + "\n" + (err == null ? "" : err));
    }

    /** Termux's answer in plain words */
    static String plainWhy(String out) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("LOW_RAM available_kb=(\\d+)").matcher(out);
        if (m.find()) return "the phone had only " + (Long.parseLong(m.group(1)) / 1024) + " MB of memory free; it needs 1 GB (close a model or a game, it starts again by itself).";
        if (out.contains("embedding model missing")) return "the 0.6B model is not in ~/models (Meridian setup brings it).";
        if (out.contains("search is not installed") || out.contains("llama-server not found")) return "its tools are not installed in Termux (Meridian setup installs them).";
        if (out.contains("is occupied")) return "another program uses port 8085.";
        m = java.util.regex.Pattern.compile("(?m)^UNRESOLVED still loading after (\\d+) s").matcher(out);
        if (m.find()) return STILL_LOADING + " after " + m.group(1) + " s: the model may answer a little later (Core looks again by itself).";
        if (java.util.regex.Pattern.compile("(?m)^KILLED ").matcher(out).find())
            return "Android stopped the search server while it was starting (nothing in its log). Turn on Developer options › Disable child process restrictions, then tap Repair again.";
        m = java.util.regex.Pattern.compile("(?m)^FAILED (.+)$").matcher(out);
        String failed = null; while (m.find()) failed = m.group(1).trim();
        if (failed != null && !failed.isEmpty()) { String g = MaintRules.gist(failed); return (g.isEmpty() ? failed : g) + "."; }
        /* only the job's own "exit N": the job ended without saying anything (never shown as Termux's answer) */
        String rest = out.replaceAll("(?m)^\\s*(FAILED\\s*)?$", "").replaceAll("(?m)^exit -?\\d+\\s*$", "").trim();
        if (rest.isEmpty()) {
            java.util.regex.Matcher x = java.util.regex.Pattern.compile("(?m)^exit (-?\\d+)").matcher(out);
            return "Termux ended the job without a result" + (x.find() ? " (exit " + x.group(1) + ")" : "") + ": the server did not answer.";
        }
        String last = MaintRules.gist(rest.replace("FAILED", "").trim());
        return last.isEmpty() ? "it did not answer." : last + ".";
    }

    private static String joined(JSONArray a) {
        if (a == null || a.length() == 0) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < a.length(); i++) b.append(i == 0 ? "" : "; ").append(a.optString(i));
        return b.append('.').toString();
    }
    private static long days(long at) { return Math.max(1, (System.currentTimeMillis() - at) / DAY); }
    private static String name(String app) {
        switch (app) { case "core": return "Core"; case "chat": return "Chat"; case "gaming": return "Gaming"; case "parallel": return "Parallel"; case "nullcloud": return "NullCloud"; default: return app; }
    }
}
