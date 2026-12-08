// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 39-49 (Finding)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 53-56 (autoAllowed)
    /** May Core repair this by itself now? Only in read-write, never suspended, only safe repairs, at most 3 tries a day. */
    public static boolean autoAllowed(String mode, boolean suspended, boolean safe, int triesToday) {
        return WRITE.equals(mode) && !suspended && safe && triesToday < MAX_AUTO_PER_DAY;
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 58-63 (summary)
    /** The one line at the top. */
    public static String summary(int needYou, int worthALook) {
        if (needYou == 0 && worthALook == 0) return "All good. Nothing needs you.";
        if (needYou == 0) return worthALook == 1 ? "All works. One thing is worth a look." : "All works. " + worthALook + " things are worth a look.";
        return needYou == 1 ? "One thing needs you." : needYou + " things need you.";
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 80-196 (look)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 198-215 (repairScore)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 217-227 (beatFindings)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 301-330 (recentErrors)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 332-358 (errors)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 360-361 (seenKey)
    /** the time an error's repair ran (per error key; 3.0.32) */
    static String seenKey(String key) { return "errSeen:" + key; }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 362-363 (stillShown)
    /** an error is shown when it came after the last repair of that same error */
    static boolean stillShown(long errorAt, long repairedAt) { return errorAt > repairedAt; }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 365-365 (FIX_TEXT)
    static final java.util.Map<String, String> FIX_TEXT = new java.util.HashMap<>();

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 661-671 (stepOf)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 673-679 (searchVerdict)
    /** what the starter's output means: null = READY (exit 0); else the reason in plain words */
    static String searchVerdict(String text, int code, String err) {
        String t = String.valueOf(text);
        if (code == 0 && java.util.regex.Pattern.compile("(?m)^READY ").matcher(t).find()) return null;
        if (java.util.regex.Pattern.compile("(?m)^OFF ").matcher(t).find()) return OFF;
        return plainWhy(t + "\n" + (err == null ? "" : err));
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 681-703 (plainWhy)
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

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 622-622 (STILL_LOADING)
    static final String STILL_LOADING = "still loading";

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 623-624 (OFF)
    /** 3.0.32 the starter's answer when the owner turned the search model off */
    static final String OFF = "off by you";

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java lines 36-36 (MAX_AUTO_PER_DAY)
    static final int MAX_AUTO_PER_DAY = 3;
