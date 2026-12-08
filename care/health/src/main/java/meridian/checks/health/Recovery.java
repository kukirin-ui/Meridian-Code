package meridian.checks.health;

/**
 * The outcome words and the bounds of every repair, by the owner or by Core:
 *   PASS (ran, the recheck no longer sees it) · FAIL (ran, still there) · UNRESOLVED (started, nothing rechecked yet)
 *   CANCELLED · BLOCKED (policy or an owner-only step) · INFRASTRUCTURE_ERROR (could not run)
 */
public final class Recovery {
    private Recovery() { }

    public enum Outcome { PASS, FAIL, UNRESOLVED, CANCELLED, BLOCKED, INFRASTRUCTURE_ERROR }

    /** stillThere: what the recheck saw, null when nothing rechecked yet */
    public static Outcome of(boolean allowed, boolean cancelled, boolean error, boolean ran, Boolean stillThere) {
        if (!allowed) return Outcome.BLOCKED;
        if (cancelled) return Outcome.CANCELLED;
        if (error) return Outcome.INFRASTRUCTURE_ERROR;
        if (!ran || stillThere == null) return Outcome.UNRESOLVED;
        return stillThere ? Outcome.FAIL : Outcome.PASS;
    }

    /** one repair as the Trust Ledger keeps it (its reason field) */
    public static String record(String req, String target, String action, String approval, Outcome o, int attempt, int max, String after) {
        return "req=" + req + "; target=" + target + "; action=" + action + "; approval=" + approval + "; outcome=" + o.name()
            + "; attempt=" + attempt + "/" + max + (after == null || after.isEmpty() ? "" : "; after=" + firstLine(after));
    }

    static String firstLine(String s) { int i = s.indexOf('\n'); return i < 0 ? s : s.substring(0, i); }

    public enum Step { RECREATE, SAFE_MODE }

    /** failures closer together than windowMs count up; up to max recreate, the next one is Safe Mode until reset */
    public static final class Window {
        private final long windowMs; private final int max;
        private long last; private int n;
        public Window(long windowMs, int max) { this.windowMs = windowMs; this.max = max; }
        public synchronized Step failed(long now) {
            if (last == 0L || now - last > windowMs) n = 0;
            last = now; n++;
            return n <= max ? Step.RECREATE : Step.SAFE_MODE;
        }
        public synchronized int count() { return n; }
        /** only the owner's Retry calls this */
        public synchronized void reset() { n = 0; last = 0L; }
    }
}
