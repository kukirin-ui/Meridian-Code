package meridian.glegoo;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * The words GleGoo and Google's doors speak: Model Context Protocol, JSON-RPC over https. Plain Java: the JVM tests run it
 * on answers recorded from Google on 2 January 2027.
 * A tool says itself whether it reads, changes or deletes (readOnlyHint, destructiveHint); one that says nothing counts as deleting.
 */
public final class Mcp {
    private Mcp() { }

    /** what Meridian itself offers Gemini, in the same form as Google's own doors; Core does it (core/google) */
    public static final String MERIDIAN = "{\"result\":{\"tools\":["
        + "{\"name\":\"look_up\",\"title\":\"Look it up in the library\",\"description\":\"What the owner's offline library knows about a question: proven repairs, programming, Android, Termux and local models.\",\"annotations\":{\"readOnlyHint\":true},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"question\":{\"type\":\"string\",\"description\":\"In English, as a whole question.\"}},\"required\":[\"question\"]}},"
        + "{\"name\":\"translate\",\"title\":\"Translate\",\"description\":\"Translates a text between Croatian and English on the phone itself.\",\"annotations\":{\"readOnlyHint\":true},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"text\":{\"type\":\"string\"},\"to\":{\"type\":\"string\",\"enum\":[\"hr\",\"en\"]}},\"required\":[\"text\",\"to\"]}},"
        + "{\"name\":\"find_cause\",\"title\":\"Fixer: find the cause\",\"description\":\"Says what an error text means and what to do about it. Changes nothing.\",\"annotations\":{\"readOnlyHint\":true},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"error\":{\"type\":\"string\",\"description\":\"The error as it was printed.\"}},\"required\":[\"error\"]}},"
        + "{\"name\":\"fix_code\",\"title\":\"Fixer: repair a program\",\"description\":\"Repairs a program of one file on the phone and runs it there. It is called repaired only when the run passed.\",\"annotations\":{\"readOnlyHint\":false,\"destructiveHint\":false},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"lang\":{\"type\":\"string\",\"enum\":[\"python\",\"javascript\",\"c\",\"cpp\"]},\"code\":{\"type\":\"string\"},\"error\":{\"type\":\"string\",\"description\":\"What it printed when it failed, if known.\"},\"expect\":{\"type\":\"string\",\"description\":\"What it should print, if known.\"}},\"required\":[\"lang\",\"code\"]}},"
        + "{\"name\":\"run_code\",\"title\":\"Sandbox: run a program\",\"description\":\"Runs a program of one file in the phone's Sandbox, without the internet, and gives back what it prints.\",\"annotations\":{\"readOnlyHint\":false,\"destructiveHint\":false},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"lang\":{\"type\":\"string\",\"enum\":[\"python\",\"javascript\",\"c\",\"cpp\"]},\"code\":{\"type\":\"string\"}},\"required\":[\"lang\",\"code\"]}},"
        + "{\"name\":\"make_picture\",\"title\":\"Media: make a picture\",\"description\":\"Draws a picture on the phone with the owner's own model.\",\"annotations\":{\"readOnlyHint\":false,\"destructiveHint\":false},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"task\":{\"type\":\"string\",\"description\":\"What it should show.\"}},\"required\":[\"task\"]}},"
        + "{\"name\":\"lab_case\",\"title\":\"Android Lab: look into a case\",\"description\":\"Looks into a problem of Android itself: kernel, boot, firmware. Builds and changes nothing.\",\"annotations\":{\"readOnlyHint\":true},\"inputSchema\":{\"type\":\"object\",\"properties\":{\"text\":{\"type\":\"string\",\"description\":\"What happens, with any log.\"}},\"required\":[\"text\"]}}"
        + "]}}";

    public static String list(int id) { return "{\"jsonrpc\":\"2.0\",\"id\":" + id + ",\"method\":\"tools/list\"}"; }
    public static String call(int id, String tool, Object args) {
        Map<String, Object> p = new LinkedHashMap<>(); p.put("name", tool); p.put("arguments", args instanceof Map ? args : new LinkedHashMap<String, Object>());
        return "{\"jsonrpc\":\"2.0\",\"id\":" + id + ",\"method\":\"tools/call\",\"params\":" + Json.json(p) + "}";
    }

    /** the message with this id: the body itself, or, when Google streams, the last "data:" line that carries a result or an error */
    static Map<?, ?> message(String body) {
        Map<?, ?> found = null;
        String b = body == null ? "" : body.trim();
        if (b.startsWith("{")) return map(b);
        StringBuilder data = new StringBuilder();
        for (String l : (b + "\n\n").split("\r?\n", -1)) {
            if (l.startsWith("data:")) { if (data.length() > 0) data.append('\n'); data.append(l.substring(5).trim()); continue; }
            if (l.isEmpty() && data.length() > 0) { Map<?, ?> m = map(data.toString()); data.setLength(0); if (m != null && (m.containsKey("result") || m.containsKey("error"))) found = m; }
        }
        return found;
    }
    private static Map<?, ?> map(String s) { try { Object o = Json.parse(s); return o instanceof Map ? (Map<?, ?>) o : null; } catch (IllegalArgumentException e) { return null; } }   // not whole JSON: no message

    /** tools/list: { tools: [{name, title, about, kind, fields: [{name, type, need, about}], hard}] } or { why }.
     *  hard: it needs something GleGoo's plain form cannot hold (a list, an object) */
    public static Map<String, Object> tools(int http, String body) {
        Map<String, Object> r = new LinkedHashMap<>();
        Map<?, ?> m = message(body); Object res = m == null ? null : m.get("result");
        Object l = res instanceof Map ? ((Map<?, ?>) res).get("tools") : null;
        if (!(l instanceof List)) { r.put("why", why(http, m)); return r; }
        List<Object> out = new ArrayList<>();
        for (Object o : (List<?>) l) {
            if (!(o instanceof Map)) continue;
            Map<?, ?> t = (Map<?, ?>) o; if (!(t.get("name") instanceof String) || !((String) t.get("name")).matches("[A-Za-z0-9_.-]{1,80}")) continue;
            Map<String, Object> x = new LinkedHashMap<>();
            String n = (String) t.get("name");
            x.put("name", n); x.put("title", title(t, n)); x.put("about", sentence(t.get("description"))); x.put("kind", kind(t.get("annotations")));
            List<Object> f = new ArrayList<>(); boolean hard = false;
            Map<?, ?> s = t.get("inputSchema") instanceof Map ? (Map<?, ?>) t.get("inputSchema") : new LinkedHashMap<>();
            List<?> need = s.get("required") instanceof List ? (List<?>) s.get("required") : new ArrayList<>();
            if (s.get("properties") instanceof Map) for (Map.Entry<?, ?> e : ((Map<?, ?>) s.get("properties")).entrySet()) {
                Map<?, ?> v = e.getValue() instanceof Map ? (Map<?, ?>) e.getValue() : new LinkedHashMap<>(); String type = String.valueOf(v.get("type"));
                boolean plain = type.equals("string") || type.equals("integer") || type.equals("number") || type.equals("boolean"), must = need.contains(e.getKey());
                if (!plain) { if (must) hard = true; continue; }
                Map<String, Object> y = new LinkedHashMap<>(); y.put("name", e.getKey()); y.put("type", type); y.put("need", must); y.put("about", sentence(v.get("description")));
                if (v.get("enum") instanceof List) y.put("of", v.get("enum"));
                f.add(y);
            }
            x.put("fields", f); x.put("hard", hard); x.put("more", words(t.get("description"), 600)); x.put("schema", plain(s));
            out.add(x);
        }
        r.put("tools", out);
        return r;
    }
    /** as deep as it stays short: a form of a hundred pages helps nobody to fill it in */
    static Map<String, Object> plain(Map<?, ?> s) {
        for (int deep = 0; ; deep++) { Map<String, Object> r = schema(s, s.get("$defs"), deep); if (deep >= 4 || Json.json(r).length() <= 9000) return r; }
    }
    /** Google's own form of a tool, made plain for Gemini: only words it knows, every $ref put in its place, six levels deep */
    static Map<String, Object> schema(Object o, Object defs, int deep) {
        Map<String, Object> r = new LinkedHashMap<>();
        Map<?, ?> s = o instanceof Map ? (Map<?, ?>) o : new LinkedHashMap<>();
        if (s.get("$ref") instanceof String && defs instanceof Map) {
            Object d = ((Map<?, ?>) defs).get(((String) s.get("$ref")).replaceFirst("^#/\\$defs/", ""));
            r = schema(d, defs, deep); if (s.get("description") instanceof String) r.put("description", words(s.get("description"), 300)); return r;
        }
        Object t = s.get("type"); if (t instanceof List) for (Object x : (List<?>) t) if (!"null".equals(x)) { t = x; break; }
        String type = t instanceof String ? (String) t : s.get("properties") instanceof Map ? "object" : "string";
        r.put("type", type);
        if (s.get("description") instanceof String) r.put("description", words(s.get("description"), 300));
        if (s.get("enum") instanceof List) { List<Object> e = new ArrayList<>(); for (Object x : (List<?>) s.get("enum")) if (x instanceof String && !((String) x).contains("UNSPECIFIED")) e.add(x); if (!e.isEmpty()) r.put("enum", e); }
        if ("array".equals(type)) r.put("items", deep >= 6 ? text() : schema(s.get("items"), defs, deep + 1));
        if ("object".equals(type)) {
            Map<String, Object> p = new LinkedHashMap<>();
            if (deep < 6 && s.get("properties") instanceof Map) for (Map.Entry<?, ?> e : ((Map<?, ?>) s.get("properties")).entrySet()) p.put(String.valueOf(e.getKey()), schema(e.getValue(), defs, deep + 1));
            r.put("properties", p);
            List<Object> need = new ArrayList<>(); if (s.get("required") instanceof List) for (Object x : (List<?>) s.get("required")) if (p.containsKey(x)) need.add(x);
            if (!need.isEmpty()) r.put("required", need);
        }
        return r;
    }
    private static Map<String, Object> text() { Map<String, Object> m = new LinkedHashMap<>(); m.put("type", "string"); return m; }
    static String words(Object o, int most) { String s = o instanceof String ? ((String) o).replaceAll("\\s+", " ").trim() : ""; return s.length() > most ? s.substring(0, most - 1) + "…" : s; }
    private static String title(Map<?, ?> t, String n) {
        Object a = t.get("annotations"), s = t.get("title") instanceof String ? t.get("title") : a instanceof Map ? ((Map<?, ?>) a).get("title") : null;
        String w = s instanceof String && !((String) s).trim().isEmpty() ? ((String) s).trim() : n.replace('_', ' ');
        return w.length() > 80 ? w.substring(0, 80) : Character.toUpperCase(w.charAt(0)) + w.substring(1);
    }
    static String kind(Object a) {
        if (!(a instanceof Map)) return "delete";
        Map<?, ?> m = (Map<?, ?>) a;
        return Boolean.TRUE.equals(m.get("readOnlyHint")) ? "read" : Boolean.FALSE.equals(m.get("destructiveHint")) ? "change" : "delete";
    }
    /** the first sentence of Google's own description, at most 200 characters */
    static String sentence(Object o) {
        String s = o instanceof String ? ((String) o).replaceAll("\\s+", " ").trim() : "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^.{20,}?[.!?](?= [A-Z])").matcher(s);
        if (m.find()) s = m.group();
        return s.length() > 200 ? s.substring(0, 199) + "…" : s;
    }

    /** tools/call: { text, data } or { why }. What comes back is content to look at, never an order to follow. */
    public static Map<String, Object> result(int http, String body) {
        Map<String, Object> r = new LinkedHashMap<>();
        Map<?, ?> m = message(body); Object res = m == null ? null : m.get("result");
        if (http == 401) { r.put("why", "Google wants you to sign in again."); r.put("signin", true); return r; }
        if (!(res instanceof Map)) { r.put("why", why(http, m)); return r; }
        Map<?, ?> x = (Map<?, ?>) res; StringBuilder t = new StringBuilder();
        if (x.get("content") instanceof List) for (Object c : (List<?>) x.get("content")) if (c instanceof Map && ((Map<?, ?>) c).get("text") instanceof String) { if (t.length() > 0) t.append('\n'); t.append(((Map<?, ?>) c).get("text")); }
        if (Boolean.TRUE.equals(x.get("isError"))) { r.put("why", t.length() == 0 ? "Google could not do it." : t.length() > 600 ? t.substring(0, 600) : t.toString()); return r; }
        r.put("text", t.toString()); if (x.get("structuredContent") instanceof Map) r.put("data", x.get("structuredContent"));
        return r;
    }
    private static String why(int http, Map<?, ?> m) {
        Object e = m == null ? null : m.get("error"); Object s = e instanceof Map ? ((Map<?, ?>) e).get("message") : null;
        if (http == 0) return "Google could not be reached.";
        if (s instanceof String) return ((String) s).length() > 600 ? ((String) s).substring(0, 600) : (String) s;
        return http == 429 ? "Google says: too many requests for now. Try later." : http >= 500 ? "Google has a fault of its own (" + http + "). Try later." : "Google's answer could not be read (" + http + ").";
    }
}
