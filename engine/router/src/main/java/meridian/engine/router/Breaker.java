package meridian.engine.router;

import java.util.HashMap;
import java.util.Map;

/**
 * Circuit breaker per server: a failure opens it for COOL_MS (the server is skipped); after that one request may test it
 * (half-open); a success closes it, another failure opens it again. Thread-safe; one per process.
 */
public final class Breaker {
    public static final long COOL_MS = 60_000L;
    private final Map<Integer, long[]> state = new HashMap<>();   // port -> {openUntil, testing}

    /** null when the server may be used now, else why not ("failed, skipped 42 s more"). */
    public synchronized String blocked(int port, long now) {
        long[] s = state.get(port);
        if (s == null) return null;
        if (now < s[0]) return "failed, skipped " + ((s[0] - now + 999) / 1000) + " s more";
        if (s[1] == 1) return "being tested";
        s[1] = 1;   // half-open: this request is the test
        return null;
    }
    /** true while the server is skipped; only looks, so it never takes the one test request */
    public synchronized boolean skipped(int port, long now) { long[] s = state.get(port); return s != null && (now < s[0] || s[1] == 1); }
    public synchronized void fail(int port, long now) { state.put(port, new long[] { now + COOL_MS, 0 }); }
    public synchronized void ok(int port) { state.remove(port); }
    /** a test request that ended without an answer either way (cancelled): the next one may test again */
    public synchronized void release(int port) { long[] s = state.get(port); if (s != null) s[1] = 0; }
}
