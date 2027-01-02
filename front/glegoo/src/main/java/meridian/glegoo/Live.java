package meridian.glegoo;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import meridian.kernel.json.Json;

/**
 * An answer of Gemini while it is being written: the lines Google sends (server-sent events) put together to the same answer it
 * would give in one piece, so that everything after it (Gemini.read, Talk) knows one form only. What of it is text is shown at once.
 */
public final class Live {
    public interface Shown { void text(String soFar); }
    private final Shown shown; private final Map<Integer, Map<String, Object>> steps = new TreeMap<>(); private final Map<Integer, StringBuilder> args = new LinkedHashMap<>();
    private final StringBuilder said = new StringBuilder();
    private String status = "", id = ""; private Object error; private boolean ended;

    public Live(Shown shown) { this.shown = shown; }

    /** one line as it came; anything that is not an event is passed over */
    public void line(String l) {
        if (l == null || !l.startsWith("data:")) return;
        Object o; try { o = Json.parse(l.substring(5).trim()); } catch (IllegalArgumentException e) { return; }   // "[DONE]" and the like
        if (!(o instanceof Map)) return; Map<?, ?> m = (Map<?, ?>) o; String type = String.valueOf(m.get("event_type")); int at = m.get("index") instanceof Number ? ((Number) m.get("index")).intValue() : 0;
        switch (type) {
            case "interaction.created": case "interaction.completed": case "interaction.status_update": {
                Map<?, ?> i = m.get("interaction") instanceof Map ? (Map<?, ?>) m.get("interaction") : m;
                if (i.get("id") instanceof String) id = (String) i.get("id"); if (i.get("status") instanceof String) status = (String) i.get("status");
                if (i.get("error") != null) error = i.get("error"); if (type.endsWith("completed")) ended = true; break;
            }
            case "step.start": { Map<String, Object> s = new LinkedHashMap<>(); put(s, m.get("step")); steps.put(at, s); break; }
            case "step.delta": if (m.get("delta") instanceof Map) delta(at, (Map<?, ?>) m.get("delta")); break;
            case "step.stop": close(at); break;
            case "error": case "interaction.error": error = m.get("error") == null ? "Google broke it off." : m.get("error"); break;
            default: break;
        }
    }
    private static void put(Map<String, Object> into, Object from) { if (from instanceof Map) for (Map.Entry<?, ?> e : ((Map<?, ?>) from).entrySet()) into.put(String.valueOf(e.getKey()), e.getValue()); }
    @SuppressWarnings("unchecked") private static List<Object> list(Map<String, Object> m, String k) { Object o = m.get(k); List<Object> l = o instanceof List ? new ArrayList<>((List<Object>) o) : new ArrayList<>(); m.put(k, l); return l; }

    @SuppressWarnings("unchecked") private void delta(int at, Map<?, ?> d) {
        Map<String, Object> s = steps.computeIfAbsent(at, k -> { Map<String, Object> n = new LinkedHashMap<>(); n.put("type", "model_output"); return n; }); String type = String.valueOf(d.get("type"));
        switch (type) {
            case "text": {
                String t = d.get("text") instanceof String ? (String) d.get("text") : ""; List<Object> c = list(s, "content"); Object last = c.isEmpty() ? null : c.get(c.size() - 1);
                if (last instanceof Map && "text".equals(((Map<?, ?>) last).get("type")) && ((Map<?, ?>) last).get("annotations") == null) ((Map<String, Object>) last).put("text", ((Map<?, ?>) last).get("text") + t);
                else { Map<String, Object> n = new LinkedHashMap<>(); put(n, d); n.put("text", t); c.add(n); }
                said.append(t); if (!t.isEmpty() && shown != null) shown.text(said.toString()); break;
            }
            case "text_annotation_delta": case "text_annotation": {
                List<Object> c = list(s, "content"); Object last = c.isEmpty() ? null : c.get(c.size() - 1);
                if (last instanceof Map && "text".equals(((Map<?, ?>) last).get("type")) && d.get("annotations") instanceof List) list((Map<String, Object>) last, "annotations").addAll((List<Object>) d.get("annotations"));
                break;
            }
            case "image": case "audio": case "video": case "document": { Map<String, Object> n = new LinkedHashMap<>(); put(n, d); list(s, "content").add(n); break; }
            case "thought_signature": s.put("signature", d.get("signature")); break;
            case "thought_summary": if (d.get("content") != null) list(s, "summary").add(d.get("content")); break;
            case "arguments_delta": if (d.get("arguments") instanceof String) args.computeIfAbsent(at, k -> new StringBuilder()).append((String) d.get("arguments")); break;
            default: for (Map.Entry<?, ?> e : d.entrySet()) if (!"type".equals(e.getKey()) && e.getValue() != null) s.put(String.valueOf(e.getKey()), e.getValue());   // a tool of Google's own: its question, its answer
        }
    }
    private void close(int at) {
        StringBuilder a = args.remove(at); Map<String, Object> s = steps.get(at); if (a == null || s == null) return;
        try { s.put("arguments", Json.parse(a.toString())); } catch (IllegalArgumentException e) { error = "A request of Gemini came incomplete."; }   // half a wish is not carried out
    }
    /** the whole answer, in the form Gemini gives it in one piece; an answer that broke off says so */
    public String body() {
        Map<String, Object> o = new LinkedHashMap<>(); for (Integer i : new ArrayList<>(args.keySet())) close(i);
        o.put("id", id); o.put("steps", new ArrayList<Object>(steps.values())); o.put("status", status);
        if (error != null || !ended) { o.put("status", "failed"); Object e = error == null ? "The answer broke off on its way." : error; if (e instanceof String) { Map<String, Object> m = new LinkedHashMap<>(); m.put("message", e); e = m; } o.put("error", e); }
        return Json.json(o);
    }
}
