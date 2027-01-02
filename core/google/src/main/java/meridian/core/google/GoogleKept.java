package meridian.core.google;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * What was done in GleGoo, kept on the phone so that the five offline apps have it too: newest first, 300 at most and 4 million
 * characters in all. What came out of the owner's own mail, files or messages is marked private: it is kept and shown to him, and
 * it is never put where a model looks things up.
 */
public final class GoogleKept {
    private GoogleKept() { }
    static final int MOST = 300, ONE = 60_000, ALL = 4_000_000;

    @SuppressWarnings("unchecked") public static List<Map<String, Object>> read(String s) {
        List<Map<String, Object>> l = new ArrayList<>(); Object o; try { o = Json.parse(s == null ? "[]" : s); } catch (IllegalArgumentException e) { return l; }   // an unreadable list is an empty one
        if (o instanceof List) for (Object x : (List<?>) o) if (x instanceof Map && ((Map<?, ?>) x).get("id") instanceof String && ((Map<?, ?>) x).get("text") instanceof String) l.add((Map<String, Object>) x);
        return l;
    }
    /** the list with this one at its front; the same words again only move there. null: there is nothing to keep */
    public static List<Map<String, Object>> add(List<Map<String, Object>> old, long at, String title, String text, String from, boolean mine) {
        String t = text == null ? "" : text.trim(); if (t.isEmpty()) return null; if (t.length() > ONE) t = t.substring(0, ONE);
        Map<String, Object> m = new LinkedHashMap<>(); String name = title == null ? "" : title.replaceAll("\\s+", " ").trim(); if (name.isEmpty()) name = t.replaceAll("\\s+", " ");
        m.put("id", "google-" + at); m.put("at", (double) at); m.put("title", name.length() > 120 ? name.substring(0, 119) + "…" : name); m.put("from", from == null ? "" : from); m.put("private", mine); m.put("text", t);
        List<Map<String, Object>> l = new ArrayList<>(); l.add(m); long sum = t.length();
        for (Map<String, Object> x : old) { if (t.equals(x.get("text")) || m.get("id").equals(x.get("id"))) continue; sum += ((String) x.get("text")).length(); if (l.size() >= MOST || sum > ALL) break; l.add(x); }
        return l;
    }
    /** the ids that stood in before and do not stand in after: the library lets go of them too */
    public static List<String> gone(List<Map<String, Object>> before, List<Map<String, Object>> after) {
        List<String> l = new ArrayList<>(); for (Map<String, Object> x : before) { boolean in = false; for (Map<String, Object> y : after) if (x.get("id").equals(y.get("id"))) { in = true; break; } if (!in) l.add((String) x.get("id")); }
        return l;
    }
    public static List<Map<String, Object>> drop(List<Map<String, Object>> old, String id) { List<Map<String, Object>> l = new ArrayList<>(); for (Map<String, Object> x : old) if (!x.get("id").equals(id)) l.add(x); return l; }
    public static Map<String, Object> get(List<Map<String, Object>> l, String id) { for (Map<String, Object> x : l) if (x.get("id").equals(id)) return x; return null; }
    /** the rows without their texts, for a page */
    public static List<Object> rows(List<Map<String, Object>> l) {
        List<Object> r = new ArrayList<>(); for (Map<String, Object> x : l) { Map<String, Object> m = new LinkedHashMap<>(x); m.put("size", (double) ((String) x.get("text")).length()); m.remove("text"); r.add(m); }
        return r;
    }
}
