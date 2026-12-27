package meridian.core.work;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import meridian.kernel.json.Json;

/**
 * A model's answer, heard word by word. The page asks for one whole answer ("fold"); Core asks the model server to stream it,
 * shows the words so far while they come (words()), and hands over at the end the same one envelope the server would have sent
 * without streaming (whole()). So nothing that reads an answer has to know that it was streamed.
 *   asked(body)   the request with "stream" on and the usage in the last event; null when the body is not a chat request
 *   feed(chars)   what came over the wire, cut anywhere
 *   words()       the content so far (no thinking, no tool calls)
 *   whole()       the completion envelope; what is not an event stream comes back as it was
 *   error()       the server's error event as JSON, or ""
 */
public final class StreamFold {
    private final StringBuilder line = new StringBuilder(), raw = new StringBuilder(), text = new StringBuilder(), thought = new StringBuilder();
    private final Map<Integer, Map<String, Object>> calls = new TreeMap<>();
    private final Map<String, Object> top = new LinkedHashMap<>();
    private String finish = "", error = "";
    private boolean events, over;

    @SuppressWarnings("unchecked")
    public static String asked(String body) {
        try {
            Object v = Json.parse(body);
            if (!(v instanceof Map) || !(((Map<String, Object>) v).get("messages") instanceof List)) return null;
            Map<String, Object> o = new LinkedHashMap<>((Map<String, Object>) v), usage = new LinkedHashMap<>();
            Object n = o.get("n");
            if (n instanceof Number && ((Number) n).intValue() > 1) return null;   /* several answers at once have no one text to show */
            usage.put("include_usage", true);
            o.put("stream", true); o.put("stream_options", usage);
            return Json.json(o);
        } catch (RuntimeException e) { return null; }
    }

    /** true: there is something new to show */
    public boolean feed(char[] chars, int count) {
        int before = text.length();
        for (int i = 0; i < count; i++) {
            char c = chars[i];
            if (c == '\n') { take(line.toString()); line.setLength(0); }
            else line.append(c);
        }
        return text.length() > before;
    }

    private void take(String l) {
        if (l.endsWith("\r")) l = l.substring(0, l.length() - 1);
        if (!l.startsWith("data:")) { if (!events) raw.append(l).append('\n'); return; }   /* a comment, a blank line, or not a stream at all */
        events = true;
        String d = l.substring(5).trim();
        if (d.isEmpty()) return;
        if ("[DONE]".equals(d)) { over = true; return; }
        event(d);
    }

    @SuppressWarnings("unchecked")
    private void event(String d) {
        Object v;
        try { v = Json.parse(d); } catch (RuntimeException e) { return; }
        if (!(v instanceof Map)) return;
        Map<String, Object> o = (Map<String, Object>) v;
        if (o.get("error") != null) { error = d; return; }
        for (Map.Entry<String, Object> e : o.entrySet())
            if (!"choices".equals(e.getKey()) && e.getValue() != null) top.put(e.getKey(), e.getValue());
        Object cs = o.get("choices");
        if (!(cs instanceof List) || ((List<Object>) cs).isEmpty() || !(((List<Object>) cs).get(0) instanceof Map)) return;
        Map<String, Object> c = (Map<String, Object>) ((List<Object>) cs).get(0);
        if (c.get("finish_reason") != null) { finish = String.valueOf(c.get("finish_reason")); }
        if (!(c.get("delta") instanceof Map)) return;
        Map<String, Object> m = (Map<String, Object>) c.get("delta");
        if (m.get("content") instanceof String) text.append((String) m.get("content"));
        if (m.get("reasoning_content") instanceof String) thought.append((String) m.get("reasoning_content"));
        if (m.get("tool_calls") instanceof List) for (Object t : (List<Object>) m.get("tool_calls")) if (t instanceof Map) call((Map<String, Object>) t);
    }

    /* a tool call comes in pieces: its name once, its arguments a few letters at a time */
    @SuppressWarnings("unchecked")
    private void call(Map<String, Object> t) {
        int at = t.get("index") instanceof Number ? ((Number) t.get("index")).intValue() : 0;
        Map<String, Object> have = calls.get(at);
        if (have == null) {
            have = new LinkedHashMap<>(); have.put("id", ""); have.put("type", "function");
            Map<String, Object> f = new LinkedHashMap<>(); f.put("name", ""); f.put("arguments", ""); have.put("function", f);
            calls.put(at, have);
        }
        if (t.get("id") instanceof String && !((String) t.get("id")).isEmpty()) have.put("id", t.get("id"));
        if (!(t.get("function") instanceof Map)) return;
        Map<String, Object> from = (Map<String, Object>) t.get("function"), to = (Map<String, Object>) have.get("function");
        for (String k : new String[] { "name", "arguments" }) if (from.get(k) instanceof String) to.put(k, String.valueOf(to.get(k)) + from.get(k));
    }

    public String words() { return text.toString(); }
    public String error() { return error; }

    /** the stream came to its end: the server said so, or gave the reason why the answer stops */
    public boolean ended() { rest(); return !events || over || !finish.isEmpty(); }

    private void rest() { if (line.length() > 0) { String l = line.toString(); line.setLength(0); if (l.startsWith("data:")) take(l); else if (!events) raw.append(l); } }

    public String whole() {
        rest();
        if (!events) return raw.toString();
        Map<String, Object> m = new LinkedHashMap<>(), c = new LinkedHashMap<>(), o = new LinkedHashMap<>(top);
        m.put("role", "assistant"); m.put("content", text.toString());
        if (thought.length() > 0) m.put("reasoning_content", thought.toString());
        if (!calls.isEmpty()) m.put("tool_calls", new ArrayList<Object>(calls.values()));
        c.put("index", 0); c.put("message", m); c.put("finish_reason", finish.isEmpty() ? null : finish);
        List<Object> cs = new ArrayList<>(); cs.add(c);
        o.put("object", "chat.completion"); o.put("choices", cs);
        return Json.json(o);
    }
}
