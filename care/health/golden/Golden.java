package com.meridian.core.mind;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Runs the OLD MaintRules, Recovery and Roster (unchanged) and the pure members of the old Maintenance (cut out unchanged,
 * OldMaint) on random cases, and writes their answers. The new self-check must answer the same (HealthSameAsOldTest).
 */
public final class Golden {
    static final Random R = new Random(20261207);
    static <T> T pick(T[] a) { return a[R.nextInt(a.length)]; }
    static final String[] ERR = {
        "cp: error writing 'model.gguf': No space left on device", "SQLITE_FULL", "database or disk is full", "ENOSPC", "disk full",
        "database disk image is malformed", "file is not a database", "SQLITE_CORRUPT", "SQLiteDatabaseCorruptException",
        "curl: (7) Failed to connect to 127.0.0.1 port 8085 after 0 ms: Connection refused", "connection refused on 8086", "8086: failed to connect",
        "bash: python3: command not found", "not found: node", "CANNOT LINK EXECUTABLE", "No module named 'x'", "cannot open shared object file",
        "SHA-256 mismatch", "sha256 failed", "checksum mismatch", "wrong size", "failed its check",
        "requires com.termux.permission.RUN_COMMAND", "allow-external-apps", "Permission Denial: termux", "com.termux needs permission",
        "Failed to connect to 127.0.0.1 port 8080: Connection refused", "couldn't connect to 8084", "8081 connection refused",
        "Could not resolve host: github.com", "Temporary failure in name resolution", "Network is unreachable", "UnknownHostException",
        "java.lang.OutOfMemoryError", "low memory", "lowmemorykiller", "failed to allocate 12 bytes",
        "TypeError: Cannot read properties of undefined", "boom", "", "   ", "at com.x.Y(Z.java:1)", "----", "STEP 2/6 tools",
        "/data/data/com.termux/files/home/x.sh: line 3: boom", "/data/user/0/com.meridian.chat/files/a: denied", "job 1234 failed at 0x7f3a9c21" };
    static String errText() {
        StringBuilder b = new StringBuilder(); int n = 1 + R.nextInt(4);
        for (int i = 0; i < n; i++) {
            String e = pick(ERR);
            if (R.nextInt(4) == 0) {   /* a port and a refusal at every distance, both orders: the rules' {0,80} windows */
                String port = pick(new String[] { "8080", "8081", "8082", "8084", "8085", "8086", "8083", "8089" }), gap = "y".repeat(R.nextInt(100));
                String say = pick(new String[] { "connection refused", "failed to connect", "couldn't connect" });
                e = R.nextBoolean() ? port + gap + say : say + gap + port;
                if (R.nextInt(5) == 0) e = e.replace("y", "\n");
            }
            if (R.nextInt(5) == 0) e = e.toUpperCase(); else if (R.nextInt(6) == 0) e = e + " " + R.nextInt(100000);
            if (R.nextInt(15) == 0) e = e + "x".repeat(170);
            b.append(e).append(R.nextInt(3) == 0 ? "\n\n" : "\n");
        }
        return R.nextInt(10) == 0 ? b.toString().trim() : b.toString();
    }
    static final String[] OUT = { "STEP 1/6 checking tools", "STEP 3/6 loading the model", "OK embedding answers", "OK 8086 up", "WAIT 5", "READY 8085 8086",
        "OFF turned off", "LOW_RAM available_kb=734003", "embedding model missing", "search is not installed", "llama-server not found",
        "port 8085 is occupied", "UNRESOLVED still loading after 45 s", "KILLED by signal 9", "FAILED could not start", "FAILED", "FAILED \n",
        "exit 1", "exit -1", "exit 0", "some noise", "", "  ", "bash: curl: command not found", "/data/data/com.termux/files/home/up.sh: line 9: x" };
    static String out() {
        StringBuilder b = new StringBuilder(); int n = R.nextInt(6);
        for (int i = 0; i < n; i++) b.append(pick(OUT)).append("\n");
        return b.toString();
    }

    public static void main(String[] a) throws Exception {
        JSONObject o = new JSONObject();
        JSONArray cat = new JSONArray();
        for (int k = 0; k < 3000; k++) {
            String t = R.nextInt(30) == 0 ? null : errText();
            MaintRules.Rule r = MaintRules.match(t);
            cat.put(new JSONObject().put("t", t == null ? JSONObject.NULL : t).put("key", r == null ? JSONObject.NULL : r.key)
                .put("gist", MaintRules.gist(t)).put("same", t == null ? JSONObject.NULL : MaintRules.sameAs(t)));
        }
        o.put("catalogue", cat);
        JSONArray rec = new JSONArray();
        for (int m = 0; m < 48; m++) {
            Boolean still = m % 3 == 0 ? null : m % 3 == 1;
            boolean al = (m & 4) != 0, ca = (m & 8) != 0, er = (m & 16) != 0, ran = (m & 32) != 0;
            rec.put(new JSONObject().put("allowed", al).put("cancelled", ca).put("error", er).put("ran", ran).put("still", still == null ? JSONObject.NULL : still)
                .put("out", Recovery.of(al, ca, er, ran, still).name()));
        }
        JSONArray records = new JSONArray();
        for (int k = 0; k < 300; k++) {
            Recovery.Outcome oc = pick(Recovery.Outcome.values()); String after = R.nextInt(4) == 0 ? (R.nextInt(2) == 0 ? null : "") : errText();
            String req = "m-" + k, target = pick(new String[] { "search", "storage", "setup:x" });
            int at = R.nextInt(5), max = 3;
            records.put(new JSONObject().put("req", req).put("target", target).put("action", target).put("approval", "owner tap").put("o", oc.name())
                .put("attempt", at).put("max", max).put("after", after == null ? JSONObject.NULL : after).put("out", Recovery.record(req, target, target, "owner tap", oc, at, max, after)));
        }
        JSONArray windows = new JSONArray();
        for (int k = 0; k < 200; k++) {
            long win = 1000L * (1 + R.nextInt(200)); int max = R.nextInt(4); Recovery.Window w = new Recovery.Window(win, max);
            long t = 1 + R.nextInt(1000); JSONArray steps = new JSONArray();
            for (int i = 0; i < 12; i++) {
                if (R.nextInt(8) == 0) { w.reset(); steps.put(new JSONObject().put("reset", true)); continue; }
                t += (long) (R.nextDouble() * win * 2);
                steps.put(new JSONObject().put("t", t).put("step", w.failed(t).name()).put("count", w.count()));
            }
            windows.put(new JSONObject().put("win", win).put("max", max).put("steps", steps));
        }
        o.put("recovery", rec).put("records", records).put("windows", windows);
        JSONArray roster = new JSONArray();
        long now = 1_800_000_000_000L; String topo = "7f172268a013";
        for (int k = 0; k < 3000; k++) {
            Roster.Facts f = R.nextInt(12) == 0 ? null : new Roster.Facts();
            JSONObject fj = new JSONObject();
            if (f != null) {
                f.installed = R.nextInt(8) != 0; f.versionCode = pick(new Long[] { 0L, 134L, 135L, 136L }); f.versionName = pick(new String[] { "", "3.0.1.4", "3.0.39" });
                f.lastUpdate = R.nextInt(3) == 0 ? 0 : now - R.nextInt(600_000);
                f.lastCrash = R.nextInt(3) == 0 ? 0 : now - R.nextInt(600_000);
                if (R.nextInt(6) != 0) {
                    JSONObject c = new JSONObject();
                    if (R.nextInt(10) != 0) c.put("at", R.nextInt(15) == 0 ? 0 : now - R.nextInt(600_000));
                    if (R.nextInt(8) != 0) c.put("topo", pick(new String[] { topo, topo, "000000000000", "" }));
                    if (R.nextInt(3) != 0) c.put("helper", R.nextBoolean());
                    c.put("active", R.nextBoolean());
                    if (R.nextInt(3) == 0) {
                        JSONArray miss = new JSONArray(); int n = R.nextInt(11);
                        for (int i = 0; i < n; i++) miss.put(R.nextInt(6) == 0 ? (Object) 7 : R.nextInt(6) == 0 ? (Object) "  " : (Object) ("x" + i + ".js: not found" + (R.nextInt(4) == 0 ? "e".repeat(130) : "")));
                        c.put("miss", miss);
                    }
                    if (R.nextInt(3) == 0) {
                        JSONArray mods = new JSONArray(); int n = R.nextInt(11);
                        for (int i = 0; i < n; i++) mods.put(pick(new Object[] { "android-lab@1.11.0", "m" + i + "@1", "Bad Id@1", "x@", 7, "../x@1.0", "a-b@2.0.0-rc1" }));
                        c.put("mods", mods);
                    }
                    f.checkin = c;
                }
                fj.put("installed", f.installed).put("code", f.versionCode).put("name", f.versionName).put("update", f.lastUpdate).put("crash", f.lastCrash)
                  .put("checkin", f.checkin == null ? JSONObject.NULL : f.checkin);
            }
            long core = pick(new Long[] { 0L, 135L }); Boolean helper = R.nextInt(3) == 0 ? null : R.nextBoolean(); String ct = pick(new String[] { topo, topo, "", null });
            Roster.Verdict v = Roster.judge(f, core, ct, helper, now);
            roster.put(new JSONObject().put("f", f == null ? JSONObject.NULL : fj).put("core", core).put("topo", ct == null ? JSONObject.NULL : ct)
                .put("helper", helper == null ? JSONObject.NULL : helper).put("now", now)
                .put("status", v.status.name()).put("why", v.why).put("seen", v.seen).put("synced", v.synced())
                .put("missing", Roster.missing(f == null ? null : f.checkin)).put("modules", Roster.modules(f == null ? null : f.checkin)));
        }
        o.put("roster", roster);
        JSONArray rules = new JSONArray();
        for (String mode : new String[] { "read", "write", "other" }) for (int s = 0; s < 2; s++) for (int sf = 0; sf < 2; sf++) for (int t = 0; t < 6; t++)
            rules.put(new JSONObject().put("mode", mode).put("sus", s == 1).put("safe", sf == 1).put("tries", t).put("auto", OldMaint.autoAllowed(mode, s == 1, sf == 1, t)));
        JSONArray sums = new JSONArray();
        for (int n = 0; n < 5; n++) for (int w = 0; w < 5; w++) sums.put(new JSONObject().put("need", n).put("worth", w).put("out", OldMaint.summary(n, w)));
        o.put("auto", rules).put("summary", sums);
        JSONArray scores = new JSONArray();
        String[] ds = { "PASS", "FAIL", "UNRESOLVED", "BLOCKED", "INFRASTRUCTURE_ERROR", "", "OTHER" };
        for (int k = 0; k < 500; k++) {
            List<JSONObject> rows = new ArrayList<>(); int n = R.nextInt(15);
            for (int i = 0; i < n; i++) rows.add(new JSONObject().put("event", R.nextInt(4) == 0 ? "maint.verify" : "maint.repair").put("decision", pick(ds)));
            scores.put(new JSONObject().put("rows", new JSONArray(rows)).put("out", OldMaint.repairScore(rows)));
        }
        o.put("score", scores);
        JSONArray beats = new JSONArray();
        String[] reps = { "", "care", "deepcheck", "search", "storage", "setup", "nope" };
        for (int k = 0; k < 1000; k++) {
            String st = pick(new String[] { "OK", "LATE", "NEVER", "FAILING", "OFF", "IDLE" });
            JSONObject n = new JSONObject().put("id", "n" + k).put("name", "Part " + k).put("state", st).put("repair", pick(reps)).put("manual", R.nextInt(3) == 0 ? "" : "manual " + k)
                .put("say", R.nextInt(4) == 0 ? JSONObject.NULL : (Object) ("Part " + k + " says " + st));
            Set<String> said = new HashSet<>(); for (String r : reps) if (R.nextInt(4) == 0) said.add(r);
            JSONArray f = new JSONArray();
            for (OldMaint.Finding x : OldMaint.beatFindings(n, said)) f.put(x.json());
            beats.put(new JSONObject().put("node", n).put("said", new JSONArray(said)).put("out", f));
        }
        o.put("beats", beats);
        JSONArray termux = new JSONArray();
        for (int k = 0; k < 3000; k++) {
            String text = out(); int code = pick(new Integer[] { -1, 0, 0, 1 }); String err = R.nextInt(3) == 0 ? null : R.nextInt(2) == 0 ? "" : errText();
            String v = OldMaint.searchVerdict(text, code, err);
            termux.put(new JSONObject().put("text", text).put("code", code).put("err", err == null ? JSONObject.NULL : err)
                .put("step", OldMaint.stepOf(text) == null ? JSONObject.NULL : OldMaint.stepOf(text)).put("verdict", v == null ? JSONObject.NULL : v)
                .put("why", OldMaint.plainWhy(text + "\n" + (err == null ? "" : err))));
        }
        o.put("termux", termux);
        JSONArray shown = new JSONArray();
        for (int k = 0; k < 100; k++) { long e = R.nextInt(100), r = R.nextInt(100); shown.put(new JSONObject().put("e", e).put("r", r).put("out", OldMaint.stillShown(e, r))); }
        o.put("shown", shown);
        o.put("fix", new JSONObject(OldMaint.FIX_TEXT));
        System.out.println(o.toString());
    }
}
