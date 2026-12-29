package com.meridian.core.care;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;

import com.meridian.core.constitution.ConstitutionApi;
import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;
import com.meridian.core.pulse.Beats;
import com.meridian.core.setup.MeridianSetup;
import com.meridian.core.survival.Survival;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import meridian.bus.ports.Ports;
import meridian.care.maintenance.RepairConfirmation;
import meridian.checks.health.Catalogue;
import meridian.checks.health.Recovery;
import meridian.checks.health.Roster;
import meridian.checks.health.SelfCheck;
import meridian.checks.health.SelfCheck.Finding;
import meridian.checks.pulse.Pulse;
import meridian.kernel.health.State;

/**
 * Automatic repair: what is wrong in the suite now (SelfCheck decides from the facts Core gathers here), the repairs Core
 * has, and in read-write mode the safe ones done by Core itself (at most three a day each, never while the owner suspended
 * autonomy). Every repair is a Trust Ledger record with its outcome (PASS, FAIL, UNRESOLVED, BLOCKED, INFRASTRUCTURE_ERROR);
 * an UNRESOLVED one is confirmed later when its problem is gone. Also the roster (is every app in step with Core, tlm.roster)
 * and search by meaning kept running in Termux. The page reads Core data health/maint. The old Core Maintenance's Android part.
 */
public final class Maintenance {
    private Maintenance() { }

    static final String STORE = "meridian-maint";
    static final Map<String, JSONObject> BUSY = new ConcurrentHashMap<>();
    static final Object ROSTER_LOCK = new Object();
    static String lastRoster = "";
    static final long DAY = SelfCheck.DAY;
    /** the pulse's nodes that have a repair of their own */
    static final Map<String, String> BEAT_REPAIR = new HashMap<>();
    static { BEAT_REPAIR.put("core.search", "search"); BEAT_REPAIR.put("core.caretaker", "care"); BEAT_REPAIR.put("core.deepcheck", "deepcheck"); }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    public static String mode(Context c) { return SelfCheck.READ.equals(prefs(c).getString("mode", SelfCheck.WRITE)) ? SelfCheck.READ : SelfCheck.WRITE; }   /* what Core can repair it repairs, unless the owner said to ask first */
    public static void setMode(Context c, String m) {
        String to = SelfCheck.WRITE.equals(m) ? SelfCheck.WRITE : SelfCheck.READ;
        prefs(c).edit().putString("mode", to).apply();
        ledger("maint.mode", "owner", "automatic repair", to, "set on Core's page");
        publish(c);
    }

    static void ledger(String event, String actor, String subject, String decision, String reason) {
        try { MindApi.recorder().record(event, actor, subject, decision, reason.length() > 200 ? reason.substring(0, 200) : reason); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "the event was not recorded", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /* ---------------------------------------------------------------- the facts */

    static SelfCheck.Facts facts(Context c) {
        SelfCheck.Facts f = new SelfCheck.Facts();
        long now = System.currentTimeMillis(); f.now = now;
        try {
            Map<String, Object> h = Survival.publish(c);
            f.survival = State.valueOf(String.valueOf(h.getOrDefault("state", "ONLINE")));
            List<String> rs = new ArrayList<>(); Object r = h.get("reasons"); if (r instanceof List) for (Object x : (List<?>) r) rs.add(String.valueOf(x));
            f.reasons = rs;
            Object ck = h.get("checked"); f.deepCheckedAt = ck instanceof Number ? ((Number) ck).longValue() : 0;
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "the survival state was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            JSONObject care = new JSONObject(Caretaker.last(c));
            JSONArray ran = care.optJSONObject("last") == null ? null : care.getJSONObject("last").optJSONArray("ran");
            List<String> failed = new ArrayList<>();
            if (ran != null) for (int i = 0; i < ran.length(); i++) if (!ran.getJSONObject(i).optBoolean("ok", true)) failed.add(ran.getJSONObject(i).optString("task") + ": " + ran.getJSONObject(i).optString("note"));
            f.careFailed = failed;
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            JSONObject setup = MeridianSetup.stateJson(c);
            JSONArray steps = setup.optJSONArray("steps");
            List<SelfCheck.SetupStep> ss = new ArrayList<>();
            if (steps != null) for (int i = 0; i < steps.length(); i++) { JSONObject s = steps.optJSONObject(i); if (s != null) ss.add(new SelfCheck.SetupStep(s.optString("id"), s.optString("title"), s.optString("state"), s.optString("detail", ""), s.optString("why"))); }
            f.setup = ss;
            JSONArray lines = setup.optJSONArray("lines");
            List<String[]> inv = new ArrayList<>();
            if (lines != null) for (int i = 0; i < lines.length(); i++) {
                JSONObject s = lines.optJSONObject(i);
                if (s != null) inv.add(new String[] { s.optString("id"), s.optString("state"), s.optString("words") });
            }
            f.inventory = inv;
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "an entry was not added", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try { c.getPackageManager().getPackageInfo("com.termux", 0); f.termuxInstalled = true; } catch (Throwable notInstalled) { f.termuxInstalled = false; }
        try { c.getPackageManager().getPackageInfo("com.termux.api", 0); f.termuxApi = true; } catch (Throwable notInstalled) { f.termuxApi = false; }
        f.termuxPermitted = c.checkSelfPermission("com.termux.permission.RUN_COMMAND") == PackageManager.PERMISSION_GRANTED;
        f.externalApps = MeridianSetup.externalApps(c);
        try {   /* Android 13+: the permission; before that, the app's own notification switch */
            android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            f.notifications = (android.os.Build.VERSION.SDK_INT < 33 || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED)
                && (nm == null || nm.areNotificationsEnabled());
        } catch (Throwable ignored) { f.notifications = true; }
        f.searchWhy = prefs(c).getString("searchWhy", ""); f.searchUp = searchUp();
        if (f.searchUp) try {   /* the search server's own reading of its build log (CorePorts.search: 8086's /health) */
            JSONObject b = new JSONObject(com.meridian.core.work.CorePorts.search(c)).optJSONObject("build");
            if (b != null && !b.optBoolean("running")) { f.indexProblem = b.optString("problem"); f.indexFix = f.indexProblem.isEmpty() ? "" : b.optString("fix"); }
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        List<SelfCheck.Crash> crashes = new ArrayList<>();
        for (String v : FamilyDataProvider.values(c, "crash")) try { JSONObject r = new JSONObject(v); crashes.add(new SelfCheck.Crash(r.optString("app"), r.optLong("at"), r.optString("what"))); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        f.crashes = crashes; f.crashSeen = crashSeen(c);
        f.errors = recentErrors(c);
        String stood = FamilyDataProvider.read(c, meridian.bus.ports.Standby.NS, "last");
        if (stood != null) try { JSONObject s = new JSONObject(stood); f.standbyAt = s.optLong("at"); f.standbySays = meridian.bus.ports.Standby.says(s.optLong("ms"), s.optInt("reads"), s.optInt("writes")); }
        catch (org.json.JSONException e) { android.util.Log.w("care.maintenance", "the stand-in's record was not JSON", e); }
        Map<String, Long> rep = new HashMap<>();
        for (Map.Entry<String, ?> e : prefs(c).getAll().entrySet()) if (e.getKey().startsWith("errSeen:") && e.getValue() instanceof Long) rep.put(e.getKey().substring(8), (Long) e.getValue());
        f.errorRepairedAt = rep;
        List<SelfCheck.AppState> apps = new ArrayList<>();
        JSONObject ro = roster(c).optJSONObject("apps");
        if (ro != null) for (String app : SelfCheck.FAMILY) {
            JSONObject a = ro.optJSONObject(app); if (a == null) continue;
            List<String> miss = new ArrayList<>(); JSONArray m = a.optJSONArray("miss"); if (m != null) for (int i = 0; i < m.length(); i++) miss.add(m.optString(i));
            apps.add(new SelfCheck.AppState(app, a.optString("status"), a.optString("why"), miss));
        }
        f.roster = apps;
        List<SelfCheck.Node> nodes = new ArrayList<>();
        for (String env : FamilyDataProvider.values(c, "port.tlm.beat")) {
            try {
                JSONObject d = new JSONObject(env).optJSONObject("data"); if (d == null) continue;
                Pulse.Beat b = Pulse.parse(d.toString()); if (b == null) continue;
                Pulse.State st = b.off ? Pulse.State.OFF : b.ok ? Pulse.State.OK : Pulse.State.FAILING;
                nodes.add(new SelfCheck.Node(b.id, b.id, st, SelfCheck.beatSay(st, b.note, b.err), BEAT_REPAIR.get(b.id), null));
            } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        f.pulse = nodes;
        List<SelfCheck.EngineDown> down = new ArrayList<>();
        for (String v : FamilyDataProvider.values(c, "engines.down")) try {
            JSONObject d = new JSONObject(v);
            down.add(new SelfCheck.EngineDown(d.optString("ask"), d.optString("app"), d.optString("why"), d.optLong("at"), d.optInt("n", 1)));
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "an engine's record was not JSON", ignored); }
        f.engines = down;
        try { com.meridian.core.pulse.CoreBoard.state(c, null, false); f.board = com.meridian.core.pulse.CoreBoard.facts(c); }
        catch (Throwable e) { android.util.Log.w("care.maintenance", "the Board was not read", e); }
        return f;
    }

    static List<SelfCheck.Err> recentErrors(Context c) {
        List<SelfCheck.Err> all = new ArrayList<>();
        long since = System.currentTimeMillis() - DAY;
        for (String[] a : Ports.APPS) {
            String app = a[0];
            for (Map.Entry<String, String> job : FamilyDataProvider.entries(c, "port.tlm.work." + app).entrySet()) {
                String env = job.getValue();
                try {
                    JSONObject e = new JSONObject(env), d = e.optJSONObject("data"); if (d == null) continue;
                    long at = d.optLong("at", e.optLong("at")); if (at <= since) continue;
                    String s = d.optString("state"), text = d.optString("err") + "\n" + d.optString("text");
                    if (SelfCheck.notAFault(d.optInt("code"), job.getKey())) continue;
                    boolean failed = "error".equals(s) || "timeout".equals(s) || ("done".equals(s) && d.optInt("code") != 0);
                    if (failed) all.add(new SelfCheck.Err(SelfCheck.name(app) + " · " + d.optString("kind", "job"), at, "timeout".equals(s) && text.trim().isEmpty() ? "timed out" : text));
                } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            }
        }
        for (String env : FamilyDataProvider.values(c, "port.evr.log")) {
            try {
                JSONObject e = new JSONObject(env), d = e.optJSONObject("data"); if (d == null) continue;
                long at = e.optLong("at"); String lv = d.optString("level", "info");
                if (at > since && ("error".equals(lv) || "warn".equals(lv))) all.add(new SelfCheck.Err(SelfCheck.name(e.optString("from")) + " · log", at, d.optString("what")));
            } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        for (String v : FamilyDataProvider.values(c, "crash")) {
            try { JSONObject r = new JSONObject(v); long at = r.optLong("at"); if (at > since) all.add(new SelfCheck.Err(SelfCheck.name(r.optString("app")) + " · stopped", at, r.optString("what") + "\n" + r.optString("android"))); }
            catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return all;
    }

    public static List<Finding> look(Context c) { return SelfCheck.look(facts(c)); }

    /* ---------------------------------------------------------------- the roster */

    /** every family app: in step with Core or not (tlm.roster); a change of status is a ledger record */
    public static JSONObject roster(Context c) { synchronized (ROSTER_LOCK) { return rosterLocked(c); } }

    private static JSONObject rosterLocked(Context c) {
        JSONObject o = new JSONObject();
        try {
            long now = System.currentTimeMillis(), coreCode = 0; String coreName = "";
            PackageManager pm = c.getPackageManager();
            try { PackageInfo me = pm.getPackageInfo(c.getPackageName(), 0); coreCode = me.getLongVersionCode(); coreName = me.versionName == null ? "" : me.versionName; } catch (PackageManager.NameNotFoundException ignored) { /* The package is not installed; that is the answer, not a fault. https://developer.android.com/reference/android/content/pm/PackageManager#getPackageInfo(java.lang.String,%20int) */ }
            Map<String, Long> crashes = new HashMap<>();
            for (String v : FamilyDataProvider.values(c, "crash")) try { JSONObject r = new JSONObject(v); String a = r.optString("app"); long at = r.optLong("at"); if (at > crashes.getOrDefault(a, 0L)) crashes.put(a, at); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            JSONObject helpers = null;
            String suite = FamilyDataProvider.portData(c, "prm.suite", null);
            if (suite != null) try { helpers = new JSONObject(suite).optJSONObject("helpers"); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            JSONObject apps = new JSONObject();
            SharedPreferences sp = prefs(c);
            for (String app : SelfCheck.FAMILY) {
                Roster.Facts f = new Roster.Facts();
                try { PackageInfo pi = pm.getPackageInfo(pkgOf(app), 0); f.installed = true; f.versionCode = pi.getLongVersionCode(); f.versionName = pi.versionName == null ? "" : pi.versionName; f.lastUpdate = pi.lastUpdateTime; }
                catch (PackageManager.NameNotFoundException notInstalled) { f.installed = false; }
                f.checkin = checkin(FamilyDataProvider.portData(c, "tlm.app." + app, null));
                f.lastCrash = crashes.getOrDefault(app, 0L);
                Boolean h = helpers == null || !helpers.has(app) ? null : helpers.optBoolean(app, true);
                Roster.Verdict v = Roster.judge(f, coreCode, Ports.TOPO, h, now);
                apps.put(app, new JSONObject().put("status", v.status.name()).put("synced", v.synced()).put("why", v.why.length() > 290 ? v.why.substring(0, 290) : v.why)
                    .put("works", com.meridian.core.work.WorkService.worksFor(app)).put("seen", v.seen).put("version", f.versionName).put("mods", new JSONArray(Roster.modules(f.checkin))).put("miss", new JSONArray(Roster.missing(f.checkin))));
                String was = sp.getString("roster:" + app, "");
                if (!was.equals(v.status.name())) { sp.edit().putString("roster:" + app, v.status.name()).apply(); ledger("roster.status", "core", app, (was.isEmpty() ? "?" : was) + "->" + v.status.name(), v.why); }
            }
            o.put("at", now).put("topo", Ports.TOPO).put("core", coreName).put("apps", apps);
            String same = apps.toString();
            if (!same.equals(lastRoster)) { android.os.Bundle r = FamilyDataProvider.publish(c, "tlm.roster", o.toString()); if (r == null || r.getString("err") == null) lastRoster = same; }
        } catch (Exception e) { android.util.Log.w("MeridianRoster", "roster not built", e); }
        return o;
    }
    static String pkgOf(String app) { for (String[] a : Ports.APPS) if (a[0].equals(app)) return a[1]; return app; }
    static Roster.CheckIn checkin(String json) {
        if (json == null) return null;
        try {
            JSONObject j = new JSONObject(json);
            List<Object> miss = new ArrayList<>(), mods = new ArrayList<>();
            JSONArray m = j.optJSONArray("miss"); if (m != null) for (int i = 0; i < m.length(); i++) miss.add(m.opt(i));
            JSONArray d = j.optJSONArray("mods"); if (d != null) for (int i = 0; i < d.length(); i++) mods.add(d.opt(i));
            return new Roster.CheckIn(j.optLong("at"), j.optString("topo", ""), j.has("helper") ? j.optBoolean("helper") : null, j.optBoolean("active"), miss, mods);
        } catch (Exception e) { return null; }
    }

    /* ---------------------------------------------------------------- repairs */

    static void progress(String id, String step) { JSONObject b = BUSY.get(id); if (b != null && step != null && !step.isEmpty()) try { b.put("step", step); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }

    public static JSONObject repair(Context c, String id, String by) {
        JSONObject busy = new JSONObject();
        try { busy.put("since", System.currentTimeMillis()).put("by", by).put("step", "starting"); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        if (BUSY.putIfAbsent(id, busy) != null) { JSONObject r = new JSONObject(); try { r.put("ok", false).put("busy", true).put("why", "this repair is already running"); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } return r; }
        try { return repairOnce(c, id, by); } finally { BUSY.remove(id); publish(c); }
    }

    /** Investigate: what Core has written down about one finding, as it stands: the finding, Core's decisions about it, and for a
        port what runs there now and the end of its own log. Read only; nothing is explained away and nothing is guessed. */
    public static JSONObject evidence(Context c, String id) throws Exception {
        StringBuilder t = new StringBuilder(); Finding hit = null;
        for (Finding f : look(c)) if (f.id.equals(id)) hit = f;
        if (hit != null) { t.append(hit.title).append('\n'); if (hit.why != null && !hit.why.isEmpty()) t.append(hit.why).append('\n'); }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\b(80[0-9]{2})\\b").matcher(id + " " + (hit == null ? "" : hit.title));
        int port = m.find() ? Integer.parseInt(m.group(1)) : 0;
        String about = port > 0 ? "port:" + port : id.replaceFirst("^(board|beat|err|setup|inv):", "").replaceFirst(".*[/:]", "");
        Object lines = com.meridian.core.ledger.CoreJournal.find(c, "", false, about, 12).get("lines");
        t.append("\n# Core's own decisions, newest first (").append(about).append(")\n");
        java.text.SimpleDateFormat day = new java.text.SimpleDateFormat("dd.MM. HH:mm:ss", java.util.Locale.ROOT); int n = 0;
        if (lines instanceof List) for (Object o : (List<?>) lines) if (o instanceof Map) {
            Map<?, ?> e = (Map<?, ?>) o; Object at = e.get("at"), w = e.get("words"), d = e.get("detail");
            t.append(at instanceof Number ? day.format(new java.util.Date(((Number) at).longValue())) + "  " : "").append(w == null ? "" : w).append(d == null || String.valueOf(d).isEmpty() ? "" : "  " + d).append('\n'); n++;
        }
        if (n == 0) t.append("none\n");
        if (port > 0) t.append("\n# Port ").append(port).append(" on the phone now\n").append(com.meridian.core.work.CorePorts.evidence(c, port)).append('\n');
        String s = t.toString().trim(); if (s.length() > 12000) s = s.substring(0, 12000);
        return new JSONObject().put("ok", true).put("id", id).put("port", port).put("text", s);
    }

    private static JSONObject repairOnce(Context c, String id, String by) {
        JSONObject r = new JSONObject();
        String req = "m-" + Long.toString(System.currentTimeMillis(), 36);
        boolean byCore = "core".equals(by);
        String approval = byCore ? "auto (read-write mode)" : "owner tap";
        try {
            if (byCore && !SelfCheck.autoAllowed(mode(c), ConstitutionApi.suspended(c), true, tries(c, id))) {
                Recovery.Outcome o = Recovery.Outcome.BLOCKED;
                ledger("maint.repair", by, id, o.name(), Recovery.record(req, id, "-", approval, o, tries(c, id), SelfCheck.MAX_AUTO_PER_DAY, "outside the policy: mode, suspension or the daily bound"));
                return r.put("ok", false).put("outcome", o.name()).put("why", "Core may not repair this by itself now");
            }
            if (id.startsWith("beat:") || id.startsWith("err:") || id.startsWith("board:")) {
                String fix;
                if (id.startsWith("beat:")) fix = BEAT_REPAIR.getOrDefault(id.substring(5), "");
                else if (id.startsWith("board:")) fix = SelfCheck.boardRepair(com.meridian.core.pulse.CoreBoard.facts(c), id);
                else { fix = ""; for (Catalogue.Rule x : Catalogue.RULES) if (id.equals("err:" + x.key) && x.fix != null) fix = x.fix; }
                if (fix.isEmpty()) return r.put("ok", false).put("why", id.startsWith("beat:") ? "This part has no repair of its own; Aurora has the answer" : "Core has no repair for this; see where to tap");
                JSONObject inner = repair(c, fix, by);
                if (id.startsWith("err:")) prefs(c).edit().putLong("errSeen:" + id, System.currentTimeMillis()).apply();   /* only this error counts as handled */
                String io = inner.optString("outcome", inner.optBoolean("ok") ? "PASS" : "FAIL");
                ledger("maint.repair", by, id, io, "req=" + req + "; target=" + id + "; action=" + fix + "; approval=" + approval + "; outcome=" + io);
                if (byCore && id.startsWith("err:")) prefs(c).edit().putInt(triesKey(id), tries(c, id) + 1).apply();
                return inner;
            }
            String[] govWhy = new String[1];
            long govLease = com.meridian.core.mem.CoreGovernor.acquire(c, "maint-repair:" + id,
                meridian.hardware.memoryguard.Governor.Rank.UPKEEP,
                meridian.hardware.memoryguard.Governor.Need.of(64, 0), true, 0L, govWhy);
            if (govLease == 0L) return r.put("ok", false).put("deferred", true).put("why", "Governor held back repair: " + govWhy[0]);
            try {
            String note; boolean searchLoading = false;
            if ("termuxagain".equals(id)) { MeridianSetup.redoTermux(c); note = "Termux's part runs again"; }
            /* one tap; Android asks the owner to confirm each install (update/setup TermuxInstall) */
            else if ("termux-missing".equals(id) || "termuxapi".equals(id)) {
                JSONObject t = new JSONObject(com.meridian.port.TermuxInstall.start(c));
                if (!t.optBoolean("ok", true)) return r.put("ok", false).put("why", t.optString("why", "the install did not start"));
                note = "Termux's install started; Android asks you to confirm it";
            }
            else if ("termuxperm".equals(id)) return r.put("ok", false).put("why", "Android asks for this on Core's own screen: Core › Health › Allow");
            else if ("notify".equals(id)) {
                c.startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE", c.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                note = "Android's notification settings for Core are open";
            }
            else if ("setup".equals(id) || id.startsWith("inv:")) { MeridianSetup.tick(c, false); note = "setup continues"; }
            else if ("storage".equals(id) || "care".equals(id)) { Caretaker.run(c, false, true); note = "upkeep ran"; }
            else if ("recovery".equals(id) || "degraded".equals(id) || "deepcheck".equals(id)) { note = "deep check: " + Survival.deepCheck(c).get("state"); }
            else if (id.startsWith("setup:")) note = setupResult(c, id.substring(6));
            else if ("search".equals(id)) {
                String w = startSearch(c);
                if (SelfCheck.OFF.equals(w)) { prefs(c).edit().putString("searchWhy", "").putLong("searchOffAt", System.currentTimeMillis()).apply(); w = null; note = "search by meaning is turned off by you (Chat › Tweaks › Search model); nothing to repair"; }
                else { prefs(c).edit().putString("searchWhy", w == null ? "" : w).apply(); note = w == null ? "search answers again (a real search came back)" : w; }
                if (w != null && w.startsWith(SelfCheck.STILL_LOADING)) searchLoading = true;
            }
            else if (id.startsWith("switch:")) {
                String why = com.meridian.core.settings.SettingsApi.turn(c, id.substring(7), true, by);
                if (why != null) return r.put("ok", false).put("why", why);
                note = "switched on";
            }
            else if ("supervisor".equals(id)) { com.meridian.core.supervisor.CoreSupervisor.restart(c); note = "the Supervisor looks again"; }
            else if (id.matches("port:\\d{4,5}")) {
                String why = com.meridian.core.supervisor.CoreSupervisor.again(c, Integer.parseInt(id.substring(5)));
                if (why != null) return r.put("ok", false).put("why", why);
                note = "port " + id.substring(5) + " is started again";
            }
            else if ("crash".equals(id)) { seeCrashes(c); note = "marked as seen"; }
            else if ("index:setup".equals(id)) { MeridianSetup.tick(c, false); note = "setup continues"; }
            else if (id.startsWith("index:")) {
                JSONObject x = new JSONObject(com.meridian.core.work.CorePorts.searchFix(c, id.substring(6)));
                if (!x.optBoolean("ok")) return r.put("ok", false).put("why", x.optString("why", "the search port did not take it"));
                note = x.optString("note", "the build runs again");
            }
            else return r.put("ok", false).put("why", "Core has no repair for this; see where to tap");
            Boolean still = Boolean.FALSE;
            if (id.startsWith("setup:")) still = !note.startsWith("done");
            else if (id.startsWith("switch:")) still = !meridian.core.settings.Switches.on(com.meridian.core.settings.SettingsApi.state(c), id.substring(7));
            else if ("termuxagain".equals(id) || "setup".equals(id) || id.startsWith("inv:") || id.startsWith("index:") || searchLoading
                || "termux-missing".equals(id) || "termuxapi".equals(id) || "notify".equals(id) || id.startsWith("port:") || "supervisor".equals(id)) still = null;   /* started (the owner confirms in Android); the next look decides */
            else for (Finding f : look(c)) if (f.id.equals(id)) still = Boolean.TRUE;
            Recovery.Outcome o = Recovery.of(true, false, false, true, still);
            boolean ok = o == Recovery.Outcome.PASS;
            int attempt = byCore ? tries(c, id) + 1 : tries(c, id);
            ledger("maint.repair", by, id, o.name(), Recovery.record(req, id, id, approval, o, attempt, SelfCheck.MAX_AUTO_PER_DAY, note));
            if (byCore) prefs(c).edit().putInt(triesKey(id), attempt).apply();
            prefs(c).edit().putString("last:" + id, new JSONObject().put("at", System.currentTimeMillis()).put("by", by).put("ok", ok).put("outcome", o.name()).put("req", req).put("note", note).toString()).apply();
            r.put("ok", ok).put("outcome", o.name()).put("note", o == Recovery.Outcome.UNRESOLVED ? note + "; not checked yet" : note);
            } finally { com.meridian.core.mem.CoreGovernor.release(c, govLease); }
        } catch (Exception t) {
            Recovery.Outcome o = Recovery.Outcome.INFRASTRUCTURE_ERROR;
            ledger("maint.repair", by, id, o.name(), Recovery.record(req, id, id, approval, o, tries(c, id), SelfCheck.MAX_AUTO_PER_DAY, String.valueOf(t.getMessage())));
            try { r.put("ok", false).put("outcome", o.name()).put("why", String.valueOf(t.getMessage())); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return r;
    }

    /** "Leave it": hidden until it changes or a day passes; written to the ledger like a repair */
    public static void leave(Context c, String id) {
        prefs(c).edit().putLong("left:" + id, id.startsWith("portmodel:") ? Long.MAX_VALUE / 2 : System.currentTimeMillis()).apply();   /* a port the owner does not want stays out until other ports are meant */
        if ("crash".equals(id)) seeCrashes(c);
        ledger("maint.leave", "owner", id, "left as it is", "Leave it on Core's page");
        publish(c);
    }

    /** read-write: repair the safe ones by itself (Core's start, after a refresh, the Caretaker's runs); never on the UI thread */
    public static synchronized void auto(Context c) {
        try {
            String m = mode(c); boolean sus = ConstitutionApi.suspended(c);
            if (SelfCheck.WRITE.equals(m) && !sus)
                for (Finding f : look(c)) if (SelfCheck.autoAllowed(m, sus, f.auto && f.fix != null, tries(c, f.id))) repair(c, f.id, "core");
        } catch (RuntimeException e) { android.util.Log.w("MeridianMaint", "automatic repairs stopped", e); }
        publish(c);
    }

    /** continue setup, then wait (3 minutes at most) for that step to stop running: its state is the repair's result */
    static String setupResult(Context c, String step) throws InterruptedException {
        MeridianSetup.tick(c, false);
        long t0 = System.currentTimeMillis(); String st = "", detail = "";
        while (System.currentTimeMillis() - t0 < 180_000) {
            Thread.sleep(2000);
            JSONArray a = MeridianSetup.stateJson(c).optJSONArray("steps"); if (a == null) continue;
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
            String m = mode(c); boolean sus = ConstitutionApi.suspended(c);
            for (Finding f : look(c)) {
                JSONObject j = new JSONObject().put("id", f.id).put("level", f.level).put("title", f.title).put("why", f.why).put("fix", f.fix == null ? JSONObject.NULL : f.fix)
                    .put("auto", f.auto).put("where", f.where == null ? JSONObject.NULL : f.where);
                String last = prefs(c).getString("last:" + f.id, null); if (last != null) j.put("last", new JSONObject(last));
                int t = tries(c, f.id);
                JSONObject b = BUSY.get(f.id); if (b != null) j.put("busy", new JSONObject(b.toString()));
                boolean self = SelfCheck.autoAllowed(m, sus, f.auto && f.fix != null, t); String who = SelfCheck.who(f, self, b != null);
                j.put("triesToday", t).put("autoNow", self).put("who", who);
                if (System.currentTimeMillis() - prefs(c).getLong("left:" + f.id, 0) < DAY) { left.put(j); continue; }
                if (who.equals("you")) need++; else if (who.equals("info")) worth++;
                items.put(j);
            }
            JSONObject busy = new JSONObject();
            for (Map.Entry<String, JSONObject> e : BUSY.entrySet()) busy.put(e.getKey(), new JSONObject(e.getValue().toString()));
            JSONObject lastAll = new JSONObject();
            for (Map.Entry<String, ?> e : prefs(c).getAll().entrySet())
                if (e.getKey().startsWith("last:") && e.getValue() instanceof String) try { lastAll.put(e.getKey().substring(5), new JSONObject((String) e.getValue())); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            /* a repair that ended UNRESOLVED gets its answer later: when its problem is gone, the ledger records that it held */
            Set<String> shown = new HashSet<>(), deferred = new HashSet<>();
            for (int i = 0; i < items.length(); i++) shown.add(items.getJSONObject(i).optString("id"));
            /* "Leave it" hides a finding for a day; it does not prove that the underlying problem was repaired. */
            for (int i = 0; i < left.length(); i++) deferred.add(left.getJSONObject(i).optString("id"));
            for (Iterator<String> ks = lastAll.keys(); ks.hasNext(); ) {
                String id = ks.next(); JSONObject l = lastAll.getJSONObject(id);
                if (!RepairConfirmation.shouldConfirm("UNRESOLVED".equals(l.optString("outcome")), shown.contains(id), deferred.contains(id))) continue;
                ledger("maint.verify", "core", id, "PASS", "req=" + l.optString("req") + "; the problem is gone since the repair; outcome=PASS (confirmed later)");
                l.put("outcome", "PASS").put("confirmed", System.currentTimeMillis());
                prefs(c).edit().putString("last:" + id, l.toString()).apply();
            }
            /* what the repairs really did, from the Trust Ledger: the last 30 days */
            try {
                List<String[]> rows = new ArrayList<>();
                List<Map<String, Object>> got;
                { got = AndroidDb.get(c, Split.LEDGER).rows("SELECT event, decision FROM trust WHERE (event='maint.repair' OR event='maint.verify') AND at>?", System.currentTimeMillis() - 30 * DAY); }
                for (Map<String, Object> x : got) rows.add(new String[] { String.valueOf(x.get("event")), String.valueOf(x.get("decision")) });
                o.put("repairs", new JSONObject(SelfCheck.repairScore(rows)));
            } catch (Throwable t) { android.util.Log.w("MeridianMaint", "repair score", t); }
            /* each part's own pulse, for the ones that are off, failed or late (assurance.health, Aurora's answer about a part) */
            JSONArray pulse = new JSONArray();
            for (String env : FamilyDataProvider.values(c, "port.tlm.beat")) try {
                JSONObject d = new JSONObject(env).optJSONObject("data"); Pulse.Beat b = d == null ? null : Pulse.parse(d.toString()); if (b == null) continue;
                Pulse.State st = b.off ? Pulse.State.OFF : b.ok ? Pulse.State.OK : Pulse.State.FAILING; String say = SelfCheck.beatSay(st, b.note, b.err);
                pulse.put(new JSONObject().put("id", b.id).put("state", st.name()).put("say", say == null ? "" : say)
                    .put("beat", new JSONObject().put("at", b.at).put("ok", b.ok).put("note", b.note == null ? "" : b.note).put("err", b.err == null ? "" : b.err)));
            } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "a pulse was not JSON", ignored); }
            o.put("pulse", pulse);
            o.put("busy", busy).put("last", lastAll).put("ok", true).put("mode", m).put("suspended", sus).put("summary", SelfCheck.summary(need, worth))
                .put("needYou", need).put("worthALook", worth).put("items", items).put("left", left).put("at", System.currentTimeMillis());
        } catch (Throwable t) { try { o.put("ok", false).put("why", String.valueOf(t.getMessage())); } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
        return o;
    }

    static void publish(Context c) { try { FamilyDataProvider.write(c, "health", "maint", state(c).toString()); } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "the record was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }

    /** one "seen" for crashes, shared with every app (Core data health/crashSeen) */
    static long crashSeen(Context c) {
        long d = 0; try { d = Long.parseLong(FamilyDataProvider.read(c, "health", "crashSeen")); } catch (Throwable ignored) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Long.html#parseLong(java.lang.String) */ }
        return Math.max(prefs(c).getLong("crashSeen", 0), d);
    }
    static void seeCrashes(Context c) {
        long now = System.currentTimeMillis();
        prefs(c).edit().putLong("crashSeen", now).apply();
        FamilyDataProvider.write(c, "health", "crashSeen", String.valueOf(now));
    }

    static String triesKey(String id) { return "tries:" + id + ":" + (System.currentTimeMillis() / DAY); }
    static int tries(Context c, String id) { return prefs(c).getInt(triesKey(id), 0); }

    /* ---------------------------------------------------------------- search by meaning, kept running */

    static boolean up(int port) {
        HttpURLConnection h = null;
        try { h = (HttpURLConnection) new URL("http://127.0.0.1:" + port + "/health").openConnection(); h.setConnectTimeout(700); h.setReadTimeout(1500); return h.getResponseCode() == 200; }
        catch (Throwable t) { return false; } finally { if (h != null) h.disconnect(); }
    }
    static boolean searchUp() { for (int p : SelfCheck.SEARCH_PORTS) if (!up(p)) return false; return true; }

    /**
     * Search by meaning always on: when Core opens and when it comes back to the front (at most every 5 minutes), down means
     * started again, in silence. Only a failed start is remembered, with Termux's own words, and shown in Health. Turned off
     * by the owner: left off (looked at again every 30 minutes). Never on the UI thread.
     */
    public static void keepSearch(Context c) {
        try {
            SharedPreferences p = prefs(c);
            if (System.currentTimeMillis() - p.getLong("searchLook", 0) < 5 * 60_000) return;
            if (System.currentTimeMillis() - p.getLong("searchOffAt", 0) < 30 * 60_000) return;
            p.edit().putLong("searchLook", System.currentTimeMillis()).apply();
            try { c.getPackageManager().getPackageInfo("com.termux", 0); } catch (Throwable notThere) { return; }
            if (c.checkSelfPermission("com.termux.permission.RUN_COMMAND") != PackageManager.PERMISSION_GRANTED) return;
            if (searchUp()) {
                Beats.mark(c, "core.search", true, 0, "both servers answer", null);
                if (!p.getString("searchWhy", "").isEmpty()) { p.edit().putString("searchWhy", "").apply(); publish(c); }
                return;
            }
            if (BUSY.containsKey("search")) return;
            long t0 = System.currentTimeMillis();
            String why = startSearch(c);
            if (SelfCheck.OFF.equals(why)) {
                Beats.mark(c, "core.search", true, System.currentTimeMillis() - t0, "turned off by you", null);
                p.edit().putLong("searchOffAt", System.currentTimeMillis()).putString("searchWhy", "").apply(); publish(c); return;
            }
            p.edit().putLong("searchOffAt", 0).apply();
            boolean fine = why == null || SelfCheck.STILL_LOADING.equals(why);
            Beats.mark(c, "core.search", fine, System.currentTimeMillis() - t0, why == null ? "started and answers" : fine ? "started, still loading" : "not started", fine ? null : why);
            p.edit().putString("searchWhy", why == null ? "" : why).apply();
            if (why != null) ledger("maint.search", "core", "search by meaning", "not started", why);
            publish(c);
        } catch (Throwable ignored) { android.util.Log.w("care.maintenance", "the change was not saved", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    static final long SEARCH_WAIT_MS = 240_000;

    /** start search by meaning with Core's own starter (asset termux/search-up.sh); null: it answers; else why not, in plain words.
     *  Termux runs the text with bash -c, so the embedding and search ports are written in after the shebang (the script also takes them as arguments). */
    static String startSearch(Context c) throws InterruptedException {
        int ep = Ports.model("embedding"), sp = Ports.model("search");
        if (ep < 1 || sp < 1) return "The port table has no embedding server or no search index.";
        String id = "maint-search-" + System.currentTimeMillis(), script;
        try (InputStream in = c.getAssets().open("termux/search-up.sh")) { ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n); script = b.toString("UTF-8"); }
        catch (java.io.IOException e) { return "Core's search starter is missing from this build (" + e.getMessage() + ")."; }
        script = withPorts(script, ep, sp);
        progress("search", "asking Termux to start it");
        c.startForegroundService(new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", script).putExtra("stream", true)
            .putExtra(meridian.core.work.TermuxJobClass.EXTRA, meridian.core.work.TermuxJobClass.Kind.INDEX.govKind));
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < SEARCH_WAIT_MS) {
            Thread.sleep(1500);
            String d = FamilyDataProvider.portData(c, "tlm.work.core", id);
            if (d == null) { if (System.currentTimeMillis() - t0 > 30_000) progress("search", "waiting for Termux to take the job"); continue; }
            try {
                JSONObject j = new JSONObject(d); String text = j.optString("text");
                String step = SelfCheck.stepOf(text); if (step != null) progress("search", step + " · " + (System.currentTimeMillis() - t0) / 1000 + " s");
                if ("running".equals(j.optString("state"))) continue;
                String v = SelfCheck.searchVerdict(text, j.optInt("code", -1), j.optString("err"));
                return v == null && !searchUp() ? "Termux said READY, but Core cannot reach it." : v;
            } catch (Exception ignored) { android.util.Log.w("care.maintenance", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return searchUp() ? null : "Termux gave no answer in 4 minutes: open Termux once (so Android lets it run), then Repair again.";
    }

    /** ports after the shebang, so a file exec keeps its first line and bash -c still sees them */
    static String withPorts(String script, int ep, int sp) {
        String line = "EP=" + ep + "; SP=" + sp + "\n";
        if (script.startsWith("#!")) { int nl = script.indexOf('\n'); if (nl >= 0) return script.substring(0, nl + 1) + line + script.substring(nl + 1); }
        return line + script;
    }
}
