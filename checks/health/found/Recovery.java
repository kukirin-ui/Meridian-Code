// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Recovery.java, whole file (lines 1-68)
package com.meridian.core.mind;

/**
 * 3.0.15: the outcome words and the bounds of Core's own recovery, in one place. Pure (no Android): RecoveryTest.
 *
 * Core has two recovery paths and keeps them (no second engine): Maintenance.repair (the catalogue's safe repairs, by the
 * owner's tap or by Core in read-write mode, at most 3 a day each) and HubNavigation (a dead WebView renderer: a fresh
 * Activity twice, then the native Safe Mode). This class gives both the same vocabulary and makes their limits testable:
 *
 *   PASS                  the action ran and the recheck no longer sees the problem
 *   FAIL                  the action ran and the recheck still sees it
 *   UNRESOLVED            the action was started but nothing has rechecked it yet (a restart alone is not proof)
 *   CANCELLED             stopped before it finished
 *   BLOCKED               not allowed: policy (mode, suspension, the daily bound) or an owner-only step
 *   INFRASTRUCTURE_ERROR  the action could not run (an exception, no answer)
 */
public final class Recovery {
    private Recovery() { }

    public enum Outcome { PASS, FAIL, UNRESOLVED, CANCELLED, BLOCKED, INFRASTRUCTURE_ERROR }

    /**
     * allowed: policy let it run; ran: it ran to its end; stillThere: what the recheck saw (null: no recheck yet);
     * error: it threw or got no answer; cancelled: it was stopped.
     */
    public static Outcome of(boolean allowed, boolean cancelled, boolean error, boolean ran, Boolean stillThere) {
        if (!allowed) return Outcome.BLOCKED;
        if (cancelled) return Outcome.CANCELLED;
        if (error) return Outcome.INFRASTRUCTURE_ERROR;
        if (!ran || stillThere == null) return Outcome.UNRESOLVED;
        return stillThere ? Outcome.FAIL : Outcome.PASS;
    }

    /**
     * One maintenance action as the Trust Ledger keeps it (the reason field, at most 200 characters there): request id,
     * owner/target, symptom, action, who approved it, the outcome, the attempt against its bound and the recheck's words.
     * Never the error text of another app beyond its first line (the symptom is a finding id, not a log).
     */
    public static String record(String req, String target, String action, String approval, Outcome o, int attempt, int max, String after) {
        return "req=" + req + "; target=" + target + "; action=" + action + "; approval=" + approval + "; outcome=" + o.name()
            + "; attempt=" + attempt + "/" + max + (after == null || after.isEmpty() ? "" : "; after=" + firstLine(after));
    }

    static String firstLine(String s) { int i = s.indexOf('\n'); return i < 0 ? s : s.substring(0, i); }

    public enum Step { RECREATE, SAFE_MODE }

    /**
     * The renderer bound (HubNavigation): failures closer together than windowMs count up; up to max of them recreate
     * the Activity, the next one shows the native Safe Mode and recreating stops until the owner taps Retry (reset).
     * A quiet period longer than windowMs since the last failure starts the count again.
     */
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
        /** only the owner's explicit Retry calls this */
        public synchronized void reset() { n = 0; last = 0L; }
    }
}
