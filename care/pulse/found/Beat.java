// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 21-22 (MIN_GAP)
    /** a beat is rewritten only when ok or the error changes, or when the last one is this old */
    static final long MIN_GAP = 10 * 60_000L;

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 24-40 (mark)
    /** A node of Core ran. ok: it ended well; ms: how long; note: what it did (short); err: why it failed (null when ok). */
    public static void mark(Context c, String id, boolean ok, long ms, String note, String err) {
        try {
            long now = System.currentTimeMillis();
            JSONObject prev = null;
            String p = FamilyDataProvider.portData(c, "tlm.beat", id);
            if (p != null) prev = new JSONObject(p);
            String e = ok ? null : Mind.clip(err == null || err.isEmpty() ? "failed" : err, 240);
            if (prev != null && prev.optBoolean("ok") == ok && !prev.optBoolean("off") && (ok || e.equals(prev.optString("err")))
                && now - prev.optLong("at") < MIN_GAP) return;
            JSONObject b = new JSONObject().put("id", id).put("at", now).put("ok", ok).put("ms", Math.max(0, ms));
            if (note != null && !note.isEmpty()) b.put("note", Mind.clip(note, 160));
            if (!ok) b.put("err", e).put("errAt", now);
            else if (prev != null && prev.has("err")) b.put("err", prev.optString("err")).put("errAt", prev.optLong("errAt"));   /* the last error stays known */
            FamilyDataProvider.publish(c, "tlm.beat", id, b.toString());
        } catch (Throwable t) { android.util.Log.w("MeridianBeat", "no beat for " + id, t); }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 42-48 (off)
    /** The owner switched a node off (or on again): Health then says it is off, not that it is late. */
    public static void off(Context c, String id, boolean off) {
        try {
            JSONObject b = new JSONObject().put("id", id).put("at", System.currentTimeMillis()).put("ok", true).put("off", off);
            FamilyDataProvider.publish(c, "tlm.beat", id, b.toString());
        } catch (Throwable t) { android.util.Log.w("MeridianBeat", "no beat for " + id, t); }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 52-67 (judge)
    /**
     * OK, LATE, FAILING, OFF, NEVER, IDLE or DORMANT. runs and everyMin come from the node; beat is its last beat or null;
     * upMs is how long the phone has been on. A node with a cadence (daily, weekly) is LATE only when it missed more than half
     * a period more than it should and the phone was on all that time; one that has never beaten is NEVER only then too.
     * Nodes without a cadence (on demand, while Core is open, always) are never late: their last result is all there is.
     */
    static String judge(String runs, long everyMin, JSONObject beat, long now, long upMs) {
        if ("dormant".equals(runs)) return "DORMANT";
        boolean cadence = ("daily".equals(runs) || "weekly".equals(runs)) && everyMin > 0;
        long allow = everyMin * 60_000L * 3 / 2;
        if (beat == null) return cadence && upMs > allow ? "NEVER" : "IDLE";
        if (beat.optBoolean("off")) return "OFF";
        if (!beat.optBoolean("ok", true)) return "FAILING";
        if (cadence && now - beat.optLong("at") > allow && upMs > allow) return "LATE";
        return "OK";
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 69-73 (span)
    /** "26 h" or "4 days" */
    static String span(long ms) {
        long h = Math.max(1, ms / 3_600_000L);
        return h < 72 ? h + " h" : (h / 24) + " days";   /* up to three days in hours: "50 h" says more than "2 days" */
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java lines 75-84 (sentence)
    /** The sentence Health and Aurora say for a node in that state; null when there is nothing to say. */
    static String sentence(String state, String name, long everyMin, JSONObject beat, long now) {
        String every = everyMin >= 10080 ? "every week" : everyMin >= 1440 ? "every day" : "every " + everyMin + " min";
        switch (state) {
            case "LATE": return name + " has not run for " + span(now - beat.optLong("at")) + " (it should run " + every + ").";
            case "NEVER": return name + " has never run on this phone (it should run " + every + ").";
            case "FAILING": return name + " failed: " + beat.optString("err", "no reason given") + ".";
            default: return null;
        }
    }
