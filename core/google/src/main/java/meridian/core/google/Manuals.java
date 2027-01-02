package meridian.core.google;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import meridian.kernel.json.Json;

/**
 * Out of what Google's manuals answer (50,000 characters and more) the one or two passages that are about the question, small enough
 * for a model of a phone. A passage that does not hold the question's own name (an exception, a class, a permission) is left out: for
 * a question Google's manuals do not cover the answer is nothing, not the next best page.
 */
public final class Manuals {
    private Manuals() { }
    static final int ONE = 900;

    /** { text, from: [addresses] }; text is "" when nothing is about it */
    public static Map<String, Object> pick(String json, String q, int most) {
        Map<String, Object> out = new LinkedHashMap<>(); List<Object> from = new ArrayList<>(); out.put("text", ""); out.put("from", from);
        Object o; try { o = Json.parse(json == null ? "" : json); } catch (IllegalArgumentException e) { return out; }   // not whole JSON: nothing
        Object l = o instanceof Map ? ((Map<?, ?>) o).get("results") : null; if (!(l instanceof List)) return out;
        Set<String> names = names(q), words = words(q); List<Object[]> best = new ArrayList<>();
        for (Object x : (List<?>) l) {
            if (!(x instanceof Map)) continue; Map<?, ?> m = (Map<?, ?>) x; if (!(m.get("content") instanceof String) || !(m.get("parent") instanceof String)) continue;
            String t = (String) m.get("content"); int at = -1, score = 0;
            for (String n : names) { int i = t.indexOf(n); if (i >= 0) { score += 10; if (at < 0) at = i; } }
            if (!names.isEmpty() && score == 0) continue;
            String low = t.toLowerCase(Locale.ROOT); for (String w : words) { int i = low.indexOf(w); if (i >= 0) { score++; if (at < 0) at = i; } }
            if (names.isEmpty() && score < Math.max(2, words.size() * 2 / 3)) continue;
            best.add(new Object[] { score, passage(t, at), ((String) m.get("parent")).replaceFirst("^documents/", "https://") });
        }
        best.sort((a, b) -> (Integer) b[0] - (Integer) a[0]); StringBuilder s = new StringBuilder();
        for (Object[] b : best) {
            if (from.size() == 2 || from.contains(b[2])) continue;
            String p = b[2] + "\n" + b[1] + "\n"; if (s.length() + p.length() > most) continue;
            s.append(s.length() > 0 ? "\n" : "").append(p); from.add(b[2]);
        }
        out.put("text", s.toString().trim()); return out;
    }
    /** names that are spelled one way only: NullPointerException, FOREGROUND_SERVICE, startForeground, setContentView */
    static Set<String> names(String q) {
        Set<String> r = new LinkedHashSet<>();
        for (String w : (q == null ? "" : q).split("[^A-Za-z0-9_]+")) if (w.length() > 5 && (w.matches(".*[a-z][A-Z].*") || w.matches("[A-Z0-9]+_[A-Z0-9_]+"))) r.add(w);
        return r;
    }
    private static Set<String> words(String q) {
        Set<String> r = new LinkedHashSet<>();
        for (String w : (q == null ? "" : q).toLowerCase(Locale.ROOT).split("[^a-z0-9_]+")) if (w.length() > 3) r.add(w);
        return r;
    }
    /** the lines around the place, whole lines or whole words */
    private static String passage(String t, int at) {
        if (t.length() <= ONE) return t.trim();
        int a = Math.max(0, at - ONE / 3), b = Math.min(t.length(), a + ONE); a = Math.max(0, b - ONE);
        if (a > 0) { int i = t.indexOf('\n', a); if (i < 0 || i > at) i = t.indexOf(' ', a); if (i > 0 && i <= at) a = i + 1; }
        if (b < t.length()) { int i = t.lastIndexOf('\n', b); if (i <= at + 200) i = t.lastIndexOf(' ', b); if (i > at) b = i; }
        return (a > 0 ? "… " : "") + t.substring(a, b).trim() + (b < t.length() ? " …" : "");
    }
}
