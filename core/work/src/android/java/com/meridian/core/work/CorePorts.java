package com.meridian.core.work;

import android.content.Context;
import android.content.Intent;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

import meridian.core.work.HfLink;
import meridian.core.work.ModelPin;
import meridian.core.work.TermuxStream;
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

    /** what this server holds in memory, as its holder read it (start.sh numbers.json): ownMb is its alone, heldMb with the
     *  model file's pages, which Android may take back at any time */
    private static void memory(int port, JSONObject o) throws Exception {
        String[] r = WorkService.quickGet("http://127.0.0.1:" + port + "/numbers.json");
        if (!"200".equals(r[0]) || !r[1].startsWith("{")) return;
        JSONObject n = new JSONObject(r[1]);
        if (n.optLong("held") > 0) o.put("ownMb", n.optLong("own") / 1024).put("heldMb", n.optLong("held") / 1024);
    }

    /** every port: {port, name, role, owner, what, keep, idle, health, model, build, ctx (as shipped)} and what is there now
     *  (PortStarts.row): state (loaded, starting, stopped, failed), running, ctxNow, vision, tps, busy, paused, why; freeMb: the phone's free memory */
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
            boolean up = h == Router.Health.UP || h == Router.Health.BUSY;
            meridian.engine.router.Choice.Seat seat = up && "chat".equals(j.optString("role")) ? WorkService.seat(port) : null;
            meridian.core.work.ModelFacts.Speed sp = WorkService.SPEED;
            o.put("health", h == null ? "DOWN" : h.name());
            for (java.util.Map.Entry<String, Object> e : WorkService.starts(c).row(port, h, WorkService.PAUSED.contains(port), WorkService.PORT_USE.isInUse(port), seat, seat == null || sp == null || seat.model.isEmpty() ? 0 : sp.of(port, seat.model), System.currentTimeMillis(), java.time.ZoneId.systemDefault()).entrySet()) o.put(e.getKey(), e.getValue());
            if (Topology.text(c, "topology/ports/" + d + "/model.json") != null) o.put("pinned", true);
            if (up) memory(port, o);
            out.put(o);
        }
        JSONObject ph = PhoneReader.latest();
        JSONObject all = new JSONObject().put("ok", true).put("ports", out).put("freeMb", ph == null ? -1 : ph.optLong("memAvail", -1024) / 1024).put("totalMb", ph == null ? -1 : ph.optLong("memTotal", -1024) / 1024);
        String ran = FamilyDataProvider.portData(c, "tlm.answers", null);
        if (ran != null) all.put("answers", new JSONObject(ran).optJSONArray("answers"));
        return all.toString();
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

    /** what is on a port now, read in Termux: its process and since when, whether it answers, and the end of its own log. Blocks up to 20 s */
    public static String evidence(Context c, int port) {
        String p = String.valueOf(port);
        String cmd = "P=" + p + "; ps -A -o pid,etime,rss,args 2>/dev/null | grep -- \"--port $P\" | grep -v 'grep\\|meridian-hold' | cut -c1-200 | sed 's/^/process: /' | head -n 3; "
            + "R=$(curl -s -m 5 -w ' in %{time_total} s' http://127.0.0.1:$P/health 2>/dev/null | cut -c1-300); echo \"answer: ${R:-none in 5 s}\"; "
            + "for L in \"$HOME/.meridian/ports/$P/server.log\" $([ $P = 8086 ] && echo \"$HOME/.meridian/logs/vector-search-server.log\"); do [ -f \"$L\" ] && { echo \"log: $L, $(wc -c < \"$L\") bytes\"; tail -n 14 \"$L\" | cut -c1-220; }; done; true";
        TermuxRunner.Streamed s = TermuxRunner.stream(c, null, cmd, null, 20000);
        return s.text == null || s.text.trim().isEmpty() ? "Termux did not answer: " + s.err : s.text.trim();
    }

    /** starts one port through Core's wake job (its Fit decides first); the result lands on tlm.work.core under the id */
    public static String start(Context c, int port) throws Exception { return start(c, port, false); }
    /** fresh: its preset was just changed, so a server that runs something else is replaced */
    private static String start(Context c, int port, boolean fresh) throws Exception {
        String id = "boot-" + port + "-" + System.currentTimeMillis();
        Intent i = new Intent(c, WorkService.class).setAction(WorkService.ACTION).putExtra("kind", "wake").putExtra("app", "core").putExtra("id", id).putExtra("job", String.valueOf(port)).putExtra("on", fresh);
        if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        return new JSONObject().put("ok", true).put("id", id).put("note", "Core starts " + port + " if it fits in RAM").toString();
    }

    /** Aurora on Core's own page asks a model: the same work job as an app's (MeridianWork http or route), always by a job's name.
        Its record is read like any other: tlm.work.core, by id */
    public static String model(Context c, String id, String job, String path, String body, String pick, boolean route, String text) {
        Intent i = new Intent(c, WorkService.class).setAction(WorkService.ACTION).putExtra("kind", route ? "route" : "http").putExtra("app", "core").putExtra("id", id)
            .putExtra("job", job).putExtra("path", path.isEmpty() ? "/v1/chat/completions" : path).putExtra("body", body).putExtra("pick", pick).putExtra("text", text).putExtra("chars", String.valueOf(text.length()));
        if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        return "ok";
    }
    public static String stopModel(Context c, String id) {
        Intent i = new Intent(c, WorkService.class).setAction(WorkService.ACTION).putExtra("kind", "cancel").putExtra("app", "core").putExtra("id", id);
        if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        return "ok";
    }

    /** Aurora's Turbo from Core's page: a "turbo" work job (on, off, or job "state"); the page follows it with result(id) */
    public static String turbo(Context c, String job, boolean on) throws Exception {
        String id = "turbo-" + System.currentTimeMillis();
        Intent i = new Intent(c, WorkService.class).setAction(WorkService.ACTION).putExtra("kind", "turbo").putExtra("app", "core").putExtra("id", id)
            .putExtra("job", "state".equals(job) ? "state" : "").putExtra("on", on);
        if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        return new JSONObject().put("ok", true).put("id", id).toString();
    }

    /** whether Residency's idle rule allows this port to sleep (demand port with idle > 0; never always, manual, or main with idle 0) */
    public static boolean sleepable(Context c, int port) {
        return Topology.residency(c).idle(port, engine(c)) > 0;
    }

    /** stops a port through engine/stop-port only if it is up and genuinely idle (never kills an actively streaming port); returns true if stopped or already down */
    public static boolean stopIfIdle(Context c, int port) {
        return WorkService.PORT_USE.stopIfIdle(port, WorkService.PROBE,
            () -> { WorkService.WakeGate g = WorkService.GATE; if (g != null) g.ended(c, port); },
            () -> {
                try {
                    JSONObject r = new JSONObject(stop(c, port));
                    return r.optBoolean("ok", false);
                } catch (Throwable t) {
                    android.util.Log.w("core.ports", "stopIfIdle failed for port " + port, t);
                    return false;
                }
            });
    }

    /** stops a port for another engine and waits until its server is gone: "" or why not (PortStarts.mayStop: only an idle
     *  port the owner lets sleep). Blocks. */
    static String rest(Context c, int port) {
        Residency r = Topology.residency(c);
        String eng = engine(c);
        Router.Health h = WorkService.PROBE.look(port);
        String no = meridian.core.work.PortStarts.mayStop(port, r.keep(port, eng), r.idle(port, eng), h, WorkService.PAUSED.contains(port), WorkService.PORT_USE.isInUse(port));
        if (!no.isEmpty()) return no;
        String[] why = { "" };
        boolean ok = WorkService.PORT_USE.stopIfIdle(port, WorkService.PROBE, () -> { WorkService.WakeGate g = WorkService.GATE; if (g != null) g.ended(c, port); }, () -> {
            try {
                String last = TermuxStream.last(sh(c, "sh " + ENG + "/stop-port/script/stop.sh\" " + port, null));
                if (!last.equals("STOPPED " + port) && !last.equals("NONE " + port)) { why[0] = "Port " + port + " did not stop. Stop it in Core › Models."; return false; }
                WorkService.WakeGate g = WorkService.GATE; if (g != null) g.ended(c, port);
                return true;
            } catch (Exception e) { why[0] = "Port " + port + " was not stopped: " + e.getMessage(); return false; }
        });
        return ok ? "" : why[0].isEmpty() ? "Port " + port + " is answering now. Try again when it is done." : why[0];
    }

    /** stops what runs on one port (engine/stop-port: that port's server and nothing else) */
    public static String stop(Context c, int port) throws Exception {
        String e = TermuxRunner.fire(c, "sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/stop-port/script/stop.sh\" " + port, null);
        if (e == null) {
            WorkService.WakeGate g = WorkService.GATE;
            if (g != null) g.ended(c, port);
        }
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
        WorkService.JobGate gate = WorkService.JOB_GATE;
        String[] why = new String[1];
        long lease = gate == null ? -1L : gate.acquire(c, "model-fetch:" + port, "download", 128, 0, true, true, true, 0L, why);
        if (lease == 0L) return new JSONObject().put("ok", false).put("why", "Governor held back download: " + why[0]).toString();
        try {
        PROGRESS.put(port, "0 " + m.optLong("size") + " " + m.optString("name"));
        final String file = m.optString("name");
        TermuxRunner.Streamed s = TermuxRunner.stream(c, null, script, new TermuxStream.Listener() {
            public void pid(int pid) { }
            public void text(String soFar) {
                String progressLine = TermuxStream.last(soFar);
                if (progressLine.startsWith("PROGRESS ")) PROGRESS.put(port, progressLine.substring(9) + " " + file);
            }
        }, 20000);
        if (s.err.length() > 0) { PROGRESS.remove(port); return new JSONObject().put("ok", false).put("why", s.err).toString(); }
        PROGRESS.remove(port);
        String last = TermuxStream.last(s.text);
        if (last.startsWith("OK ")) return new JSONObject().put("ok", true).put("note", last).toString();
        return new JSONObject().put("ok", false).put("why", last.isEmpty() ? "the download did not finish" : last).toString();
        } finally { if (lease > 0L && gate != null) gate.release(c, lease); }
    }

    /* ---------------------------------------------------------------- models: any model on any port, every change undoable */

    private static final String ENG = "\"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}";
    /** each port's download, while it runs: "got total" bytes, or the last line */
    static final java.util.concurrent.ConcurrentHashMap<Integer, String> PROGRESS = new java.util.concurrent.ConcurrentHashMap<>();

    private static JSONObject no(String why) throws Exception { return new JSONObject().put("ok", false).put("why", why == null || why.isEmpty() ? "no answer" : why); }
    /** Self-Test: what a command in Termux costs over the open line and by itself (TermuxRunner.measure) */
    public static String lineCost(Context c) { return TermuxRunner.measure(c); }

    private static String sh(Context c, String cmd, TermuxStream.Listener l) throws Exception {
        TermuxRunner.Streamed s = TermuxRunner.stream(c, null, cmd, l, 20000);
        if (s.err.length() > 0) throw new IllegalStateException(s.err);
        return s.text;
    }
    private static String q(String v) {   // one shell word: plain names and paths only
        if (v == null || !v.matches("[A-Za-z0-9._,/ =:+-]{0,400}") || v.contains("'")) throw new IllegalArgumentException("not a usable value");
        return "'" + v + "'";
    }

    /** the phone's model files, the stopped downloads, the trash, and each port's own preset (model-catalog/script/models.sh) */
    public static String models(Context c) throws Exception {
        String out;
        try { out = sh(c, "sh " + ENG + "/model-catalog/script/models.sh\" list", null); } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        JSONArray files = new JSONArray(), parts = new JSONArray(), trash = new JSONArray(); JSONObject presets = new JSONObject(), compared = new JSONObject();
        for (String l : out.split("\n")) {
            String[] w = l.trim().split(" ");
            if (w[0].equals("FILE") && w.length >= 4) {
                JSONArray u = new JSONArray(); if (!w[3].equals("-")) for (String x : w[3].split(",")) u.put(Integer.parseInt(x));
                files.put(new JSONObject().put("name", w[1]).put("size", Long.parseLong(w[2])).put("users", u));
            } else if (w[0].equals("PART") && w.length >= 3) parts.put(new JSONObject().put("name", w[1]).put("size", Long.parseLong(w[2])));
            else if (w[0].equals("TRASH") && w.length >= 3) trash.put(new JSONObject().put("name", w[1]).put("size", Long.parseLong(w[2])));
            else if (w[0].equals("PRESET") && w.length >= 5)
                presets.put(w[1], new JSONObject().put("model", w[2].equals("-") ? "" : w[2]).put("ctx", w[3].equals("-") ? "" : w[3]).put("undo", Integer.parseInt(w[4])));
            else if (w[0].equals("COMPARED") && w.length >= 8) {
                JSONArray of = compared.optJSONArray(w[1]); if (of == null) compared.put(w[1], of = new JSONArray());
                of.put(new JSONObject().put("name", w[2]).put("writes", Double.parseDouble(w[3])).put("reads", Double.parseDouble(w[4])).put("disk", Integer.parseInt(w[5])).put("own", Integer.parseInt(w[6])).put("end", w[7]));
            }
        }
        return new JSONObject().put("ok", true).put("files", files).put("parts", parts).put("trash", trash).put("presets", presets).put("compared", compared).put("progress", new JSONObject(PROGRESS)).toString();
    }

    /** the downloads running now, port → "got total name" (no Termux call: cheap enough to poll) */
    public static String progress() throws Exception { return new JSONObject().put("ok", true).put("progress", new JSONObject(PROGRESS)).toString(); }

    /** the models Boot offers for download (engine/model-catalog/conf/catalog.json) */
    public static String catalog(Context c) throws Exception {
        String raw = Topology.text(c, "topology/catalog.json");
        if (raw == null) return no("no catalog in this build").toString();
        return new JSONObject().put("ok", true).put("models", new JSONObject(raw).optJSONArray("models")).toString();
    }

    /** one preset key (MODEL, CTX, THREADS, NGL, ARGS) through port-preset/script/change.sh; a running port is started
     *  again with it (start.sh replaces a server whose preset changed) */
    public static String change(Context c, int port, String key, String value) throws Exception {
        if (!List.of("MODEL", "CTX", "THREADS", "NGL", "ARGS").contains(key)) return no("that cannot be changed here").toString();
        return preset(c, port, q(key) + " " + q(value), "MODEL".equals(key));
    }
    /** the change before, step by step (the model may be what changed) */
    public static String undo(Context c, int port) throws Exception { return preset(c, port, "--undo", true); }
    /** back to the preset Meridian shipped (itself undoable; the model may be what changed) */
    public static String shipped(Context c, int port) throws Exception { return preset(c, port, "--shipped", true); }

    private static boolean embedding(Context c, int port) {
        String pj = Topology.text(c, "topology/ports/" + port + "/port.json");
        if (pj == null) return false;
        try { return "embedding".equals(new JSONObject(pj).optString("role")); } catch (Exception e) { return false; }
    }

    /** the embedding port's model changed: wait until that port answers, then rebuild the search index for the new model.
     *  Not waited on. The index file keeps its name, so the old one is served until this finishes. */
    private static String reindex(Context c, int port) {
        WorkService.JobGate gate = WorkService.JOB_GATE;
        String[] why = new String[1];
        long lease = gate == null ? -1L : gate.acquire(c, "search-reindex:" + port, "index", 256, 1, false, false, true, 300_000L, why);
        if (lease == 0L) return " · search index rebuild deferred by Governor (" + why[0] + ")";
        String script = "P=\"$HOME/.meridian/ports/" + port + "/preset.env\"\n"
            + "i=0\n"
            + "while [ \"$i\" -lt 30 ]; do curl -sf -m 2 \"http://127.0.0.1:" + port + "/health\" >/dev/null && break; i=$((i+1)); sleep 2; done\n"
            + "curl -sf -m 2 \"http://127.0.0.1:" + port + "/health\" >/dev/null || exit 0\n"
            + "M=$(sed -n \"s/^MODEL='\\(.*\\)'$/\\1/p\" \"$P\" | head -n 1)\n"
            + "B=$(basename \"$M\")\n"
            + "[ -n \"$B\" ] || exit 0\n"
            + "python3 \"$HOME/.meridian/bin/build_vectors.py\" --url \"http://127.0.0.1:" + port + "\" --model \"$B\"\n";
        if (TermuxRunner.fire(c, script, null) != null) { if (lease > 0L) gate.release(c, lease); return " · the search index was not built again: Termux did not take the command"; }
        return " · the search index is being built again";   /* its share ends by itself (maxMs): nobody waits for the end */
    }

    private static String preset(Context c, int port, String args, boolean modelMayChange) throws Exception {
        String last;
        try { last = TermuxStream.last(sh(c, "sh " + ENG + "/port-preset/script/change.sh\" " + port + " " + args, null)); } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        if (!(last.startsWith("OK ") || last.startsWith("UNDONE ") || last.startsWith("SHIPPED ") || last.startsWith("NOTHING "))) return no(last).toString();
        boolean changed = !last.startsWith("NOTHING ");
        Router.Health is = WorkService.PROBE.look(port); boolean up = is == Router.Health.UP || is == Router.Health.LOADING, busy = is == Router.Health.BUSY;
        boolean embed = changed && modelMayChange && embedding(c, port);
        if (changed && (up || embed)) start(c, port, true);
        String ix = embed ? reindex(c, port) : "";
        return new JSONObject().put("ok", true).put("note", last + (changed && up ? " · started again with it" : changed && busy && !embed ? " · it is answering somebody now: start it again when it is done" : "") + ix).toString();
    }

    /** every large model of the phone answers the same on this port, started as Meridian starts it (port-preset/script/compare.sh);
     *  the numbers stand beside the models afterwards. Changes no preset. Blocks for minutes. */
    public static String compare(Context c, int port) throws Exception {
        WorkService.JobGate gate = WorkService.JOB_GATE; String[] why = new String[1];
        if (WorkService.PORT_USE.isInUse(port)) return no("it is answering somebody now").toString();
        long lease = gate == null ? -1L : gate.acquire(c, "compare:" + port, "test", 1024, 4, false, false, false, 0L, why);
        if (lease == 0L) return no("Governor held it back: " + why[0]).toString();
        try {
            PROGRESS.put(port, "measuring the models, a few minutes");
            String last = TermuxStream.last(sh(c, "sh " + ENG + "/port-preset/script/compare.sh\" " + port, new TermuxStream.Listener() {
                public void pid(int pid) { }
                public void text(String soFar) {   /* which one is asked now, and what each that was asked gave */
                    String now = "", got = ""; for (String l : soFar.split("\n")) { String[] w = l.trim().split(" ");
                        if (w.length == 4 && w[0].equals("MODEL")) now = "measuring " + w[3].replace(".gguf", "") + ", " + w[1] + " of " + w[2];
                        else if (w.length == 3 && w[0].equals("TRY")) got += (got.isEmpty() ? " | " : " \u00b7 ") + w[1].replace(".gguf", "") + " " + w[2]; }
                    if (!now.isEmpty()) PROGRESS.put(port, now + got); }
            }));
            String[] w = last.split(" ");
            if (!last.startsWith("OK ") || w.length < 3) return no(last.startsWith("WARN ") ? last.substring(5) : last.equals("Terminated") || last.isEmpty() ? "It was stopped before the last model" : last).toString();
            return new JSONObject().put("ok", true).put("note", "Fastest on this phone: " + w[1].replace(".gguf", "") + ", " + w[2] + " tokens a second. The numbers of all stand under Change model").toString();
        } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        finally { PROGRESS.remove(port); if (lease > 0L && gate != null) gate.release(c, lease); }
    }

    /** how many cores the port's large mixture answers fastest with, measured on this phone (port-preset/script/cores.sh, about 5
     *  minutes); the next start uses it. The page sees each try as it comes (progress). Blocks. */
    public static String cores(Context c, int port) throws Exception {
        WorkService.JobGate gate = WorkService.JOB_GATE; String[] why = new String[1];
        if (WorkService.PORT_USE.isInUse(port)) return no("it is answering somebody now").toString();
        long lease = gate == null ? -1L : gate.acquire(c, "cores:" + port, "test", 1024, 4, false, false, false, 0L, why);
        if (lease == 0L) return no("Governor held it back: " + why[0]).toString();
        try {
            PROGRESS.put(port, "measuring the cores, about 5 minutes");
            String last = TermuxStream.last(sh(c, "sh " + ENG + "/port-preset/script/cores.sh\" " + port, new TermuxStream.Listener() {
                public void pid(int pid) { }
                public void text(String soFar) { String l = TermuxStream.last(soFar); if (l.startsWith("TRY ")) { String[] w = l.split(" "); if (w.length > 2) PROGRESS.put(port, "cores " + w[1] + ": " + w[2] + " tokens a second"); } }
            }));
            String[] w = last.split(" ");
            if (!last.startsWith("OK ") || w.length < 4) return no(last.startsWith("WARN ") ? last.substring(5) : last).toString();
            return new JSONObject().put("ok", true).put("note", "Port " + port + " now uses cores " + w[1] + ": " + w[3] + " tokens a second, the fastest measured on this phone").toString();
        } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        finally { PROGRESS.remove(port); if (lease > 0L && gate != null) gate.release(c, lease); }
    }

    /** Fit, the RAM check before a start. No file means on. "off" writes ~/.meridian/fit.off, "on" removes it, anything else reads it. */
    public static String fit(Context c, String op) throws Exception {
        String cmd;
        if ("off".equals(op)) cmd = "mkdir -p \"$HOME/.meridian\" && touch \"$HOME/.meridian/fit.off\" && echo OFF";
        else if ("on".equals(op)) cmd = "rm -f \"$HOME/.meridian/fit.off\" && echo ON";
        else if (op == null || op.isEmpty() || "read".equals(op)) cmd = "[ -f \"$HOME/.meridian/fit.off\" ] && echo OFF || echo ON";
        else return no("Fit is on or off").toString();
        String last;
        try { last = TermuxStream.last(sh(c, cmd, null)); } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        if (!"ON".equals(last) && !"OFF".equals(last)) return no(last.isEmpty() ? "no answer" : last).toString();
        boolean on = "ON".equals(last);
        return new JSONObject().put("ok", true).put("on", on).put("note", on ? "Fit is on: a start checks the model fits in RAM" : "Fit is off: a start does not check RAM").toString();
    }

    /** the model folder: trash NAME, restore NAME, empty, cancel NAME (a stopped download) */
    public static String files(Context c, String op, String name) throws Exception {
        if (!List.of("trash", "restore", "empty", "cancel").contains(op)) return no("unknown action").toString();
        if (!op.equals("empty") && (name == null || !name.matches("[A-Za-z0-9._-]{1,180}"))) return no("which file?").toString();
        String last;
        try { last = TermuxStream.last(sh(c, "sh " + ENG + "/model-catalog/script/models.sh\" " + op + (op.equals("empty") ? "" : " " + q(name)), null)); } catch (IllegalStateException e) { return no(e.getMessage()).toString(); }
        boolean ok = last.startsWith("TRASHED ") || last.startsWith("RESTORED ") || last.startsWith("EMPTIED ") || last.startsWith("CANCELLED ");
        return (ok ? new JSONObject().put("ok", true).put("note", last) : no(last)).toString();
    }

    /** download a model for a port and use it: a catalog entry (id) or any Hugging Face file (link), pinned by size and
     *  SHA-256; when it is checked it becomes the port's MODEL (undoable) and the port starts with it. Blocks. */
    public static String get(Context c, int port, String id, String link) throws Exception {
        WorkService.JobGate gate = WorkService.JOB_GATE;
        String[] why = new String[1];
        long lease = gate == null ? -1L : gate.acquire(c, "model-get:" + port, "download", 128, 0, true, true, true, 0L, why);
        if (lease == 0L) return no("Governor held back download: " + why[0]).toString();
        try {
        String name, url, sha; long size;
        if (id != null && !id.isEmpty()) {
            JSONObject m = null; JSONArray all = new JSONObject(catalog(c)).optJSONArray("models");
            for (int i = 0; all != null && i < all.length(); i++) if (id.equals(all.getJSONObject(i).optString("id"))) m = all.getJSONObject(i);
            if (m == null) return no("not in the catalog").toString();
            name = m.optString("name"); url = m.optString("url"); sha = m.optString("sha"); size = m.optLong("size");
        } else {
            HfLink h;
            try { h = HfLink.parse(link); } catch (IllegalArgumentException e) { return no(e.getMessage()).toString(); }
            java.net.HttpURLConnection k = (java.net.HttpURLConnection) new java.net.URL(h.url).openConnection();
            k.setRequestMethod("HEAD"); k.setInstanceFollowRedirects(false); k.setConnectTimeout(10000); k.setReadTimeout(15000);
            java.util.Map<String, String> hd = new java.util.HashMap<>();
            try {
                int code = k.getResponseCode();
                for (java.util.Map.Entry<String, List<String>> e : k.getHeaderFields().entrySet()) if (e.getKey() != null && !e.getValue().isEmpty()) hd.put(e.getKey(), e.getValue().get(0));
                if (code == 401 || code == 403) return no("Hugging Face wants a sign-in for this model (a gated repository)").toString();
                if (code == 404) return no("Hugging Face has no such file").toString();
            } finally { k.disconnect(); }
            long[] n = HfLink.sizeOf(hd); sha = HfLink.shaOf(hd);
            if (n == null || sha == null) return no("Hugging Face did not give this file's size and checksum, so it is not downloaded").toString();
            name = h.name; url = h.url; size = n[0];
        }
        String script;
        try { script = ModelPin.script(name, url, sha, size); } catch (IllegalArgumentException e) { return no(e.getMessage()).toString(); }
        PROGRESS.put(port, "0 " + size + " " + name);
        final String file = name;
        String last;
        try {
            last = TermuxStream.last(sh(c, script, new TermuxStream.Listener() {
                public void pid(int pid) { }
                public void text(String soFar) {
                    String l = TermuxStream.last(soFar);
                    if (l.startsWith("PROGRESS ")) PROGRESS.put(port, l.substring(9) + " " + file);
                }
            }));
        } catch (IllegalStateException e) { PROGRESS.remove(port); return no(e.getMessage()).toString(); }
        PROGRESS.remove(port);
        if (!last.startsWith("OK ")) return no(last).toString();
        String used = change(c, port, "MODEL", name);
        JSONObject u = new JSONObject(used);
        if (!u.optBoolean("ok")) return no("downloaded, but not set: " + u.optString("why")).toString();
        String un = u.optString("note");
        boolean index = un.contains("search index");
        if (!un.contains("started again") && !index && WorkService.PROBE.look(port) != Router.Health.UP) start(c, port);
        return new JSONObject().put("ok", true).put("note", last + " · now " + port + "'s model; Core starts it" + (index ? " · the search index is being built again" : "")).toString();
        } finally { if (lease > 0L && gate != null) gate.release(c, lease); }
    }

    /* ---------------------------------------------------------------- the search index: progress, what went wrong, the fix */

    /** the first port whose port.json has this role (search, embedding), or 0 */
    private static int portOf(Context c, String role) throws Exception {
        String[] dirs = c.getAssets().list("topology/ports");
        for (String d : dirs == null ? new String[0] : dirs) {
            if (!d.matches("\\d+")) continue;
            String pj = Topology.text(c, "topology/ports/" + d + "/port.json");
            if (pj != null && role.equals(new JSONObject(pj).optString("role"))) return Integer.parseInt(d);
        }
        return 0;
    }
    private static JSONObject local(int port, String path, String body) throws Exception {
        java.net.HttpURLConnection k = (java.net.HttpURLConnection) new java.net.URL("http://127.0.0.1:" + port + path).openConnection();
        k.setConnectTimeout(1500); k.setReadTimeout(4000);
        if (body != null) { k.setRequestMethod("POST"); k.setDoOutput(true); k.setRequestProperty("Content-Type", "application/json"); k.getOutputStream().write(body.getBytes("UTF-8")); }
        try (java.io.InputStream in = k.getResponseCode() < 400 ? k.getInputStream() : k.getErrorStream()) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while (in != null && (n = in.read(b)) > 0) o.write(b, 0, n);
            return new JSONObject(o.toString("UTF-8"));
        } finally { k.disconnect(); }
    }

    /** the search server's own account of the index (its /health and the build log's last lines); all on the phone */
    public static String search(Context c) throws Exception {
        int sp = portOf(c, "search");
        if (sp == 0) return no("no search port in this build").toString();
        try {
            JSONObject h = local(sp, "/health", null);
            JSONObject b = h.optJSONObject("build");
            if (b != null && (b.optBoolean("running") || !b.optString("problem").isEmpty())) h.put("log", local(sp, "/buildlog", null).optJSONArray("lines"));
            return h.put("ok", true).put("port", sp).toString();
        } catch (Exception e) {
            return no("the search port " + sp + " does not answer: start it in Boot").put("port", sp).toString();
        }
    }

    /** a fix the search server named: resume or fresh (build again), start-embedding (start that port). Called only by the
     *  repair desk (care/maintenance, finding index:FIX), which writes it to the Trust Ledger; Boot's buttons go there too */
    public static String searchFix(Context c, String fix) throws Exception {
        if ("start-embedding".equals(fix)) {
            int ep = portOf(c, "embedding");
            return ep == 0 ? no("no embedding port in this build").toString() : start(c, ep);
        }
        if (!"resume".equals(fix) && !"fresh".equals(fix)) return no("unknown fix").toString();
        WorkService.JobGate gate = WorkService.JOB_GATE;
        String[] why = new String[1];
        long lease = gate == null ? -1L : gate.acquire(c, "search-fix:" + fix, "index", 256, 1, false, false, true, 300_000L, why);
        if (lease == 0L) return no("Governor held back index rebuild: " + why[0]).toString();
        int sp = portOf(c, "search");
        try {
            JSONObject r = local(sp, "/rebuild", "fresh".equals(fix) ? "{\"fresh\":true}" : "{}");
            return r.put("ok", r.optBoolean("ok")).toString();
        } catch (Exception e) { if (lease > 0L) gate.release(c, lease); return no("the search port " + sp + " does not answer: start it in Boot").toString(); }
    }
}
