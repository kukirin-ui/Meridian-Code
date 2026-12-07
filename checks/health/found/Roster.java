// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Roster.java, whole file (lines 1-125)
package com.meridian.core.mind;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 3.0.15: the family roster, Core's truthful view of each app's Basic Maintainer. Pure (no Android): RosterTest checks it.
 *
 * Before 3.0.15 the check-in port (tlm.app.<app>) was written only by mshell.js, which no app ships (shared.json gave it
 * to none), so no app ever checked in, and a check-in that did exist was read as "connected" forever. Now each app's
 * meridian-mind.js checks in (on open, when it comes to the front, when the owner's settings change) and Core judges the
 * check-in against facts it reads itself, never against what the app says about itself:
 *
 *   declared  what Android says is installed: the package, its versionCode/versionName, when it was last updated
 *   live      the app's own check-in: when, the port topology it was built with, whether it applies its helper switch,
 *             whether it is in front
 *   evidence  Core's crash records for that app
 *
 * Status, in the order it is decided (the first that holds):
 *   MISSING     not installed
 *   REGISTERED  installed, but no check-in since it was installed or last updated
 *   STALE       checked in, but: on another release than Core (a partial update), built with another port topology than
 *               Core's, or not applying the helper switch the owner set (prm.suite). It must open once with the new code.
 *   DEGRADED    it stopped (a crash record) after its last check-in, or (3.0.30) part of its page did not start: a
 *               script was not found or stopped with an error while the page was starting (check-in "miss")
 *   ACTIVE      synchronized and in front, checked in within ACTIVE_MS
 *   IDLE        synchronized, not in front (or its last check-in is older than ACTIVE_MS)
 * synced is true only for ACTIVE and IDLE. A check-in alone is never "healthy": that is why REGISTERED and STALE exist.
 * DISCONNECTED is the app's own view (its link to Core is down: it cannot check in at all); Core cannot see it and does
 * not claim it.
 */
public final class Roster {
    private Roster() { }

    public enum Status { MISSING, REGISTERED, STALE, DEGRADED, ACTIVE, IDLE }

    /** a check-in this recent, from an app in front, is ACTIVE */
    public static final long ACTIVE_MS = 2 * 60_000L;

    /** What Core knows about one app. */
    public static final class Facts {
        public boolean installed;
        public long versionCode, lastUpdate;
        public String versionName = "";
        /** the app's check-in (the data of tlm.app.<app>), or null */
        public JSONObject checkin;
        /** the newest crash record of that app (0: none) */
        public long lastCrash;
    }

    /** The verdict for one app. */
    public static final class Verdict {
        public final Status status; public final String why; public final long seen;
        Verdict(Status s, String why, long seen) { this.status = s; this.why = why; this.seen = seen; }
        public boolean synced() { return status == Status.ACTIVE || status == Status.IDLE; }
    }

    /**
     * coreCode: Core's own versionCode; topo: Core's topology fingerprint (PortRules.topo()); helperOn: the owner's switch
     * for this app's helper (Suite), or null when Core has no prm.suite yet.
     */
    public static Verdict judge(Facts f, long coreCode, String topo, Boolean helperOn, long now) {
        if (f == null || !f.installed) return new Verdict(Status.MISSING, "not installed", 0);
        JSONObject c = f.checkin;
        long at = c == null ? 0 : c.optLong("at", 0);
        if (c == null || at <= 0) return new Verdict(Status.REGISTERED, "installed; it has not checked in with Core yet (open it once)", 0);
        if (f.lastUpdate > 0 && at < f.lastUpdate)
            return new Verdict(Status.REGISTERED, "updated after its last check-in; it has not opened since (open it once)", at);
        if (coreCode > 0 && f.versionCode > 0 && f.versionCode != coreCode)
            return new Verdict(Status.STALE, "release " + name(f) + " (" + f.versionCode + ") while Core is " + coreCode + ": update the family together", at);
        String theirs = c.optString("topo", "");
        if (theirs.isEmpty())
            return new Verdict(Status.STALE, "its check-in names no port topology (built before 3.0.15)", at);
        if (topo != null && !topo.isEmpty() && !topo.equals(theirs))
            return new Verdict(Status.STALE, "built with port topology " + theirs + ", Core has " + topo, at);
        if (helperOn != null && c.has("helper") && c.optBoolean("helper") != helperOn)
            return new Verdict(Status.STALE, "its helper is " + (c.optBoolean("helper") ? "on" : "off") + " but the owner set it " + (helperOn ? "on" : "off") + " (it has not seen prm.suite)", at);
        if (f.lastCrash > at)
            return new Verdict(Status.DEGRADED, "it stopped after its last check-in", at);
        JSONArray miss = missing(c);
        if (miss.length() > 0)
            return new Verdict(Status.DEGRADED, (miss.length() == 1 ? "one part of its page did not start: " : miss.length() + " parts of its page did not start: ") + join(miss), at);
        boolean front = c.optBoolean("active", false) && now - at <= ACTIVE_MS;
        return new Verdict(front ? Status.ACTIVE : Status.IDLE, front ? "in front and synchronized" : "synchronized", at);
    }

    /**
     * 3.0.30: the scripts the app's page could not load or that stopped while it was starting (check-in "miss", written by
     * the start watch tools/assemble.py puts first in every page), as Core keeps them: at most 8 strings of 120 characters.
     */
    public static JSONArray missing(JSONObject checkin) {
        JSONArray out = new JSONArray();
        JSONArray in = checkin == null ? null : checkin.optJSONArray("miss");
        if (in == null) return out;
        for (int i = 0; i < in.length() && out.length() < 8; i++) {
            Object v = in.opt(i);
            if (v instanceof String && !((String) v).trim().isEmpty()) out.put(((String) v).length() > 120 ? ((String) v).substring(0, 120) : v);
        }
        return out;
    }

    private static String join(JSONArray a) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < a.length(); i++) { if (i > 0) b.append("; "); b.append(a.optString(i)); }
        return b.toString();
    }

    private static String name(Facts f) { return f.versionName == null || f.versionName.isEmpty() ? "?" : f.versionName; }

    /**
     * 3.0.15 (Android Lab): the modules an app's page says it carries (check-in "mods", id@version), as Core keeps them:
     * at most 8, each one well formed; anything else is dropped. A module listed here is registered, not healthy.
     */
    public static JSONArray modules(JSONObject checkin) {
        JSONArray out = new JSONArray();
        JSONArray in = checkin == null ? null : checkin.optJSONArray("mods");
        if (in == null) return out;
        for (int i = 0; i < in.length() && out.length() < 8; i++) {
            Object v = in.opt(i);
            if (v instanceof String && ((String) v).matches("[a-z0-9-]{1,32}@[0-9][0-9A-Za-z.-]{0,15}")) out.put(v);
        }
        return out;
    }
}
