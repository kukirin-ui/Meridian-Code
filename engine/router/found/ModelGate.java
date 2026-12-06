// found: clean-meridian@26d29d4 apps/core/android/core/src/main/java/com/meridian/core/work/ModelGate.java, whole file (lines 1-254)
package com.meridian.core.work;

import com.meridian.core.data.PortRules;

import java.net.URI;
import java.util.List;
import java.util.Map;

/**
 * 2.6.58: Chat's model servers are shared through Core. Plain Java, no Android: the JVM tests run it as it is.
 *
 * 3.0.30 Core routes every model job (docs/ports.json "models", generated into ModelRoles): an app sends a job ("fix", "judge",
 * "read", "aurora" ...) and resolve() picks the server. A seat job has one server; a chain job takes the first server of its
 * order that is up and free. 8080 is Chat's main model, 8081 helper, 8082 judge (any size), 8083 NullCloud's own. Any other family app may use
 * Chat's servers, but only through Core's WorkService "http" job, and only when the server is free. When Chat (or another job)
 * is using it, Core holds the job and asks the owner on the phone: Allow (send now) or Deny. A job also goes on its own as soon
 * as the server is free again. Chat's own jobs are never held.
 *
 * Busy means: llama-server's /slots shows a slot with is_processing true, or /health answers 503 ("no slot available" in older
 * builds), or another Core job is streaming from that server right now.
 */
public final class ModelGate {
    private ModelGate() { }

    /** Chat's model ports: the servers ModelRoles gives to Chat (docs/ports.json models). */
    public static final int[] CHAT_PORTS = chatServers();
    private static int[] chatServers() {
        java.util.List<Integer> l = new java.util.ArrayList<Integer>();
        for (String[] s : ModelRoles.SERVERS) if ("chat".equals(s[1])) l.add(Integer.parseInt(s[0]));
        int[] out = new int[l.size()]; for (int i = 0; i < out.length; i++) out[i] = l.get(i);
        return out;
    }
    /** How long a held job waits for a free server or an answer before it ends with an error. */
    public static final long MAX_WAIT_MS = 10 * 60 * 1000L;
    /** How often Core looks again while a job is held. Loopback answers in about a millisecond. */
    public static final long POLL_MS = 700L;

    /** The port of a loopback http URL (http://127.0.0.1:P/... or http://localhost:P/...), 0 for anything else. */
    public static int loopbackPort(String url) {
        if (!WorkUrls.isLoopbackHttp(url)) return 0;
        try { return new URI(url).getPort(); } catch (Exception e) { return 0; }
    }

    /** The Chat port a job from app goes to, or 0 when Core does not hold it (not a Chat port, or Chat's own job). */
    public static int heldPort(String app, String url, int[] chatPorts) {
        if ("chat".equals(app)) return 0;
        int p = loopbackPort(url);
        if (p == 0) return 0;
        for (int c : chatPorts == null ? CHAT_PORTS : chatPorts) if (c == p) return p;
        return 0;
    }

    /** Chat's ports: the fixed three plus every port named in Chat's prm.engine record (url, helper.url, judge.url, reader.url). */
    @SuppressWarnings("unchecked")
    public static int[] chatPorts(String engineJson) {
        java.util.LinkedHashSet<Integer> s = new java.util.LinkedHashSet<Integer>();
        for (int p : CHAT_PORTS) s.add(p);
        try {
            Object o = engineJson == null ? null : PortRules.parse(engineJson);
            if (o instanceof Map && ((Map<String, Object>) o).get("data") instanceof Map) o = ((Map<String, Object>) o).get("data");   // a stored envelope
            if (o instanceof Map) {
                Map<String, Object> m = (Map<String, Object>) o;
                add(s, m.get("url"));
                for (String k : new String[] { "helper", "judge", "reader" }) if (m.get(k) instanceof Map) add(s, ((Map<String, Object>) m.get(k)).get("url"));
            }
        } catch (IllegalArgumentException ignored) { }
        int[] out = new int[s.size()]; int i = 0;
        for (Integer p : s) out[i++] = p;
        return out;
    }
    private static void add(java.util.Set<Integer> s, Object url) { int p = url instanceof String ? loopbackPort(((String) url).replaceAll("/+$", "")) : 0; if (p > 0 && p != 8083 && p != 8087) s.add(p); }

    /**
     * Busy from llama-server's answers: slotsCode/slotsBody from GET /slots, healthCode from GET /health (0 = no answer).
     * /slots (on by default in llama-server) is a JSON array of slots with "is_processing". When /slots is off (501) or gives
     * no array, /health 503 means busy. No server at all is not "busy": the job then fails on its own, as before.
     */
    public static boolean busy(int slotsCode, String slotsBody, int healthCode) {
        /* read as text, not parsed: a long /slots answer may be cut at the read limit, and a cut array still says enough */
        if (slotsCode == 200 && slotsBody != null && slotsBody.contains("\"is_processing\"")) return IS_PROCESSING.matcher(slotsBody).find();
        return healthCode == 503;
    }
    private static final java.util.regex.Pattern IS_PROCESSING = java.util.regex.Pattern.compile("\"is_processing\"\\s*:\\s*true");

    /** What a held job does next. */
    public enum Step { GO, WAIT, DENIED, CANCELLED, TIMEOUT }

    public static Step next(boolean busy, boolean allowed, boolean denied, boolean cancelled, long waitedMs) {
        return next(busy, false, allowed, denied, cancelled, waitedMs);
    }

    /** 3.0.00: paused = the model is stopped while a game is in front (Gaming's helper). A paused model cannot answer at all, so
     *  a job waits for it without the 10-minute limit: until the game closes, the owner resumes it, or the job is cancelled.
     *  Allow on a paused model means "resume now" (WorkService resumes it first). */
    public static Step next(boolean busy, boolean paused, boolean allowed, boolean denied, boolean cancelled, long waitedMs) {
        if (cancelled) return Step.CANCELLED;
        if (denied) return Step.DENIED;
        if (paused) return Step.WAIT;
        if (allowed || !busy) return Step.GO;
        if (waitedMs >= MAX_WAIT_MS) return Step.TIMEOUT;
        return Step.WAIT;
    }

    /** The role of a model port, for the question on the phone (ModelRoles: docs/ports.json "models"). */
    public static String role(int port) {
        for (String[] s : ModelRoles.SERVERS) if (String.valueOf(port).equals(s[0])) return s[2] + " model";
        return "model";
    }

    /* ---------------------------------------------------------------- 3.0.30 routing: one table, seats and chains */

    /** What a quick look at a server says: UP (answers, a slot is free), BUSY (every slot works, or /slots is too slow to
     *  answer), LOADING (/health 503 while the model loads), DOWN (/health does not answer, or answers with a server error). */
    public enum Health { UP, BUSY, LOADING, DOWN }

    /** Reads a server's state; WorkService passes one that asks llama-server (/health, /slots) with short timeouts. */
    public interface Probe { Health look(int port); }

    /** Health from llama-server's answers: healthCode/healthBody from GET /health, slotsCode/slotsBody from GET /slots (0 = no answer). */
    public static Health health(int healthCode, String healthBody, int slotsCode, String slotsBody) {
        if (healthCode == 0) return Health.DOWN;
        if (healthCode == 503) {
            String b = healthBody == null ? "" : healthBody.toLowerCase(java.util.Locale.ROOT);
            return b.contains("loading") ? Health.LOADING : Health.BUSY;
        }
        if (healthCode >= 500) return Health.DOWN;
        /* /health answers but /slots does not in time: the server is working through a long prompt (llama-server answers
           /slots between batches), so it is busy, not down; a server that never answers /health is the down one */
        if (slotsCode == 0) return Health.BUSY;
        if (busy(slotsCode, slotsBody, 0)) return Health.BUSY;
        if (healthBody != null && healthBody.contains("\"no slot available\"")) return Health.BUSY;
        return Health.UP;
    }

    /** One job of the table. */
    public static final class Job {
        public final String name, kind, what; public final int[] ports;
        Job(String name, String kind, int[] ports, String what) { this.name = name; this.kind = kind; this.ports = ports; this.what = what; }
        public boolean chain() { return "chain".equals(kind); }
    }

    /** The job of that name, or null for a job the table does not declare. */
    public static Job job(String name) {
        if (name == null) return null;
        for (String[] j : ModelRoles.JOBS) if (j[0].equals(name)) {
            String[] ps = j[2].split(","); int[] out = new int[ps.length];
            for (int i = 0; i < ps.length; i++) out[i] = Integer.parseInt(ps[i].trim());
            return new Job(j[0], j[1], out, j[3]);
        }
        return null;
    }

    /** The answer of resolve(): port 0 = no model for this job now (the caller goes on without one); hold = another app's
     *  job on a busy seat waits for it (the 2.6.58 question on the phone); tried = every server looked at and why. */
    public static final class Route {
        public final String job; public final int port; public final boolean hold; public final String why;
        public final java.util.List<String> tried;
        Route(String job, int port, boolean hold, String why, java.util.List<String> tried) { this.job = job; this.port = port; this.hold = hold; this.why = why; this.tried = tried; }
        public boolean none() { return port == 0; }
    }

    /** A path for a model server: starts with "/", no scheme, host, user or backslash, so the address stays the chosen server. */
    public static boolean safePath(String path) {
        if (path == null || path.length() == 0 || path.length() > 200 || path.charAt(0) != '/' || path.startsWith("//")) return false;
        for (int i = 0; i < path.length(); i++) { char c = path.charAt(i); if (c < 0x21 || c > 0x7e || c == '\\' || c == '@' || c == '#') return false; }
        return !path.contains("://");
    }

    /**
     * Picks the server for a job. app: the calling app as Android names it; verified: false when Core could not confirm it (then
     * it is never treated as Chat). A seat job gets its server unless it is down, loading or cooling down after a failure; on a
     * busy seat another app's job is held (hold = true) as before, Chat's own goes at once. A chain job takes the first server
     * of its order that is UP and not cooling down; a busy, loading or down one is skipped. No server left: port 0.
     */
    public static Route resolve(String jobName, String app, boolean verified, Probe probe, Breaker breaker, long now) {
        java.util.List<String> tried = new java.util.ArrayList<String>();
        Job j = job(jobName);
        if (j == null) return new Route(jobName, 0, false, "unknown job \"" + jobName + "\" (docs/ports.json models)", tried);
        boolean chat = verified && "chat".equals(app);
        /* the breaker is for chains (skip a failed server, take the next); a seat has no next, so it is looked at every time:
           a seat that was down a moment ago and was just started (the Fixer loads its line) answers at once */
        if (!j.chain()) breaker = null;
        for (int port : j.ports) {
            String r = breaker == null ? null : breaker.blocked(port, now);
            if (r != null) { tried.add(port + " " + r); continue; }
            Health h = probe == null ? Health.UP : probe.look(port);
            if (h == Health.UP) { tried.add(port + " up"); return new Route(j.name, port, false, "", tried); }
            if (h == Health.BUSY && !j.chain()) {
                tried.add(port + " busy");
                return new Route(j.name, port, !chat, chat ? "" : "waits for Chat's " + role(port), tried);
            }
            tried.add(port + " " + h.name().toLowerCase(java.util.Locale.ROOT));
            if (breaker != null) { if (h == Health.DOWN) breaker.fail(port, now); else breaker.release(port); }
        }
        String why = j.chain() ? "no model free for \"" + j.name + "\" (" + join(tried) + "): going on without one"
                               : "the " + role(j.ports[0]) + " on " + j.ports[0] + " is not running (" + join(tried) + ")";
        return new Route(j.name, 0, false, why, tried);
    }

    /** The next server of a chain after a failed answer from port (connection lost, 5xx, context too small), or 0. */
    public static int after(String jobName, int port, Probe probe, Breaker breaker, long now, java.util.List<String> tried) {
        Job j = job(jobName);
        if (j == null || !j.chain()) return 0;
        boolean past = false;
        for (int p : j.ports) {
            if (p == port) { past = true; continue; }
            if (!past) continue;
            String r = breaker == null ? null : breaker.blocked(p, now);
            if (r != null) { tried.add(p + " " + r); continue; }
            Health h = probe == null ? Health.UP : probe.look(p);
            tried.add(p + " " + h.name().toLowerCase(java.util.Locale.ROOT));
            if (h == Health.UP) return p;
            if (breaker != null) { if (h == Health.DOWN) breaker.fail(p, now); else breaker.release(p); }
        }
        return 0;
    }

    /** True when an answer means "try the next server": no answer at all, a server error, or a prompt too long for its context. */
    public static boolean failover(int code, String err, String body) {
        if (code == 0) return err != null && err.length() > 0;
        if (code >= 500) return true;
        if (code == 400 && body != null) {
            String b = body.toLowerCase(java.util.Locale.ROOT);
            return b.contains("context") && (b.contains("exceed") || b.contains("too long") || b.contains("larger"));
        }
        return false;
    }

    private static String join(java.util.List<String> l) { StringBuilder b = new StringBuilder(); for (String s : l) { if (b.length() > 0) b.append(", "); b.append(s); } return b.toString(); }

    /**
     * Circuit breaker per server: a failure opens it for COOL_MS (the server is skipped); after that one request may test it
     * (half-open); a success closes it, another failure opens it again. Thread-safe; one per Core process.
     */
    public static final class Breaker {
        public static final long COOL_MS = 60_000L;
        private final java.util.Map<Integer, long[]> state = new java.util.concurrent.ConcurrentHashMap<Integer, long[]>();   // port -> {openUntil, testing}
        /** null when the server may be used now, else why not ("cooling down 42 s"). */
        public synchronized String blocked(int port, long now) {
            long[] s = state.get(port);
            if (s == null) return null;
            if (now < s[0]) return "failed, skipped " + ((s[0] - now + 999) / 1000) + " s more";
            if (s[1] == 1) return "being tested";
            s[1] = 1;   // half-open: this request is the test
            return null;
        }
        public synchronized void fail(int port, long now) { state.put(port, new long[] { now + COOL_MS, 0 }); }
        public synchronized void ok(int port) { state.remove(port); }
        /** a test request that ended without an answer either way (cancelled): the next one may test again */
        public synchronized void release(int port) { long[] s = state.get(port); if (s != null) s[1] = 0; }
    }
    public static final Breaker BREAKER = new Breaker();
}
