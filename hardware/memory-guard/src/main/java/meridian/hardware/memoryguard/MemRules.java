package meridian.hardware.memoryguard;

/**
 * Memory Governor rules, without Android in them (from the owner's Meridian Core Runtime v3.2.2): the thresholds, the
 * hysteresis between NORMAL, LOW and CRITICAL, the trim-signal mapping, the /proc/meminfo parser and the percent check. The
 * state goes to the family on the tlm.mem port; Core's page renderer is important at every state (rendererPolicy). The old
 * Core MemRules.kt, in Java.
 */
public final class MemRules {
    private MemRules() { }

    public enum State { NORMAL, LOW, CRITICAL }

    /* the phone: share of memory available (MemAvailable / MemTotal) */
    public static final double LOW_THRESHOLD = 15.0, LOW_RECOVERY = 18.0, CRITICAL_THRESHOLD = 8.0, CRITICAL_RECOVERY = 10.0;
    /* Core's own process (PSS, the Java side; the page's renderer is its own process and not counted here) */
    public static final long APP_PSS_LOW_MB = 380, APP_PSS_LOW_RECOVERY_MB = 320, APP_PSS_CRITICAL_MB = 550, APP_PSS_CRITICAL_RECOVERY_MB = 480;
    /* ComponentCallbacks2 levels, as numbers (the same values Android uses) */
    public static final int TRIM_RUNNING_LOW = 10, TRIM_RUNNING_CRITICAL = 15, TRIM_MODERATE = 60, TRIM_COMPLETE = 80;
    /* WebView renderer priorities (WebView.RENDERER_PRIORITY_*) */
    public static final int RENDERER_BOUND = 1, RENDERER_IMPORTANT = 2;

    public static State system(double percent, State previous) {
        switch (previous) {
            case NORMAL: return percent < CRITICAL_THRESHOLD ? State.CRITICAL : percent < LOW_THRESHOLD ? State.LOW : State.NORMAL;
            case LOW: return percent < CRITICAL_THRESHOLD ? State.CRITICAL : percent >= LOW_RECOVERY ? State.NORMAL : State.LOW;
            default: return percent >= LOW_RECOVERY ? State.NORMAL : percent >= CRITICAL_RECOVERY ? State.LOW : State.CRITICAL;
        }
    }

    public static State process(long pssMb, State previous) {
        switch (previous) {
            case NORMAL: return pssMb >= APP_PSS_CRITICAL_MB ? State.CRITICAL : pssMb >= APP_PSS_LOW_MB ? State.LOW : State.NORMAL;
            case LOW: return pssMb >= APP_PSS_CRITICAL_MB ? State.CRITICAL : pssMb <= APP_PSS_LOW_RECOVERY_MB ? State.NORMAL : State.LOW;
            default: return pssMb <= APP_PSS_CRITICAL_RECOVERY_MB ? State.LOW : State.CRITICAL;
        }
    }

    /** Android's trim level as a state, or null for levels that say nothing about pressure (UI hidden, background) */
    public static State trimSignal(int level) {
        if (level == TRIM_RUNNING_CRITICAL || level == TRIM_COMPLETE) return State.CRITICAL;
        if (level == TRIM_RUNNING_LOW || level == TRIM_MODERATE) return State.LOW;
        return null;
    }

    public static State worst(State a, State b, State c) {
        State w = a.ordinal() >= b.ordinal() ? a : b;
        return w.ordinal() >= c.ordinal() ? w : c;
    }

    /** Effective memory state: when memory readings are not valid, stale system/process states do not wedge recovery; only an active Android trim signal still applies until its TTL expires. */
    public static State effective(boolean valid, State system, State process, State trim) {
        State t = trim == null ? State.NORMAL : trim;
        if (!valid) return t;
        return worst(system == null ? State.NORMAL : system, process == null ? State.NORMAL : process, t);
    }

    /** the kB number of a /proc/meminfo line ("MemAvailable:   123456 kB"); -1 when the line is malformed or negative */
    public static long parseKb(String line) {
        int i = line == null ? -1 : line.indexOf(':');
        if (i < 0) return -1;
        String[] p = line.substring(i + 1).trim().split("\\s+");
        try { long v = Long.parseLong(p[0]); return v >= 0 ? v : -1; } catch (RuntimeException e) { return -1; }
    }

    /** Available share of physical plus active virtual memory; virtual is included only when RAM Plus is enabled. */
    public static double percentWithVirtual(long available, long total, long swapFree, long swapTotal, boolean virtualEnabled) {
        double physical = percent(available, total);
        if (!virtualEnabled) return physical;
        if (physical < 0 || swapTotal <= 0 || swapFree < 0 || swapFree > swapTotal) return -1;
        if (Long.MAX_VALUE - total < swapTotal || Long.MAX_VALUE - available < swapFree) return -1;
        return percent(available + swapFree, total + swapTotal);
    }

    /** available / total as a percent in 0..100, or -1 when the numbers cannot be right */
    public static double percent(long available, long total) {
        if (total <= 0 || available < 0 || available > total) return -1;
        double p = (double) available / total * 100.0;
        return Double.isFinite(p) && p >= 0 && p <= 100 ? p : -1;
    }

    /** Core's page renderer for a state: {priority, waivedWhenNotVisible}. Meridian is protected, never offered first: at every
     *  state the page is important and not waived; under pressure the pages drop what they can rebuild instead. */
    public static int[] rendererPolicy(State state) { return new int[] { RENDERER_IMPORTANT, 0 }; }

    /** how long to wait before a fresh page after the renderer was ended: give Android a moment under pressure */
    public static long recreateDelayMs(State state) { return state == State.CRITICAL ? 3000 : state == State.LOW ? 1000 : 0; }
}
