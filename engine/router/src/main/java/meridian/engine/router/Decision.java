package meridian.engine.router;

import java.util.List;
import java.util.Locale;
import meridian.kernel.json.Json;

/**
 * The one final answer to "which server does this job go to": made only here (the router, in Core), shown by the apps as
 * it is. An app never picks a port, never retries another port on its own, never turns a WAIT or a refusal into a start.
 *   GRANTED: go to port. A chain that skipped its first server says so: fallback with the reason.
 *   WAIT: another app's job on a busy seat of Chat's; it may go only after a new decision grants it.
 *   UNAVAILABLE: no server of the job is up now; the caller goes on without a model.
 *   DENIED: the job is not in the table.
 * A port is given only with GRANTED (and with WAIT, the seat it waits for). Every decision names the table version it was
 * made on: one made on another version is stale and is not used.
 */
public final class Decision {
    public enum Status { GRANTED, WAIT, UNAVAILABLE, DENIED }

    public final String requestId, job, app, reason, why, topology, authority = "core.router";
    public final Status status; public final int port; public final boolean fallback; public final List<String> tried;

    Decision(String requestId, String job, String app, Status status, int port, boolean fallback, String reason, String why, List<String> tried, String topology) {
        this.requestId = requestId; this.job = job; this.app = app; this.status = status; this.port = port; this.fallback = fallback;
        this.reason = reason; this.why = why; this.tried = tried; this.topology = topology;
    }

    /** The decision for a job: resolve()'s answer in the one form every caller reads. */
    public static Decision of(Router r, String requestId, String job, String app, boolean verified, Router.Probe probe, Breaker breaker, long now) {
        Router.Route x = r.resolve(job, app, verified, probe, breaker, now);
        Table.Job j = r.table.job(job);
        String v = r.table.version;
        if (j == null) return new Decision(requestId, job, app, Status.DENIED, 0, false, "UNKNOWN_JOB", x.why, x.tried, v);
        if (x.none()) return new Decision(requestId, job, app, Status.UNAVAILABLE, 0, false, j.chain() ? "NO_SERVER_UP" : "SEAT_DOWN", x.why, x.tried, v);
        if (x.hold) return new Decision(requestId, job, app, Status.WAIT, x.port, false, "SEAT_BUSY", x.why, x.tried, v);
        boolean fb = j.chain() && x.port != j.ports[0];
        String why = fb ? String.format(Locale.ROOT, "%d took it: %s", x.port, String.join(", ", x.tried.subList(0, x.tried.size() - 1))) : "";
        return new Decision(requestId, job, app, Status.GRANTED, x.port, fb, fb ? "FALLBACK" : "PRIMARY", why, x.tried, v);
    }

    /** true while it may be acted on: granted, on the table it was made on */
    public boolean usable(Table now) { return status == Status.GRANTED && topology.equals(now.version); }

    public String json() {
        java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("requestId", requestId); m.put("job", job); m.put("app", app); m.put("status", status.name());
        if (status == Status.GRANTED || status == Status.WAIT) m.put("port", (double) port);
        m.put("fallback", fallback); m.put("reason", reason); m.put("why", why); m.put("tried", tried); m.put("authority", authority); m.put("topology", topology);
        return Json.json(m);
    }
}
