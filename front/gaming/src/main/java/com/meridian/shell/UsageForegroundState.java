package com.meridian.shell;

import java.util.HashMap;
import java.util.Map;

/**
 * Reconstructs the most recently resumed activity from UsageEvents. A foreground event remains
 * active until its matching pause/stop event; it is not treated as expired merely because it is
 * older than one polling window.
 */
public final class UsageForegroundState {
    private static final class Active {
        final String pkg;
        final long order;
        Active(String pkg, long order) { this.pkg = pkg; this.order = order; }
    }

    private final Map<String, Active> active = new HashMap<>();
    private long order;

    public void resumed(String pkg, String activity) {
        if (pkg == null || pkg.isEmpty()) return;
        active.put(key(pkg, activity), new Active(pkg, ++order));
    }

    public void paused(String pkg, String activity) {
        if (pkg == null || pkg.isEmpty()) return;
        if (activity == null || activity.isEmpty()) {
            active.entrySet().removeIf(entry -> pkg.equals(entry.getValue().pkg));
        } else {
            active.remove(key(pkg, activity));
        }
    }

    /** Device shutdown invalidates every activity still present in the event stream. */
    public void clear() {
        active.clear();
    }

    /** Most recently resumed activity that has not subsequently paused or stopped. */
    public String foreground() {
        Active latest = null;
        for (Active candidate : active.values()) {
            if (latest == null || candidate.order > latest.order) latest = candidate;
        }
        return latest == null ? "" : latest.pkg;
    }

    private static String key(String pkg, String activity) {
        return pkg + '\u0000' + (activity == null ? "" : activity);
    }
}
