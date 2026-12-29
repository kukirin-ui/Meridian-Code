package meridian.core.settings;

import meridian.kernel.json.Json;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 3.0.00: the owner's family settings, one record for all five apps (Core publishes it on prm.suite; Mind.suite stores it).
 *
 *   helpers  one switch per app's model-free helper (Core's Reasoner, Chat's Concierge, Parallel's Technician, Gaming's Tuner,
 *            NullCloud's Librarian). Off means that helper does not act or advise; the app, its ports, its link to Core and the
 *            family's data keep working, and every workflow skips the step and says so instead of stopping.
 *   heat     Heat Guard: the owner's limits (battery, CPU, GPU, AP in °C) and holdMin: the minutes the battery has to stay at
 *            its limit before heavy work pauses (hardware/memory-guard Heat keeps the rule, for every app and every model).
 *   own      a battery limit of its own for one kind of heavy work (WORK); missing: as Heat Guard.
 *   safe     Safeguard: the readings a paused model waits for before it resumes. Always at least 2 °C under Heat Guard.
 * The limits are safety guards, not a helper: switching a helper off never switches them off.
 *   net      the internet: master (the whole family), core (Core's own requests), hard (Android's VPN routes the family's and
 *            Termux's traffic to nowhere, so nothing reaches the internet whatever asks). Each app also has its own switch,
 *            kept in that app so it works alone; an app goes online only when its own switch and master are both on.
 *            mobile: the owner's lasting yes to large downloads on mobile data (off: Core asks each time; abroad it always asks)
 *
 * Pure Java (no Android), so the rules are tested on any JVM. Moved from Clean-Meridian's Core (mind/Suite.java); its stored
 * form (read, json) and the internet rule (netAllowed) were in Mind.java and are here now, with the rules they follow.
 */
public final class Suite {
    private Suite() { }

    public static final String[] APPS = { "core", "chat", "parallel", "gaming", "nullcloud" };
    /** 3.0.00: every helper switch: one per app, and Core's Translator, which is off until the owner turns it on */
    public static final String[] HELPERS = { "core", "chat", "parallel", "gaming", "nullcloud", "translator" };
    static final String[] OFF_BY_DEFAULT = { "translator" };
    public static final String[] SENSORS = { "batt", "cpu", "gpu", "ap" };
    /** the ranges the owner can choose, per sensor in SENSORS order (the same ranges Chat's Phone page has always offered) */
    static final int[][] HEAT = { { 30, 60 }, { 50, 100 }, { 50, 100 }, { 45, 95 } };
    static final int[][] SAFE = { { 25, 60 }, { 40, 95 }, { 40, 95 }, { 35, 90 } };
    /** Safeguard stays this far under Heat Guard, so a paused model does not resume at the very limit that paused it */
    static final int GAP = 2;
    /** the heavy work that may have a limit of its own (the ids of hardware/memory-guard Heat.Work), and the range of the minutes */
    public static final String[] WORK = { "models", "coder", "fixer", "media", "tests", "jobs" };
    static final int[] HOLD = { 0, 15 };

    public static final class State {
        public final Map<String, Boolean> helpers = new LinkedHashMap<>();
        public boolean heatOn, safeOn = true;
        public final int[] heat = { 45, 85, 80, 75 }, safe = { 38, 70, 65, 60 };
        public int holdMin = 5;
        public final Map<String, Integer> own = new LinkedHashMap<>();
        public boolean netMaster = true, netCore = true, netHard, netMobile;
        /** when the owner last changed something (0: never, the defaults are in force) */
        public long at;

        public State() { for (String a : HELPERS) helpers.put(a, idx(OFF_BY_DEFAULT, a) < 0); }

        public boolean helperOn(String app) { Boolean b = helpers.get(app); return b == null || b; }
    }

    static int idx(String[] all, String s) {
        for (int i = 0; i < all.length; i++) if (all[i].equals(s)) return i;
        return -1;
    }

    /** One helper switch. Returns null when applied, else why it was refused. */
    public static String helper(State s, String app, boolean on) {
        String a = app == null ? "" : app.trim().toLowerCase(Locale.ROOT);
        if (idx(HELPERS, a) < 0) return "unknown helper " + app;
        s.helpers.put(a, on);
        return null;
    }

    /** One internet switch: master, core, hard or mobile. */
    public static String net(State s, String key, boolean on) {
        if ("master".equals(key)) s.netMaster = on;
        else if ("core".equals(key)) s.netCore = on;
        else if ("hard".equals(key)) s.netHard = on;
        else if ("mobile".equals(key)) s.netMobile = on;
        else return "net switch must be master, core, hard or mobile";
        return null;
    }

    /** Loopback (the phone's own model servers and helpers) is never the internet: always allowed. */
    public static boolean local(String url) {
        if (url == null) return false;
        String u = url.trim().toLowerCase(Locale.ROOT);
        int at = u.indexOf("://"); if (at >= 0) u = u.substring(at + 3);
        int slash = u.indexOf('/'); if (slash >= 0) u = u.substring(0, slash);
        int cred = u.lastIndexOf('@'); if (cred >= 0) u = u.substring(cred + 1);
        String host = u.startsWith("[") ? u.substring(1, Math.max(1, u.indexOf(']'))) : (u.indexOf(':') >= 0 ? u.substring(0, u.indexOf(':')) : u);
        return host.equals("localhost") || host.equals("::1") || host.matches("127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}");
    }

    /** Heat Guard or Safeguard on or off. side: "heat" or "safe". */
    public static String guard(State s, String side, boolean on) {
        if ("heat".equals(side)) s.heatOn = on;
        else if ("safe".equals(side)) s.safeOn = on;
        else return "side must be heat or safe";
        return null;
    }

    /**
     * One limit in °C. The value is kept inside the sensor's range, and Safeguard is kept at least GAP under Heat Guard:
     * raising Safeguard to the limit stops at limit - GAP; lowering Heat Guard pulls Safeguard down with it.
     */
    public static String limit(State s, String side, String sensor, double value) {
        int k = idx(SENSORS, sensor);
        if (k < 0) return "unknown sensor " + sensor;
        if (Double.isNaN(value) || Double.isInfinite(value)) return "a limit is a number of °C";
        int v = (int) Math.round(value);
        if ("heat".equals(side)) {
            v = clamp(v, HEAT[k]);
            s.heat[k] = v;
            if (s.safe[k] > v - GAP) s.safe[k] = Math.max(SAFE[k][0], v - GAP);
        } else if ("safe".equals(side)) {
            v = clamp(v, SAFE[k]);
            s.safe[k] = Math.min(v, s.heat[k] - GAP);
        } else return "side must be heat or safe";
        return null;
    }

    /** a kind of heavy work gets its own battery limit; 0 or less: as Heat Guard again. null when applied, else why not */
    public static String own(State s, String work, double value) {
        if (idx(WORK, work) < 0) return "unknown work " + work;
        if (Double.isNaN(value) || Double.isInfinite(value)) return "a limit is a number of °C";
        if (value <= 0) s.own.remove(work); else s.own.put(work, clamp((int) Math.round(value), HEAT[0]));
        return null;
    }
    /** the minutes at the limit before the work pauses */
    public static String hold(State s, double minutes) {
        if (Double.isNaN(minutes) || Double.isInfinite(minutes)) return "the wait is a number of minutes";
        s.holdMin = clamp((int) Math.round(minutes), HOLD);
        return null;
    }

    static int clamp(int v, int[] r) { return Math.max(r[0], Math.min(r[1], v)); }

    /** The stored and published form (prm.suite): {helpers, heat, safe, net, at}. */
    public static String json(State s) {
        Map<String, Object> h = new LinkedHashMap<>(), heat = new LinkedHashMap<>(), safe = new LinkedHashMap<>(), net = new LinkedHashMap<>(), o = new LinkedHashMap<>();
        for (String a : HELPERS) h.put(a, s.helperOn(a));
        heat.put("on", s.heatOn); safe.put("on", s.safeOn);
        for (int i = 0; i < SENSORS.length; i++) { heat.put(SENSORS[i], (double) s.heat[i]); safe.put(SENSORS[i], (double) s.safe[i]); }
        heat.put("holdMin", (double) s.holdMin);
        Map<String, Object> own = new LinkedHashMap<>(); for (Map.Entry<String, Integer> e : s.own.entrySet()) own.put(e.getKey(), (double) e.getValue());
        net.put("master", s.netMaster); net.put("core", s.netCore); net.put("hard", s.netHard); net.put("mobile", s.netMobile);
        o.put("helpers", h); o.put("heat", heat); o.put("safe", safe); o.put("own", own); o.put("net", net); o.put("at", (double) s.at);
        return Json.json(o);
    }

    /** The settings from their stored form; anything missing or out of range keeps its default (the rules above apply). */
    @SuppressWarnings("unchecked")
    public static State read(String stored) {
        State s = new State();
        if (stored == null) return s;
        Object v;
        try { v = Json.parse(stored); } catch (IllegalArgumentException e) { return s; }
        if (!(v instanceof Map)) return s;
        Map<String, Object> o = (Map<String, Object>) v;
        if (o.get("helpers") instanceof Map) { Map<String, Object> h = (Map<String, Object>) o.get("helpers"); for (String a : HELPERS) if (h.get(a) instanceof Boolean) helper(s, a, (Boolean) h.get(a)); }
        for (String side : new String[] { "heat", "safe" }) {
            if (!(o.get(side) instanceof Map)) continue;
            Map<String, Object> g = (Map<String, Object>) o.get(side);
            if (g.get("on") instanceof Boolean) guard(s, side, (Boolean) g.get("on"));
            /* Heat Guard first, so a stored Safeguard is checked against the stored limit */
            for (String k : SENSORS) if (g.get(k) instanceof Number) limit(s, side, k, ((Number) g.get(k)).doubleValue());
        }
        if (o.get("heat") instanceof Map && ((Map<String, Object>) o.get("heat")).get("holdMin") instanceof Number) hold(s, ((Number) ((Map<String, Object>) o.get("heat")).get("holdMin")).doubleValue());
        if (o.get("own") instanceof Map) for (Map.Entry<String, Object> e : ((Map<String, Object>) o.get("own")).entrySet()) if (e.getValue() instanceof Number) own(s, e.getKey(), ((Number) e.getValue()).doubleValue());
        if (o.get("net") instanceof Map) { Map<String, Object> n = (Map<String, Object>) o.get("net"); for (String k : new String[] { "master", "core", "hard", "mobile" }) if (n.get(k) instanceof Boolean) net(s, k, (Boolean) n.get(k)); }
        if (o.get("at") instanceof Number) s.at = ((Number) o.get("at")).longValue();
        return s;
    }

    /** Core's own request to url: loopback always; the internet only while the owner's master and Core's switch are on. */
    public static boolean netAllowed(State s, String url) { return local(url) || (s.netMaster && s.netCore); }

    /**
     * An app's change {helpers?:{gaming:false}, heat?:{on?, cpu?...}, safe?:{...}, net?:{master?, core?, hard?, mobile?}}, applied to s.
     * Returns the refusals (nothing applied by the caller when there are any); what: the words for each change made.
     * Hard offline is Android's VPN: only Core starts it (Android asks the owner there), so only Core sets it.
     */
    @SuppressWarnings("unchecked")
    public static List<String> change(State s, Map<String, Object> set, String caller, List<String> what) {
        List<String> errs = new java.util.ArrayList<>();
        if (set.get("helpers") instanceof Map) for (Map.Entry<String, Object> e : ((Map<String, Object>) set.get("helpers")).entrySet()) {
            if (!(e.getValue() instanceof Boolean)) { errs.add("helper " + e.getKey() + " must be true or false"); continue; }
            boolean on = (Boolean) e.getValue();
            String r = helper(s, e.getKey(), on);
            if (r != null) errs.add(r); else what.add(e.getKey() + " helper " + (on ? "on" : "off"));
        }
        for (String side : new String[] { "heat", "safe" }) {
            if (!(set.get(side) instanceof Map)) continue;
            Map<String, Object> g = (Map<String, Object>) set.get(side);
            if (g.get("on") instanceof Boolean) { guard(s, side, (Boolean) g.get("on")); what.add(side + ((Boolean) g.get("on") ? " on" : " off")); }
            for (int i = 0; i < SENSORS.length; i++) {
                String k = SENSORS[i]; if (!g.containsKey(k)) continue;
                String r = limit(s, side, k, g.get(k) instanceof Number ? ((Number) g.get(k)).doubleValue() : Double.NaN);
                if (r != null) errs.add(r); else what.add(k + " heat " + s.heat[i] + " / safe " + s.safe[i] + " °C");
            }
        }
        if (set.get("heat") instanceof Map && ((Map<String, Object>) set.get("heat")).containsKey("holdMin")) {
            Object v = ((Map<String, Object>) set.get("heat")).get("holdMin");
            String r = hold(s, v instanceof Number ? ((Number) v).doubleValue() : Double.NaN);
            if (r != null) errs.add(r); else what.add("heat waits " + s.holdMin + " min");
        }
        if (set.get("own") instanceof Map) for (Map.Entry<String, Object> e : ((Map<String, Object>) set.get("own")).entrySet()) {
            String r = own(s, e.getKey(), e.getValue() instanceof Number ? ((Number) e.getValue()).doubleValue() : Double.NaN);
            if (r != null) errs.add(r); else what.add(e.getKey() + (s.own.containsKey(e.getKey()) ? " heat " + s.own.get(e.getKey()) + " °C" : " as Heat Guard"));
        }
        if (set.get("net") instanceof Map) for (Map.Entry<String, Object> e : ((Map<String, Object>) set.get("net")).entrySet()) {
            if (!(e.getValue() instanceof Boolean)) { errs.add("internet " + e.getKey() + " must be true or false"); continue; }
            boolean on = (Boolean) e.getValue();
            String r = "hard".equals(e.getKey()) && !"core".equals(caller) ? "hard offline is switched in Core (Android asks you there)" : net(s, e.getKey(), on);
            if (r != null) errs.add(r); else what.add("internet " + e.getKey() + (on ? " on" : " off"));
        }
        return errs;
    }
}
