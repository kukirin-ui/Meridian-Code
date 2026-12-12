package com.meridian.core.work;

import android.content.Context;
import android.content.Intent;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

import meridian.engine.porthealth.PortHealth;
import meridian.engine.residency.Residency;
import meridian.engine.router.Router;

/**
 * Core's page, Boot tab: the model ports as Core routes them. What each is (the topology Core carries: port.json and the
 * shipped preset), how it starts (keep and idle, with Chat's own choices on prm.engine: engine/residency-manager), whether it
 * answers now (Core's own probe), and, read in Termux on request, what runs there (engine/port-health). Start goes through
 * Core's wake job (Fit first: it starts nothing that does not fit in RAM); Stop through engine/stop-port. A port that
 * carries model.json can download that pinned file (engine/start-port/script/fetch-model.sh, the same check setup uses).
 */
public final class CorePorts {
    private CorePorts() { }

    private static String engine(Context c) { return FamilyDataProvider.portData(c, "prm.engine", null); }

    /** every port: {port, name, role, owner, what, keep, idle, health, paused, model, build, ctx} */
    public static String state(Context c) throws Exception {
        Residency r = Topology.residency(c);
        String eng = engine(c);
        JSONArray out = new JSONArray();
        String[] dirs = c.getAssets().list("topology/ports");
        java.util.Arrays.sort(dirs == null ? new String[0] : dirs);
        for (String d : dirs == null ? new String[0] : dirs) {
            if (!d.matches("\\d+")) continue;
            int port = Integer.parseInt(d);
            String pj = Topology.text(c, "topology/ports/" + d + "/port.json"), pr = Topology.text(c, "topology/ports/" + d + "/preset.env");
            JSONObject j = pj == null ? new JSONObject() : new JSONObject(pj);
            JSONObject o = new JSONObject().put("port", port).put("name", j.optString("name")).put("role", j.optString("role")).put("owner", j.optString("owner"))
                .put("what", j.optString("what")).put("keep", r.keep(port, eng)).put("idle", r.idle(port, eng));
            if (pr != null) for (String l : pr.split("\n")) {
                if (l.startsWith("MODEL='")) { String m = l.substring(7, l.length() - 1); o.put("model", m.substring(m.lastIndexOf('/') + 1)); }
                else if (l.startsWith("BUILD='")) o.put("build", l.substring(7, l.length() - 1));
                else if (l.startsWith("CTX='")) o.put("ctx", l.substring(5, l.length() - 1));
            }
            Router.Health h = WorkService.PROBE.look(port);
            o.put("health", h == null ? "DOWN" : h.name()).put("paused", WorkService.PAUSED.contains(port));
            if (Topology.text(c, "topology/ports/" + d + "/model.json") != null) o.put("pinned", true);
            out.put(o);
        }
        return new JSONObject().put("ok", true).put("ports", out).toString();
    }

    /** what runs on each port, read in Termux: {port, health, pid, ctx, anonMb, fileMb, model}; blocks up to 20 s */
    public static String deep(Context c) throws Exception {
        String[] dirs = c.getAssets().list("topology/ports");
        java.util.List<Integer> ps = new java.util.ArrayList<>();
        for (String d : dirs == null ? new String[0] : dirs) if (d.matches("\\d+")) ps.add(Integer.parseInt(d));
        int[] arr = new int[ps.size()]; for (int i = 0; i < arr.length; i++) arr[i] = ps.get(i);
        TermuxRunner.Streamed s = TermuxRunner.stream(c, null, PortHealth.command(arr), null, 20000);
        if (s.err.length() > 0) return new JSONObject().put("ok", false).put("why", s.err).toString();
        JSONArray out = new JSONArray();
        List<PortHealth.State> st = PortHealth.read(s.text);
        for (PortHealth.State x : st) out.put(new JSONObject(x.json()).put("foreign", x.foreign()));
        return new JSONObject().put("ok", true).put("ports", out).toString();
    }

    /** starts one port through Core's wake job (its Fit decides first); the result lands on tlm.work.core under the id */
    public static String start(Context c, int port) throws Exception {
        String id = "boot-" + port + "-" + System.currentTimeMillis();
        Intent i = new Intent(c, WorkService.class).setAction(WorkService.ACTION).putExtra("kind", "wake").putExtra("app", "core").putExtra("id", id).putExtra("job", String.valueOf(port));
        if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        return new JSONObject().put("ok", true).put("id", id).put("note", "Core starts " + port + " if it fits in RAM").toString();
    }

    /** stops what runs on one port (engine/stop-port: that port's server and nothing else) */
    public static String stop(Context c, int port) throws Exception {
        String e = TermuxRunner.fire(c, "sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/stop-port/script/stop.sh\" " + port, null);
        return e == null ? new JSONObject().put("ok", true).put("note", "stop sent to " + port).toString() : new JSONObject().put("ok", false).put("why", e).toString();
    }

    /** the newest result of a Boot start, from tlm.work.core */
    public static String result(Context c, String id) {
        String v = FamilyDataProvider.portData(c, "tlm.work.core", id);
        return v == null ? "{\"ok\":true,\"state\":\"waiting\"}" : v;
    }

    /** downloads the port's pinned model into Termux's ~/models (size and SHA-256; a mismatch is not kept). Blocks. */
    public static String fetch(Context c, int port) throws Exception {
        String raw = Topology.text(c, "topology/ports/" + port + "/model.json");
        if (raw == null) return new JSONObject().put("ok", false).put("why", "this port has no pinned model").toString();
        JSONObject m = new JSONObject(raw);
        String script;
        try {
            script = meridian.core.work.ModelPin.script(m.optString("name"), m.optString("url"), m.optString("sha"), m.optLong("size"));
        } catch (IllegalArgumentException e) {
            return new JSONObject().put("ok", false).put("why", e.getMessage()).toString();
        }
        TermuxRunner.Streamed s = TermuxRunner.stream(c, null, script, null, 20000);
        if (s.err.length() > 0) return new JSONObject().put("ok", false).put("why", s.err).toString();
        String last = "";
        for (String l : s.text.split("\n")) { String t = l.trim(); if (!t.isEmpty()) last = t; }
        if (last.startsWith("OK ")) return new JSONObject().put("ok", true).put("note", last).toString();
        return new JSONObject().put("ok", false).put("why", last.isEmpty() ? "the download did not finish" : last).toString();
    }
}
