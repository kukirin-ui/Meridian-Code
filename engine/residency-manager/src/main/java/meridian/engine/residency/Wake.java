package meridian.engine.residency;

import java.util.HashMap;
import java.util.Map;
import meridian.engine.router.Router;

/**
 * Starting a server for a job and waiting for it (the old Core WorkService.wakeWait, as plain steps). A port is started
 * once: a second job for it within WAKE_MS waits for the same start. The waiting job looks every LOOK_MS:
 *   UP or BUSY: started; LOADING: keep waiting (it was seen loading);
 *   never seen at all after NEVER_MS: it did not start (no start script, no memory, a model that failed);
 *   WAKE_MS gone, or the job cancelled: it is left, the job goes on without it.
 */
public final class Wake {
    public static final long LOOK_MS = 300L, NEVER_MS = 45_000L;

    public enum State { WAIT, STARTED, NEVER, TOO_LONG, CANCELLED }

    private final Map<Integer, Long> starting = new HashMap<>();

    /** true when this caller must run the start script now; false when a start for the port is already under way */
    public synchronized boolean claim(int port, long now) {
        Long since = starting.get(port);
        if (since != null && now - since <= Residency.WAKE_MS) return false;
        starting.put(port, now); return true;
    }
    /** the start ended (started, failed or left): the next job may start the port again */
    public synchronized void done(int port) { starting.remove(port); }

    /** One look of a waiting job. waited: ms since it began; seen: it was seen loading before (pass the answer's loading back). */
    public static State step(Router.Health h, boolean seen, boolean cancelled, long waited) {
        if (cancelled) return State.CANCELLED;
        if (h == Router.Health.UP || h == Router.Health.BUSY) return State.STARTED;
        if (waited >= Residency.WAKE_MS) return State.TOO_LONG;
        if (!seen && h != Router.Health.LOADING && waited > NEVER_MS) return State.NEVER;
        return State.WAIT;
    }

    /** a server's own answer while its model still loads (llama-server: 503, "Loading model"): no failure, it is on its way */
    public static boolean loading(int code, CharSequence body) {
        return code == 503 && body != null && body.toString().toLowerCase(java.util.Locale.ROOT).contains("loading model");
    }

    /** the line the job's list of servers tried gets */
    public static String note(int port, State s) {
        switch (s) {
            case STARTED: return port + " started by Core";
            case NEVER: return port + " did not start (Chat › Tweaks › Framework)";
            case CANCELLED: return port + " start left: the job was cancelled";
            case TOO_LONG: return port + " still loading after " + (Residency.WAKE_MS / 1000) + " s";
            default: return port + " starting";
        }
    }
}
