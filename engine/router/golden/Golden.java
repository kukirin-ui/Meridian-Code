package com.meridian.core.work;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the OLD ModelGate (unchanged) on random cases; RouterTest.sameAsOld checks the new router answers the same. */
public final class Golden {
    static final String[] HOSTS = { "http://127.0.0.1:", "http://localhost:", "https://127.0.0.1:", "http://127.0.0.2:", "http://127.0.0.1:1@evil.example:", "http://LOCALHOST:", "" };
    static final int[] PORTS = { 8080, 8081, 8082, 8083, 8087, 8089, 8090, 8095, 0, 65536, 99999, 1 };
    static final String[] PATHS = { "/v1/chat/completions", "/health", "", "/", "//x", "/a b", "/a\\b", "/a@b", "/a#b", "/x://y", "/slots?x=1", "/é" };
    static final String[] APPS = { "chat", "nullcloud", "parallel", "gaming", "core", null };
    static final String[] JOBS = { "aurora", "chat", "classify", "fix", "format", "helper", "judge", "read", "write", "anything", null };
    static final ModelGate.Health[] H = ModelGate.Health.values();

    public static void main(String[] a) throws Exception {
        Random r = new Random(20261208);
        JSONArray urls = new JSONArray();
        for (int k = 0; k < 3000; k++) {
            String u = HOSTS[r.nextInt(HOSTS.length)] + PORTS[r.nextInt(PORTS.length)] + PATHS[r.nextInt(PATHS.length)] + (r.nextInt(5) == 0 ? "/" : "");
            String p = PATHS[r.nextInt(PATHS.length)] + (r.nextInt(8) == 0 ? "x".repeat(r.nextInt(250)) : "");
            String app = APPS[r.nextInt(APPS.length)];
            urls.put(new JSONObject().put("url", u).put("path", p).put("app", app == null ? JSONObject.NULL : app)
                .put("port", ModelGate.loopbackPort(u)).put("safe", ModelGate.safePath(p)).put("held", ModelGate.heldPort(app, u, null)));
        }
        JSONArray engines = new JSONArray();
        for (int k = 0; k < 600; k++) {
            String e = engine(r);
            engines.put(new JSONObject().put("in", e == null ? JSONObject.NULL : e).put("ports", new JSONArray(ModelGate.chatPorts(e))));
        }
        String[] bodies = { null, "", "[{\"id\":0,\"is_processing\":true}]", "[{\"id\":0,\"is_processing\":false}]", "[{\"id\":0,\"is_processing\": true,\"params\":{\"n", "{\"status\":\"ok\"}",
            "{\"error\":{\"message\":\"Loading model\"}}", "{\"status\":\"no slot available\"}", "{\"error\":\"\"no slot available\"\"}", "LOADING", "[]" };
        int[] codes = { 0, 200, 501, 503, 500, 404, 502, 400 };
        JSONArray reads = new JSONArray();
        for (int k = 0; k < 2000; k++) {
            int hc = codes[r.nextInt(codes.length)], sc = codes[r.nextInt(codes.length)]; String hb = bodies[r.nextInt(bodies.length)], sb = bodies[r.nextInt(bodies.length)];
            String err = r.nextInt(3) == 0 ? null : r.nextBoolean() ? "" : "connection reset";
            String fb = new String[] { null, "", "the request exceeds the available context size", "Context too long", "context window larger", "bad json", "CONTEXT EXCEEDED" }[r.nextInt(7)];
            reads.put(new JSONObject().put("hc", hc).put("hb", hb == null ? JSONObject.NULL : hb).put("sc", sc).put("sb", sb == null ? JSONObject.NULL : sb)
                .put("busy", ModelGate.busy(sc, sb, hc)).put("health", ModelGate.health(hc, hb, sc, sb).name())
                .put("err", err == null ? JSONObject.NULL : err).put("fb", fb == null ? JSONObject.NULL : fb).put("failover", ModelGate.failover(hc, err, fb)));
        }
        JSONArray steps = new JSONArray();
        for (int k = 0; k < 1000; k++) {
            boolean[] b = new boolean[5]; for (int i = 0; i < 5; i++) b[i] = r.nextBoolean();
            long w = r.nextInt(4) == 0 ? ModelGate.MAX_WAIT_MS + r.nextInt(3) - 1 : r.nextInt(1000000);
            steps.put(new JSONObject().put("b", new JSONArray(b)).put("w", w).put("five", ModelGate.next(b[0], b[2], b[3], b[4], w).name()).put("six", ModelGate.next(b[0], b[1], b[2], b[3], b[4], w).name()));
        }
        /* routing: runs of calls on one breaker, the clock moving on, the servers' health changing between calls */
        JSONArray runs = new JSONArray();
        for (int k = 0; k < 300; k++) {
            ModelGate.Breaker br = new ModelGate.Breaker(); long now = 1_000_000L + r.nextInt(100000); JSONArray calls = new JSONArray();
            for (int c = 0, n = 5 + r.nextInt(30); c < n; c++) {
                now += new long[] { 0, 1, 999, 1000, 59_999, 60_000, 60_001, 120_000 }[r.nextInt(8)];
                final Map<Integer, ModelGate.Health> hs = new HashMap<>(); JSONObject hj = new JSONObject();
                for (int p : new int[] { 8080, 8081, 8082, 8083, 8089 }) if (r.nextInt(6) != 0) { ModelGate.Health h = H[r.nextInt(H.length)]; hs.put(p, h); hj.put(String.valueOf(p), h.name()); }
                ModelGate.Probe probe = r.nextInt(15) == 0 ? null : port -> { ModelGate.Health h = hs.get(port); return h == null ? ModelGate.Health.DOWN : h; };
                String job = JOBS[r.nextInt(JOBS.length)], app = APPS[r.nextInt(APPS.length)]; boolean ver = r.nextInt(4) != 0; int op = r.nextInt(10);
                JSONObject cj = new JSONObject().put("now", now).put("health", probe == null ? JSONObject.NULL : hj).put("job", job == null ? JSONObject.NULL : job).put("app", app == null ? JSONObject.NULL : app).put("verified", ver);
                if (op < 6) {
                    boolean nob = r.nextInt(10) == 0;
                    ModelGate.Route rt = ModelGate.resolve(job, app, ver, probe, nob ? null : br, now);
                    cj.put("op", "resolve").put("nobreaker", nob);
                    cj.put("port", rt.port).put("hold", rt.hold).put("why", rt.why).put("tried", new JSONArray(rt.tried)).put("rjob", rt.job == null ? JSONObject.NULL : rt.job);
                } else if (op < 8) {
                    int from = new int[] { 8080, 8081, 8082, 8083, 8089, 1 }[r.nextInt(6)]; List<String> tried = new ArrayList<>();
                    cj.put("op", "after").put("from", from).put("port", ModelGate.after(job, from, probe, br, now, tried)).put("tried", new JSONArray(tried));
                } else if (op < 9) { int p = new int[] { 8080, 8081, 8082, 8083 }[r.nextInt(4)]; br.ok(p); cj.put("op", "ok").put("from", p); }
                else { int p = new int[] { 8080, 8081, 8082, 8083 }[r.nextInt(4)]; br.fail(p, now); cj.put("op", "fail").put("from", p); }
                calls.put(cj);
            }
            runs.put(calls);
        }
        JSONArray roles = new JSONArray(); for (int p : PORTS) roles.put(ModelGate.role(p));
        System.out.println(new JSONObject().put("urls", urls).put("engines", engines).put("reads", reads).put("steps", steps).put("runs", runs).put("roles", roles)
            .put("chatPorts", new JSONArray(ModelGate.CHAT_PORTS)).toString());
    }

    static String engine(Random r) {
        switch (r.nextInt(8)) {
            case 0: return null;
            case 1: return "not json";
            case 2: return "[1,2]";
            default:
                JSONObject m = new JSONObject();
                if (r.nextInt(4) != 0) m.put("url", url(r));
                for (String k : new String[] { "helper", "judge", "reader", "other" }) if (r.nextInt(3) == 0) m.put(k, r.nextInt(5) == 0 ? (Object) url(r) : new JSONObject().put("url", url(r)));
                if (r.nextInt(5) == 0) m.put("url", 8080);
                return r.nextBoolean() ? new JSONObject().put("seq", 4).put("at", 1).put("from", "chat").put("data", m).toString() : m.toString();
        }
    }
    static String url(Random r) { return HOSTS[r.nextInt(HOSTS.length)] + PORTS[r.nextInt(PORTS.length)] + new String[] { "/v1", "/v1/", "/v1///", "", "/" }[r.nextInt(5)]; }
}
