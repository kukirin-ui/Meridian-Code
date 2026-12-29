package meridian.core.work;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * One job's record on its app's tlm.work port (bus/ports/conf/ports.json), keyed by the job id:
 *   {state: running | done | error | cancelled, kind, text, code, err, ms, at, gate?, route?}
 * err keeps its last 4,000 characters; a route's why its first 400 and each tried entry its first 80 (the port's schema).
 * The old Core WorkService.put and routeJson, as plain Java.
 */
public final class WorkRecord {
    private WorkRecord() { }

    public static final int ERR = 4000, WHY = 400, TRIED = 80, MAX_TEXT = 120000;
    public static final String TRUNCATED = "Response exceeded the 120000-character output limit; text was truncated.";

    /** Appends as much as fits, never splitting a valid UTF-16 surrogate pair; true means input was truncated. */
    public static boolean append(StringBuilder target, char[] chars, int count) {
        int take = Math.min(count, MAX_TEXT - target.length());
        if (take > 0 && take < count && Character.isHighSurrogate(chars[take - 1]) && Character.isLowSurrogate(chars[take])) take--;
        if (take > 0 && target.length() + take == MAX_TEXT && Character.isHighSurrogate(chars[take - 1])) take--;
        if (take > 0) target.append(chars, 0, take);
        return take < count;
    }

    public static String json(String state, String kind, String text, int code, String err, long ms, long at, Map<String, Object> gate, Map<String, Object> route) {
        Map<String, Object> o = new LinkedHashMap<>();
        String e = err == null ? "" : err;
        String raw = text == null ? "" : text;
        boolean cut = raw.length() > MAX_TEXT;
        int end = MAX_TEXT;
        if (cut && end > 0 && Character.isHighSurrogate(raw.charAt(end - 1)) && Character.isLowSurrogate(raw.charAt(end))) end--;
        if (cut) { raw = raw.substring(0, end); state = "error"; e = e.isEmpty() ? TRUNCATED : e + "; " + TRUNCATED; }
        o.put("state", state); o.put("kind", kind); o.put("text", raw); o.put("code", (double) code);
        o.put("err", e.length() > ERR ? e.substring(e.length() - ERR) : e); o.put("ms", (double) ms); o.put("at", (double) at);
        if (gate != null) o.put("gate", gate);
        if (route != null) o.put("route", route);
        return Json.json(o);
    }

    /** a job held for a model server: {port, state: waiting | free | allowed | denied | paused, role} */
    public static Map<String, Object> gate(int port, String state, String role) {
        Map<String, Object> g = new LinkedHashMap<>();
        g.put("port", (double) port); g.put("state", state); g.put("role", role == null ? "" : role.length() > 32 ? role.substring(0, 32) : role);
        return g;
    }

    /** a job that waits until the phone has cooled, with Heat Guard's sentence for the page */
    public static Map<String, Object> hot(String why) {
        Map<String, Object> g = gate(0, "hot", ""); g.put("why", why); return g;
    }

    /** Core's routing record of a model job: {job, port, why, tried} */
    public static Map<String, Object> route(String job, int port, String why, List<String> tried) {
        Map<String, Object> r = new LinkedHashMap<>();
        String w = why == null ? "" : why;
        r.put("job", job == null ? "" : job); r.put("port", (double) port); r.put("why", w.length() > WHY ? w.substring(0, WHY) : w);
        List<Object> t = new ArrayList<>();
        if (tried != null) for (String x : tried) t.add(x.length() > TRIED ? x.substring(0, TRIED) : x);
        r.put("tried", t);
        return r;
    }

    /** the same, with who answers and what a verdict on the answer counts for (models.outcome): model, measure, and the ports
     *  in the order they were decided */
    public static Map<String, Object> route(String job, int port, String why, List<String> tried, String model, String measure, int[] order) {
        Map<String, Object> r = route(job, port, why, tried);
        r.put("model", model == null ? "" : model.length() > 120 ? model.substring(0, 120) : model); r.put("measure", measure);
        List<Object> o = new ArrayList<>(); if (order != null) for (int p : order) o.add((double) p);
        r.put("order", o);
        return r;
    }

    /** the record Core writes when the port refused the real one: the app gets a plain error instead of waiting for ever */
    public static String refused(String kind, int code, long ms, long at, String why) {
        return json("error", kind, "", code, "Core could not keep the result: " + why, ms, at, null, null);
    }
}
