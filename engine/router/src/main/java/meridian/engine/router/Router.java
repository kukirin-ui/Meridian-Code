package meridian.engine.router;

import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * Picks the model server for every job (the old Core ModelGate, 3.0.30): an app names a job ("fix", "judge", "read" ...),
 * never a port. A seat job has one server; a chain job takes the first server of its order that is up and not cooling
 * down. Another app's job on a busy seat of Chat's is held (the owner is asked on the phone: Allow or Deny); Chat's own
 * jobs are never held. Plain Java: what the servers say comes in through Probe, the clock as a number.
 */
public final class Router {
    /** How long a held job waits for a free server or an answer before it ends with an error. */
    public static final long MAX_WAIT_MS = 10 * 60 * 1000L;
    /** How often a held job looks again. Loopback answers in about a millisecond. */
    public static final long POLL_MS = 700L;
    /** NullCloud's own servers: never counted as Chat's, whatever Chat's engine record names. */
    static final Set<Integer> NOT_CHAT = Set.of(8083, 8087);

    public final Table table;
    /** Chat's servers in the table, in its order. */
    public final int[] chatPorts;

    public Router(Table table) { this.table = table; this.chatPorts = table.portsOf("chat"); }

    /** What a quick look at a server says: UP (answers, a slot is free), BUSY (every slot works, or /slots is too slow to
     *  answer), LOADING (/health 503 while the model loads), DOWN (/health does not answer, or answers with a server error). */
    public enum Health { UP, BUSY, LOADING, DOWN }

    /** Reads a server's state (the phone side asks llama-server's /health and /slots with short timeouts). */
    public interface Probe { Health look(int port); }

    /** What a held job does next. */
    public enum Step { GO, WAIT, DENIED, CANCELLED, TIMEOUT }

    /** The answer of resolve(): port 0 = no model for this job now (the caller goes on without one); hold = another app's
     *  job on a busy seat waits for it; tried = every server looked at and why. */
    public static final class Route {
        public final String job; public final int port; public final boolean hold; public final String why; public final List<String> tried;
        /** the ports in the order they were decided (after() goes on in it) */
        public final int[] order;
        /** a model runs, but none that can do this job: no other one is loaded for it */
        public final boolean unable;
        Route(String job, int port, boolean hold, String why, List<String> tried) { this(job, port, hold, why, tried, new int[0], false); }
        Route(String job, int port, boolean hold, String why, List<String> tried, int[] order, boolean unable) { this.job = job; this.port = port; this.hold = hold; this.why = why; this.tried = tried; this.order = order; this.unable = unable; }
        public boolean none() { return port == 0; }
        /** may a server be started for this job: none took it, and not because what runs cannot do it */
        public boolean mayWake() { return none() && !unable; }
    }

    /* ---------------------------------------------------------------- addresses */

    /** What an http job may name itself (no job): a model on this phone (loopbackHttp) or any https address. The old Core's
     *  WorkUrls.allowed, whose loopback check was this one's copy. */
    public static boolean allowedUrl(String url) { return url != null && (url.startsWith("https://") || loopbackHttp(url)); }

    /** http://127.0.0.1:PORT/... or http://localhost:PORT/...; the parsed host must be loopback (no user info such as 127.0.0.1:1@other.host). */
    public static boolean loopbackHttp(String url) {
        if (url == null || !(url.startsWith("http://127.0.0.1:") || url.startsWith("http://localhost:"))) return false;
        try {
            URI u = new URI(url); String host = u.getHost();
            return "http".equals(u.getScheme()) && u.getRawUserInfo() == null && u.getPort() > 0 && u.getPort() <= 65535
                && ("127.0.0.1".equals(host) || "localhost".equals(host));
        } catch (Exception e) { return false; }
    }

    /** The port of a loopback http URL, 0 for anything else. */
    public static int loopbackPort(String url) {
        if (!loopbackHttp(url)) return 0;
        try { return new URI(url).getPort(); } catch (Exception e) { return 0; }
    }

    /** A path for a model server: starts with "/", no scheme, host, user or backslash, so the address stays the chosen server. */
    public static boolean safePath(String path) {
        if (path == null || path.length() == 0 || path.length() > 200 || path.charAt(0) != '/' || path.startsWith("//")) return false;
        for (int i = 0; i < path.length(); i++) { char c = path.charAt(i); if (c < 0x21 || c > 0x7e || c == '\\' || c == '@' || c == '#') return false; }
        return !path.contains("://");
    }

    /* ---------------------------------------------------------------- sharing Chat's servers */

    /** The Chat port a job from app goes to, or 0 when it is not held (not a Chat port, or Chat's own job). ports null = the table's. */
    public int heldPort(String app, String url, int[] ports) {
        if ("chat".equals(app)) return 0;
        int p = loopbackPort(url);
        if (p == 0) return 0;
        for (int c : ports == null ? chatPorts : ports) if (c == p) return p;
        return 0;
    }

    /** Chat's ports: the table's plus every port named in Chat's engine record (url, helper.url, judge.url, reader.url). */
    @SuppressWarnings("unchecked")
    public int[] chatPorts(String engineJson) {
        LinkedHashSet<Integer> s = new LinkedHashSet<>();
        for (int p : chatPorts) s.add(p);
        try {
            Object o = engineJson == null ? null : Json.parse(engineJson);
            if (o instanceof Map && ((Map<String, Object>) o).get("data") instanceof Map) o = ((Map<String, Object>) o).get("data");   // a stored envelope
            if (o instanceof Map) {
                Map<String, Object> m = (Map<String, Object>) o;
                add(s, m.get("url"));
                for (String k : new String[] { "helper", "judge", "reader" }) if (m.get(k) instanceof Map) add(s, ((Map<String, Object>) m.get(k)).get("url"));
            }
        } catch (IllegalArgumentException ignored) { java.util.logging.Logger.getLogger("engine.router").log(java.util.logging.Level.WARNING, "the text was not valid", ignored); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        int[] out = new int[s.size()]; int i = 0;
        for (Integer p : s) out[i++] = p;
        return out;
    }
    private static void add(Set<Integer> s, Object url) { int p = url instanceof String ? loopbackPort((String) url) : 0; if (p > 0 && !NOT_CHAT.contains(p)) s.add(p); }

    /* ---------------------------------------------------------------- reading a server */

    /**
     * Busy from llama-server's answers: slotsCode/slotsBody from GET /slots, healthCode from GET /health (0 = no answer).
     * /slots is read as text, not parsed: a long answer may be cut at the read limit, and a cut array still says enough.
     * When /slots is off or gives no slots, /health 503 means busy. No server at all is not busy: the job fails on its own.
     */
    public static boolean busy(int slotsCode, String slotsBody, int healthCode) {
        if (slotsCode == 200 && slotsBody != null && slotsBody.contains("\"is_processing\"")) return IS_PROCESSING.matcher(slotsBody).find();
        return healthCode == 503;
    }
    private static final Pattern IS_PROCESSING = Pattern.compile("\"is_processing\"\\s*:\\s*true");

    /** Health from llama-server's answers (0 = no answer). /health answering while /slots does not in time is a server
     *  working through a long prompt (it answers /slots between batches): busy, not down. */
    public static Health health(int healthCode, String healthBody, int slotsCode, String slotsBody) {
        if (healthCode == 0) return Health.DOWN;
        if (healthCode == 503) return (healthBody == null ? "" : healthBody.toLowerCase(Locale.ROOT)).contains("loading") ? Health.LOADING : Health.BUSY;
        if (healthCode >= 500) return Health.DOWN;
        if (slotsCode == 0) return Health.BUSY;
        if (busy(slotsCode, slotsBody, 0)) return Health.BUSY;
        if (healthBody != null && healthBody.contains("\"no slot available\"")) return Health.BUSY;
        return Health.UP;
    }

    /* ---------------------------------------------------------------- a held job */

    public static Step next(boolean busy, boolean allowed, boolean denied, boolean cancelled, long waitedMs) {
        return next(busy, false, allowed, denied, cancelled, waitedMs);
    }

    /** paused = the model is stopped while a game is in front. A paused model cannot answer at all, so a job waits for it
     *  without the time limit: until the game closes, the owner resumes it, or the job is cancelled. */
    public static Step next(boolean busy, boolean paused, boolean allowed, boolean denied, boolean cancelled, long waitedMs) {
        if (cancelled) return Step.CANCELLED;
        if (denied) return Step.DENIED;
        if (paused) return Step.WAIT;
        if (allowed || !busy) return Step.GO;
        if (waitedMs >= MAX_WAIT_MS) return Step.TIMEOUT;
        return Step.WAIT;
    }

    /** The role of a model port, for the question on the phone. */
    public String role(int port) { Table.Server s = table.server(port); return s == null ? "model" : s.name + " model"; }

    /* ---------------------------------------------------------------- routing */

    /**
     * Picks the server for a job. app: the calling app; verified: false when the caller could not be confirmed (then it is
     * never treated as Chat). A seat gets its server unless it is down or loading; on a busy seat another app's job is held.
     * A chain takes the first server of its order that is UP and not cooling down. No server left: port 0.
     */
    public Route resolve(String jobName, String app, boolean verified, Probe probe, Breaker breaker, long now) { return resolve(jobName, app, verified, probe, breaker, now, null); }

    /** The same with a choice among the running models (Choice; null: the table's order). A seat has one server: nothing to choose. */
    public Route resolve(String jobName, String app, boolean verified, Probe probe, Breaker breaker, long now, Choice choice) {
        List<String> tried = new ArrayList<>();
        Table.Job j = table.job(jobName);
        if (j == null) return new Route(jobName, 0, false, "unknown job \"" + jobName + "\" (engine/router/conf/jobs.json)", tried);
        boolean chat = verified && "chat".equals(app);
        /* the breaker is for chains (skip a failed server, take the next); a seat has no next, so it is looked at every
           time: a seat that was down a moment ago and was just started answers at once */
        if (!j.chain()) breaker = null;
        int[] order = j.ports; int won = 0; String chosen = "";
        if (choice != null && j.chain() && choice.matters(j)) {
            final Probe ask = probe; final Map<Integer, Health> seen = new HashMap<>();   /* each server is looked at once */
            probe = port -> seen.computeIfAbsent(port, p -> ask == null ? Health.UP : ask.look(p));
            List<Integer> up = new ArrayList<>();
            for (int port : j.ports) if ((breaker == null || !breaker.skipped(port, now)) && probe.look(port) == Health.UP) up.add(port);
            Choice.Order o = choice.order(j, up);
            order = o.ports; won = o.won; chosen = o.why; tried.addAll(o.out);
            if (o.none) return new Route(j.name, 0, false, "no running model can do \"" + j.name + "\" (" + String.join(", ", tried) + "); no other one is loaded for it", tried, order, true);
        }
        for (int port : order) {
            String r = breaker == null ? null : breaker.blocked(port, now);
            if (r != null) { tried.add(port + " " + r); continue; }
            Health h = probe == null ? Health.UP : probe.look(port);
            if (h == Health.UP) { tried.add(port + " up"); return new Route(j.name, port, false, port == won ? chosen : "", tried, order, false); }
            if (h == Health.BUSY && !j.chain()) {
                tried.add(port + " busy");
                return new Route(j.name, port, !chat, chat ? "" : "waits for Chat's " + role(port), tried);
            }
            tried.add(port + " " + h.name().toLowerCase(Locale.ROOT));
            if (breaker != null) { if (h == Health.DOWN) breaker.fail(port, now); else breaker.release(port); }
        }
        String why = j.chain() ? "no model free for \"" + j.name + "\" (" + String.join(", ", tried) + "): going on without one"
                               : "the " + role(j.ports[0]) + " on " + j.ports[0] + " is not running (" + String.join(", ", tried) + ")";
        return new Route(j.name, 0, false, why, tried);
    }

    /** The next server of a chain after a failed answer from port (connection lost, 5xx, context too small), or 0. */
    public int after(String jobName, int port, Probe probe, Breaker breaker, long now, List<String> tried) { return after(jobName, null, port, probe, breaker, now, tried); }

    /** The same in the order this job was decided in (Route.order; null: the table's). */
    public int after(String jobName, int[] order, int port, Probe probe, Breaker breaker, long now, List<String> tried) {
        Table.Job j = table.job(jobName);
        if (j == null || !j.chain()) return 0;
        boolean past = false;
        for (int p : order == null || order.length == 0 ? j.ports : order) {
            if (p == port) { past = true; continue; }
            if (!past) continue;
            String r = breaker == null ? null : breaker.blocked(p, now);
            if (r != null) { tried.add(p + " " + r); continue; }
            Health h = probe == null ? Health.UP : probe.look(p);
            tried.add(p + " " + h.name().toLowerCase(Locale.ROOT));
            if (h == Health.UP) return p;
            if (breaker != null) { if (h == Health.DOWN) breaker.fail(p, now); else breaker.release(p); }
        }
        return 0;
    }

    /** The next bigger model that runs and is free now, for a job whose answer from port was none; 0 when there is none. */
    public int bigger(String jobName, int[] order, int port, Choice.Seats seats, double tokens, Probe probe, Breaker breaker, long now) {
        Table.Job j = table.job(jobName);
        if (j == null || !j.chain()) return 0;
        for (int p : Choice.stronger(order == null || order.length == 0 ? j.ports : order, port, seats, tokens))
            if ((breaker == null || breaker.blocked(p, now) == null) && (probe == null || probe.look(p) == Health.UP)) return p;
        return 0;
    }

    /** True when an answer means "try the next server": no answer at all, a server error, or a prompt too long for its context. */
    public static boolean failover(int code, String err, String body) {
        if (code == 0) return err != null && err.length() > 0;
        if (code >= 500) return true;
        if (code == 400 && body != null) {
            String b = body.toLowerCase(Locale.ROOT);
            return b.contains("context") && (b.contains("exceed") || b.contains("too long") || b.contains("larger"));
        }
        return false;
    }
}
