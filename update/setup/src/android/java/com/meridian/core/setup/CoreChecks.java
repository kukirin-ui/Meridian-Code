// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.setup;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.elevation.Elevation;
import com.meridian.core.work.CorePorts;
import com.meridian.core.work.CoreReadings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

import meridian.update.setup.Inventory;
import meridian.update.setup.SelfTest;

/**
 * Self-Test's Core checks on the phone (SelfTest.Device.core): each answer is key=value lines, read from
 * Core's own code, never from the screen.
 * - Model ports start only through Core's wake job (CorePorts.start: residency, Fit, the Governor) and stop only through
 *   engine/stop-port (CorePorts.stop), the same way Core's Models page does it.
 * - Requests to a model go to 127.0.0.1 only. Nothing here downloads, installs or changes a setting.
 * - The data namespace calls go through FamilyDataProvider as Core, the same API the apps use.
 */
final class CoreChecks {
    private CoreChecks() { }

    static final long START_MS = 240_000, STOP_MS = 30_000, ASK_MS = 120_000, POLL_MS = 2_000;
    static final int SEARCH_PORT = 8086;

    static SelfTest.Answer answer(Context c, String what, String... a) throws Exception {
        switch (what) {
            case "guard": return ok(guard(c));
            case "services": return ok(services(c));
            case "governor": return ok("STATE=" + one(new JSONObject(com.meridian.core.mem.CoreGovernor.state(c)).toString()) + "\n");
            case "line": return ok(com.meridian.core.work.CorePorts.lineCost(c));
            case "gate": { java.util.concurrent.Callable<String> g = SelfTestRun.gate; if (g == null) throw new IllegalStateException("this Core has no gate"); return ok(g.call()); }
            case "mem": return ok("AVAIL_MB=" + availMb(c) + "\n");
            case "port.info": return portInfo(c, port(a));
            case "port.start": return ok(start(c, port(a)));
            case "port.stop": return stop(c, port(a));
            case "port.ask": return ask(port(a), a[1]);
            case "port.embed": return embed(port(a), a[1]);
            case "port.rerank": return rerank(port(a), a[1], a[2], a[3]);
            case "embed.expect": {
                String h = http("GET", SEARCH_PORT, "/health", null, 3000);
                return ok("EXPECT=" + (h == null ? 0 : new JSONObject(h).optInt("dim", 0)) + "\n");
            }
            case "find.exam": {
                meridian.library.modelcontext.FindTune.Result r = com.meridian.core.engine.FindTuner.run(c);
                return ok("RIGHT=" + r.examRight + "\nWORDS=" + r.examWordsRight + "\nASKED=" + r.examAsked + "\nFALSE=" + r.falseCards + "\nREAD=" + r.read + "\nMEANING=" + (r.bars.of.isEmpty() ? 0 : 1)
                    + "\nNEAR=" + r.bars.near + "\nYES=" + r.bars.yes + "\nREPORT=" + r.report.replace("\n", " / ").replaceAll(" +", " ") + "\n");
            }
            case "ns.put": return ns(c, "put", a[0], a[1], a[2]);
            case "ns.get": return ns(c, "get", a[0], a[1], null);
            case "ns.del": return ns(c, "del", a[0], a[1], null);
            case "inventory": return inventory(c);
            case "project.make": return project(c, makeScript());
            case "project.check": {
                SelfTest.Answer r = project(c, "cd \"$HOME/selftest/calc\" 2>/dev/null || { echo 'EXIT=2'; exit 0; }\n" + "out=$(" + SelfTest.PROJECT_CHECK + " 2>&1); e=$?; printf '%s\\n' \"$out\" | tail -n 5; echo \"EXIT=$e\"\n");
                if (!r.ok()) return r;
                String exit = "", out = "";
                for (String l : r.out.split("\n")) { if (l.startsWith("EXIT=")) exit = l.substring(5).trim(); else if (!l.trim().isEmpty()) out = (out + " " + l.trim()).trim(); }
                return ok("EXIT=" + exit + "\nOUT=" + one(out.length() > 300 ? out.substring(out.length() - 300) : out) + "\n");
            }
            case "project.remove": return project(c, "rm -rf \"$HOME/selftest/calc\"; rmdir \"$HOME/selftest\" 2>/dev/null; [ -e \"$HOME/selftest/calc\" ] && echo GONE=0 || echo GONE=1\n");
            case "installed": {
                boolean in;
                try { c.getPackageManager().getPackageInfo(a[0], 0); in = true; } catch (android.content.pm.PackageManager.NameNotFoundException e) { in = false; }
                return ok("INSTALLED=" + (in ? 1 : 0) + "\n");
            }
            default: return new SelfTest.Answer(127, "", "Core has no check named " + what);
        }
    }

    /* ------------------------------------------------------------------ the phone */

    /** the battery and the heat, read the way Core's Governor and phone reading read them */
    static String guard(Context c) {
        int bat = -1, th = -1; double temp = 0;
        Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (b != null) {
            int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            if (level >= 0 && scale > 0) bat = Math.round(level * 100f / scale);
            temp = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0;
        }
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        if (pm != null && Build.VERSION.SDK_INT >= 29) th = pm.getCurrentThermalStatus();
        return "BATTERY=" + bat + "\nTHERMAL=" + th + "\nTEMP=" + temp + "\n";
    }

    static long availMb(Context c) {
        ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo(); am.getMemoryInfo(mi);
        return mi.availMem >> 20;
    }

    /** the services the apps ask Core for: its data provider, its phone readings, its model ports, its helper */
    static String services(Context c) throws Exception {
        StringBuilder b = new StringBuilder();
        Bundle d = FamilyDataProvider.handle(c, "get", "portseq", new Bundle());
        b.append(d.getString("err") == null ? "UP" : "DOWN").append(" data (the family's data provider)\n");
        String r = null;
        for (int i = 0; i < 5 && r == null; i++) { r = CoreReadings.phone(c); if (r == null) Thread.sleep(1000); }
        b.append(r != null ? "UP" : "DOWN").append(" phone readings\n");
        b.append(new JSONObject(CorePorts.state(c)).optBoolean("ok") ? "UP" : "DOWN").append(" model ports (Core's port state)\n");
        b.append(Elevation.get(c).liveState() == Elevation.STATE_RUNNING ? "UP" : "DOWN").append(" helper (phone/elevation)\n");
        return b.toString();
    }

    /* ------------------------------------------------------------------ model ports */

    static int port(String[] a) { return Integer.parseInt(a[0]); }

    static JSONObject portState(Context c, int port) throws Exception {
        JSONArray ps = new JSONObject(CorePorts.state(c)).optJSONArray("ports");
        for (int i = 0; ps != null && i < ps.length(); i++) if (ps.getJSONObject(i).optInt("port") == port) return ps.getJSONObject(i);
        return null;
    }
    static String health(Context c, int port) throws Exception { JSONObject p = portState(c, port); return p == null ? "" : p.optString("health", ""); }

    static SelfTest.Answer portInfo(Context c, int port) throws Exception {
        JSONObject p = portState(c, port);
        if (p == null) return new SelfTest.Answer(1, "", "Core does not know port " + port);
        String model = p.optString("model", ""), role = p.optString("role", "");
        boolean file = false;
        JSONArray files = new JSONObject(CorePorts.models(c)).optJSONArray("files");
        for (int i = 0; files != null && i < files.length(); i++) if (model.equals(files.getJSONObject(i).optString("name"))) file = true;
        String kind = role.contains("embed") ? "embed" : role.contains("rerank") ? "rerank" : "chat";
        return ok("MODEL=" + model + "\nFILE=" + (file ? 1 : 0) + "\nKIND=" + kind + "\nHEALTH=" + p.optString("health", "") + "\n");
    }

    /** Core's wake job, followed until the port answers, Fit or the Governor says no, or START_MS runs out */
    static String start(Context c, int port) throws Exception {
        long t0 = System.currentTimeMillis();
        String id = new JSONObject(CorePorts.start(c, port)).optString("id");
        String evicted = ""; int ended = 0;
        while (System.currentTimeMillis() - t0 < START_MS) {
            Thread.sleep(POLL_MS);
            JSONObject r = new JSONObject(CorePorts.result(c, id));
            String[] w = SelfTest.wakeLines(r.optString("text"));
            if (!w[1].isEmpty()) evicted = w[1];
            if (!w[0].isEmpty()) return "STATE=refused\nWHY=" + one(w[0]) + "\nEVICTED=" + evicted + "\n";
            if ("UP".equals(health(c, port))) return "STATE=up\nMS=" + (System.currentTimeMillis() - t0) + "\nEVICTED=" + evicted + "\n";
            if ("error".equals(r.optString("state"))) return "STATE=failed\nWHY=" + one(r.optString("err") + " " + r.optString("text")) + "\nEVICTED=" + evicted + "\n";
            /* the start script has ended and nothing answers: its own last words say why, waiting out START_MS says nothing */
            if ("done".equals(r.optString("state")) && ++ended >= 3) { String t = one(r.optString("text") + " " + r.optString("err")); return "STATE=failed\nWHY=" + (t.isEmpty() ? "the start script ended without a word" : t.length() > 300 ? t.substring(t.length() - 300) : t) + "\nEVICTED=" + evicted + "\n"; }
        }
        return "STATE=failed\nWHY=it did not answer within " + START_MS / 1000 + " s\nEVICTED=" + evicted + "\n";
    }

    static SelfTest.Answer stop(Context c, int port) throws Exception {
        JSONObject r = new JSONObject(CorePorts.stop(c, port));
        if (!r.optBoolean("ok")) return new SelfTest.Answer(1, "", r.optString("why"));
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < STOP_MS) { if ("DOWN".equals(health(c, port))) return ok("STOPPED " + port + "\n"); Thread.sleep(POLL_MS); }
        return new SelfTest.Answer(1, "", port + " still answers " + STOP_MS / 1000 + " s after the stop");
    }

    static SelfTest.Answer ask(int port, String prompt) throws Exception {
        JSONObject body = new JSONObject().put("max_tokens", 32).put("temperature", 0)
            .put("chat_template_kwargs", new JSONObject().put("enable_thinking", false))
            .put("messages", new JSONArray().put(new JSONObject().put("role", "user").put("content", prompt)));
        long t0 = System.currentTimeMillis();
        String got = http("POST", port, "/v1/chat/completions", body.toString(), ASK_MS);
        long ms = System.currentTimeMillis() - t0;
        if (got == null) return new SelfTest.Answer(1, "", "no answer from " + port);
        JSONObject j = new JSONObject(got);
        String text = j.getJSONArray("choices").getJSONObject(0).getJSONObject("message").optString("content", "").replaceAll("(?s)<think>.*?</think>", "").trim();
        JSONObject u = j.optJSONObject("usage"), tm = j.optJSONObject("timings");
        int toks = u == null ? 0 : u.optInt("completion_tokens", 0);
        long genMs = tm == null ? ms : Math.max(1, Math.round(tm.optDouble("predicted_ms", ms)));
        return ok("TEXT=" + one(text) + "\nTOKENS=" + toks + "\nMS=" + genMs + "\n");
    }

    static SelfTest.Answer embed(int port, String text) throws Exception {
        String got = http("POST", port, "/v1/embeddings", new JSONObject().put("input", text).toString(), ASK_MS);
        if (got == null) return new SelfTest.Answer(1, "", "no answer from " + port);
        JSONArray v = new JSONObject(got).getJSONArray("data").getJSONObject(0).getJSONArray("embedding");
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < v.length(); i++) { if (i > 0) b.append(','); b.append(String.format(Locale.ROOT, "%.6f", v.getDouble(i))); }
        return ok("DIM=" + v.length() + "\nVEC=" + b + "\n");
    }

    static SelfTest.Answer rerank(int port, String query, String near, String far) throws Exception {
        JSONObject body = new JSONObject().put("query", query).put("documents", new JSONArray().put(near).put(far));
        String got = http("POST", port, "/v1/rerank", body.toString(), ASK_MS);
        if (got == null) return new SelfTest.Answer(1, "", "no answer from " + port);
        JSONArray rs = new JSONObject(got).getJSONArray("results");
        double[] sc = new double[2];
        for (int i = 0; i < rs.length(); i++) { JSONObject r = rs.getJSONObject(i); int ix = r.optInt("index", -1); if (ix == 0 || ix == 1) sc[ix] = r.optDouble("relevance_score", 0); }
        return ok(String.format(Locale.ROOT, "SCORES=%.6f,%.6f%n", sc[0], sc[1]));
    }

    /** one request to a model on this phone; null when it did not answer 200 */
    static String http(String method, int port, String path, String body, long readMs) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL("http://127.0.0.1:" + port + path).openConnection();
            h.setRequestMethod(method); h.setConnectTimeout(3000); h.setReadTimeout((int) readMs);
            if (body != null) {
                h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = h.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            if (h.getResponseCode() != 200) return null;
            ByteArrayOutputStream got = new ByteArrayOutputStream();   /* InputStream.readAllBytes is API 33; Core runs from 26 */
            try (InputStream in = h.getInputStream()) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0 && got.size() < 8 << 20) got.write(buf, 0, n); }
            return new String(got.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        } finally { if (h != null) h.disconnect(); }
    }

    /* ------------------------------------------------------------------ data and setup */

    /** Core's data namespaces, through the provider as Core (the apps' own API) */
    static SelfTest.Answer ns(Context c, String method, String ns, String k, String v) {
        Bundle x = new Bundle(); x.putString("k", k); if (v != null) x.putString("v", v);
        Bundle r = FamilyDataProvider.handle(c, method, ns, x);
        if (r.getString("err") != null) return new SelfTest.Answer(1, "", r.getString("err"));
        return ok("get".equals(method) ? "VALUE=" + (r.getString("v") == null ? "" : r.getString("v")) + "\n" : "");
    }

    /** setup's --check in Termux (it changes nothing): one line per part, id TAB state TAB words */
    static SelfTest.Answer inventory(Context c) throws Exception {
        Inventory inv;
        try { inv = MeridianSetup.lookTermux(c); } catch (Exception e) { return new SelfTest.Answer(1, "", String.valueOf(e.getMessage())); }
        StringBuilder b = new StringBuilder();
        for (Inventory.Step s : inv.steps(Inventory.plain(MeridianSetup.resource(c, "packages.json"))))
            b.append(s.id).append('\t').append(s.state).append('\t').append(one(s.words)).append('\n');
        return ok(b.toString());
    }

    /* ------------------------------------------------------------------ the page hook */

    /** Self-Test's page hook: {kind qa, id, check, arg} to cmd.APP as Core, then the answer on evr.qa that APP wrote */
    static SelfTest.Answer hook(Context c, String app, String check, String arg, long waitMs) throws Exception {
        String id = "st-" + System.currentTimeMillis() + "-" + Integer.toHexString((int) (Math.random() * 0xffff));
        Bundle x = new Bundle();
        x.putString("v", new JSONObject().put("kind", "qa").put("id", id).put("check", check).put("arg", arg == null ? "" : arg).toString());
        Bundle sent = FamilyDataProvider.handle(c, "send", "port.cmd." + app, x);
        if (sent.getString("err") != null) return new SelfTest.Answer(1, "", "Core could not send it: " + sent.getString("err"));
        long t0 = System.currentTimeMillis();
        while (System.currentTimeMillis() - t0 < waitMs) {
            Thread.sleep(500);
            for (String env : FamilyDataProvider.values(c, "port.evr.qa")) {
                JSONObject e; try { e = new JSONObject(env); } catch (Exception bad) { continue; }
                JSONObject dd = e.optJSONObject("data");
                if (dd == null || !id.equals(dd.optString("id")) || !app.equals(e.optString("from"))) continue;   /* only that app's own answer counts */
                return ok("OK=" + (dd.optBoolean("ok") ? 1 : 0) + "\nBLOCKED=" + (dd.optBoolean("blocked") ? 1 : 0) + "\nSAID=" + one(dd.optString("said")) + "\nMS=" + dd.optLong("ms") + "\n");
            }
        }
        return new SelfTest.Answer(1, "", "no answer on evr.qa");
    }

    /** the test project's files written in Termux (base64: no quoting of their text); nothing outside ~/selftest */
    static String makeScript() {
        StringBuilder b = new StringBuilder("d=\"$HOME/selftest/calc\"; rm -rf \"$d\"; mkdir -p \"$d\" || exit 1\n");
        for (String[] f : SelfTest.PROJECT_FILES)
            b.append("printf '%s' '").append(android.util.Base64.encodeToString(f[1].getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP))
             .append("' | base64 -d > \"$d/").append(f[0]).append("\" || exit 1\n");
        return b.append("echo MADE\n").toString();
    }
    /** one short job in Termux through Core's own path; exit 1 when Termux did not answer in time */
    static SelfTest.Answer project(Context c, String script) throws Exception {
        JSONObject d = MeridianSetup.jobDoc(c, "selftest-", script, 60_000, false);
        if (d.length() == 0) return new SelfTest.Answer(1, "", "Termux did not answer within 60 s");
        if ("error".equals(d.optString("state")) && d.optString("text").isEmpty()) return new SelfTest.Answer(1, "", d.optString("err"));
        return ok(d.optString("text"));
    }

    static String one(String s) { return s == null ? "" : s.replace('\n', ' ').replace('\r', ' ').trim(); }
    static SelfTest.Answer ok(String out) { return new SelfTest.Answer(0, out, ""); }
}
