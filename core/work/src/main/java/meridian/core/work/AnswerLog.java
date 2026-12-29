package meridian.core.work;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * What the models' answers really ran at, newest last: the shared port tlm.answers (bus/ports/conf/ports.json), which every
 * app's picture of the models is drawn from. A line is the model server's own timing of one answer; nothing is estimated,
 * and no word of the answer is kept. An answer under WORDS tokens says little about a speed and is left out.
 */
public final class AnswerLog {
    private AnswerLog() { }
    public static final int KEPT = 160, WORDS = 12;

    /** the record with this answer added, or null when the answer carries no timing worth a line */
    @SuppressWarnings("unchecked")
    public static String add(String kept, String answer, int port, String model, String app, long at) {
        Map<String, Object> t;
        try {
            Object v = Json.parse(answer);
            if (!(v instanceof Map) || !(((Map<String, Object>) v).get("timings") instanceof Map)) return null;
            t = (Map<String, Object>) ((Map<String, Object>) v).get("timings");
        } catch (RuntimeException e) { return null; }
        double tps = num(t, "predicted_per_second"), wrote = num(t, "predicted_n"), pps = num(t, "prompt_per_second"), read = num(t, "prompt_n");
        if (!(tps > 0) || wrote < WORDS || tps > 10_000 || model == null || model.isEmpty()) return null;
        List<Object> all = lines(kept);
        Map<String, Object> l = new LinkedHashMap<>();
        l.put("at", (double) at); l.put("port", (double) port); l.put("model", model.length() > 120 ? model.substring(0, 120) : model); l.put("app", app == null ? "" : app);
        l.put("tps", tenth(tps)); l.put("wrote", wrote);
        if (pps > 0 && read >= WORDS) { l.put("pps", tenth(pps)); l.put("read", read); }
        all.add(l);
        while (all.size() > KEPT) all.remove(0);
        Map<String, Object> o = new LinkedHashMap<>(); o.put("answers", all);
        return Json.json(o);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> lines(String kept) {
        try {
            Object v = kept == null ? null : Json.parse(kept);
            if (v instanceof Map && ((Map<String, Object>) v).get("answers") instanceof List) return new ArrayList<>((List<Object>) ((Map<String, Object>) v).get("answers"));
        } catch (RuntimeException e) { /* a record that cannot be read begins anew */ }
        return new ArrayList<>();
    }
    private static double num(Map<String, Object> t, String k) { Object v = t.get(k); return v instanceof Number ? ((Number) v).doubleValue() : 0; }
    private static double tenth(double v) { return Math.round(v * 10) / 10.0; }
}
