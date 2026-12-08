package meridian.checks.health;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Each app judged against facts Core reads itself, never against what the app says about itself: what Android says is
 * installed, the app's own check-in, Core's crash records. The first that holds:
 *   MISSING · REGISTERED (no check-in since install or update) · STALE (another release, another port topology, or not
 *   applying the owner's helper switch) · DEGRADED (stopped after its check-in, or part of its page did not start) ·
 *   ACTIVE (in front, checked in within 2 minutes) · IDLE
 */
public final class Roster {
    private Roster() { }

    public enum Status { MISSING, REGISTERED, STALE, DEGRADED, ACTIVE, IDLE }
    public static final long ACTIVE_MS = 2 * 60_000L;

    /** an app's check-in; topo "" when it names none, helper null when it does not say */
    public static final class CheckIn {
        public final long at; public final String topo; public final Boolean helper; public final boolean active; public final List<Object> miss, mods;
        public CheckIn(long at, String topo, Boolean helper, boolean active, List<Object> miss, List<Object> mods) {
            this.at = at; this.topo = topo == null ? "" : topo; this.helper = helper; this.active = active;
            this.miss = miss == null ? List.of() : miss; this.mods = mods == null ? List.of() : mods;
        }
    }

    public static final class Facts {
        public boolean installed; public long versionCode, lastUpdate; public String versionName = ""; public CheckIn checkin; public long lastCrash;
    }

    public static final class Verdict {
        public final Status status; public final String why; public final long seen;
        Verdict(Status s, String why, long seen) { this.status = s; this.why = why; this.seen = seen; }
        public boolean synced() { return status == Status.ACTIVE || status == Status.IDLE; }
    }

    public static Verdict judge(Facts f, long coreCode, String topo, Boolean helperOn, long now) {
        if (f == null || !f.installed) return new Verdict(Status.MISSING, "not installed", 0);
        CheckIn c = f.checkin;
        long at = c == null ? 0 : c.at;
        if (c == null || at <= 0) return new Verdict(Status.REGISTERED, "installed; it has not checked in with Core yet (open it once)", 0);
        if (f.lastUpdate > 0 && at < f.lastUpdate)
            return new Verdict(Status.REGISTERED, "updated after its last check-in; it has not opened since (open it once)", at);
        if (coreCode > 0 && f.versionCode > 0 && f.versionCode != coreCode)
            return new Verdict(Status.STALE, "release " + name(f) + " (" + f.versionCode + ") while Core is " + coreCode + ": update the family together", at);
        if (c.topo.isEmpty()) return new Verdict(Status.STALE, "its check-in names no port topology (built before 3.0.15)", at);
        if (topo != null && !topo.isEmpty() && !topo.equals(c.topo)) return new Verdict(Status.STALE, "built with port topology " + c.topo + ", Core has " + topo, at);
        if (helperOn != null && c.helper != null && c.helper.booleanValue() != helperOn)
            return new Verdict(Status.STALE, "its helper is " + (c.helper ? "on" : "off") + " but the owner set it " + (helperOn ? "on" : "off") + " (it has not seen prm.suite)", at);
        if (f.lastCrash > at) return new Verdict(Status.DEGRADED, "it stopped after its last check-in", at);
        List<String> miss = missing(c);
        if (!miss.isEmpty())
            return new Verdict(Status.DEGRADED, (miss.size() == 1 ? "one part of its page did not start: " : miss.size() + " parts of its page did not start: ") + String.join("; ", miss), at);
        boolean front = c.active && now - at <= ACTIVE_MS;
        return new Verdict(front ? Status.ACTIVE : Status.IDLE, front ? "in front and synchronized" : "synchronized", at);
    }

    /** the parts of the page that did not start: at most 8 non-blank texts of 120 characters */
    public static List<String> missing(CheckIn c) {
        List<String> out = new ArrayList<>();
        if (c == null) return out;
        for (Object v : c.miss) {
            if (out.size() >= 8) break;
            if (v instanceof String && !((String) v).trim().isEmpty()) out.add(((String) v).length() > 120 ? ((String) v).substring(0, 120) : (String) v);
        }
        return Collections.unmodifiableList(out);
    }

    /** the modules the page carries (id@version): at most 8 well-formed ones */
    public static List<String> modules(CheckIn c) {
        List<String> out = new ArrayList<>();
        if (c == null) return out;
        for (Object v : c.mods) {
            if (out.size() >= 8) break;
            if (v instanceof String && ((String) v).matches("[a-z0-9-]{1,32}@[0-9][0-9A-Za-z.-]{0,15}")) out.add((String) v);
        }
        return Collections.unmodifiableList(out);
    }

    private static String name(Facts f) { return f.versionName == null || f.versionName.isEmpty() ? "?" : f.versionName; }
}
