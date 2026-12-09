// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 609-628 (suiteState)
    /** The owner's helper switches and temperature limits; the defaults until the owner changes something. */
    public static Suite.State suiteState(Context ctx) {
        Suite.State s = new Suite.State();
        try {
            String raw = ctx.getSharedPreferences(SUITE_PREFS, Context.MODE_PRIVATE).getString("v", null);
            if (raw == null) return s;
            JSONObject o = new JSONObject(raw), h = o.optJSONObject("helpers");
            if (h != null) for (String a : Suite.HELPERS) if (h.has(a)) Suite.helper(s, a, h.optBoolean(a, true));
            for (String side : new String[] { "heat", "safe" }) {
                JSONObject g = o.optJSONObject(side); if (g == null) continue;
                if (g.has("on")) Suite.guard(s, side, g.optBoolean("on"));
                /* Heat Guard first, so a stored Safeguard is checked against the stored limit */
                for (String k : Suite.SENSORS) if (g.has(k)) Suite.limit(s, side, k, g.optDouble(k, Double.NaN));
            }
            JSONObject n = o.optJSONObject("net");
            if (n != null) for (String k : new String[] { "master", "core", "hard" }) if (n.has(k)) Suite.net(s, k, n.optBoolean(k));
            s.at = o.optLong("at", 0);
        } catch (Throwable ignored) { }
        return s;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 630-635 (netAllowed)
    /** Core's own request to url: loopback always; the internet only while the owner's master and Core's switch are on. */
    public static boolean netAllowed(Context ctx, String url) {
        if (Suite.local(url)) return true;
        Suite.State s = suiteState(ctx);
        return s.netMaster && s.netCore;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 637-643 (suiteJson)
    static JSONObject suiteJson(Suite.State s) throws Exception {
        JSONObject h = new JSONObject(), heat = new JSONObject().put("on", s.heatOn), safe = new JSONObject().put("on", s.safeOn);
        for (String a : Suite.HELPERS) h.put(a, s.helperOn(a));
        for (int i = 0; i < Suite.SENSORS.length; i++) { heat.put(Suite.SENSORS[i], s.heat[i]); safe.put(Suite.SENSORS[i], s.safe[i]); }
        JSONObject net = new JSONObject().put("master", s.netMaster).put("core", s.netCore).put("hard", s.netHard);
        return new JSONObject().put("helpers", h).put("heat", heat).put("safe", safe).put("net", net).put("at", s.at);
    }
