package meridian.core.google;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What GleGoo may use of Meridian: the library, the Translator, the Fixer, the Sandbox, Media and the Lab. Each is one of the
 * engines' own asks, done on this phone without the internet; only what GleGoo then tells Gemini goes out, and the owner sees it.
 */
public final class GoogleFamily {
    private GoogleFamily() { }
    private static final Map<String, String[]> RUNS = new LinkedHashMap<>();
    static { RUNS.put("python", new String[] { "main.py", "python3 main.py", "" }); RUNS.put("javascript", new String[] { "main.js", "node main.js", "" });
        RUNS.put("c", new String[] { "main.c", "./main", "clang main.c -o main -lm" }); RUNS.put("cpp", new String[] { "main.cpp", "./main", "clang++ -std=c++20 main.cpp -o main" }); }

    /** the engine's ask for a tool: { engine, ask, input, seconds }, or { why } */
    public static Map<String, Object> request(String tool, Map<?, ?> a) {
        switch (tool) {
            case "find_cause": return text(a, "error").isEmpty() ? no("Say what the error was.") : q("repair", "diagnose", 300, "error", text(a, "error"));
            case "lab_case": return text(a, "text").isEmpty() ? no("Say what the Lab should look at.") : q("lab", "case", 120, "text", text(a, "text"));
            case "make_picture": return text(a, "task").isEmpty() ? no("Say what the picture should show.") : q("media", "make", 600, "task", text(a, "task"), "kind", "picture");
            case "run_code": case "fix_code": {
                String lang = text(a, "lang"), code = text(a, "code"); String[] r = RUNS.get(lang); if (r == null) return no("The Sandbox runs python, javascript, c and cpp here."); if (code.isEmpty()) return no("There is no program.");
                List<Object> files = new ArrayList<>(); files.add(map("path", r[0], "text", code));
                if (tool.equals("run_code")) { Map<String, Object> m = q("run", "code", 300, "lang", lang, "files", files, "cmd", r[1]); if (!r[2].isEmpty()) put(m, "build", r[2]); return m; }
                Map<String, Object> run = map("cmd", r[1]); if (!r[2].isEmpty()) run.put("build", r[2]); Map<String, Object> m = q("repair", "fix", 900, "lang", lang, "files", files, "run", run);
                if (!text(a, "error").isEmpty()) put(m, "error", text(a, "error")); if (!text(a, "expect").isEmpty()) put(m, "expect", text(a, "expect")); return m;
            }
            default: return no("Meridian does not offer this to GleGoo.");
        }
    }
    /** the engine's reply ({ state, verdict, output, why }) in words, and a picture when there is one */
    public static Map<String, Object> answer(String tool, Map<?, ?> reply) {
        Object o = reply.get("output"); String why = text(reply, "why");
        if (!"done".equals(reply.get("state")) || !(o instanceof Map)) return no(why.isEmpty() ? "Parallel did not answer. Open it once and try again." : why);
        Map<?, ?> x = (Map<?, ?>) o; StringBuilder s = new StringBuilder(); Map<String, Object> out = new LinkedHashMap<>(); String verdict = text(reply, "verdict"); if (verdict.isEmpty()) verdict = text(x, "verdict");
        switch (tool) {
            case "run_code": line(s, "", verdict.equals("pass") ? "It ran to its end." : verdict.equals("fail") ? "It failed." : ""); line(s, "Printed:\n", text(x, "out")); line(s, "Errors:\n", text(x, "err")); break;
            case "fix_code":
                line(s, "", verdict.equals("pass") ? "Repaired, and the repaired program ran." : "Not repaired: no change passed a real run.");
                if (x.get("files") instanceof List && verdict.equals("pass")) for (Object f : (List<?>) x.get("files")) if (f instanceof Map) line(s, "", "```\n" + text((Map<?, ?>) f, "text") + "\n```"); break;
            case "make_picture": if (x.get("png") instanceof String && !((String) x.get("png")).isEmpty()) out.put("png", x.get("png")); line(s, "", text(x, "note")); if (s.length() == 0) s.append(out.containsKey("png") ? "Made on the phone." : ""); break;
            default: line(s, "", text(x, "summary")); list(s, x.get("causes"), "Cause: "); list(s, x.get("fixes"), "To do: "); list(s, x.get("findings"), ""); line(s, "Next: ", x.get("next") instanceof Map ? text((Map<?, ?>) x.get("next"), "text") : text(x, "next")); line(s, "", text(x, "text"));
        }
        if (s.length() == 0) line(s, "", why); if (s.length() == 0) return no("Meridian found nothing to say about this.");
        out.put("text", s.toString().trim()); return out;
    }
    private static void list(StringBuilder s, Object l, String head) {
        if (l instanceof List) { int n = 0; for (Object o : (List<?>) l) { if (++n > 8) break; if (o instanceof String) line(s, head, (String) o); else if (o instanceof Map) { Map<?, ?> m = (Map<?, ?>) o; String t = text(m, "text"); if (t.isEmpty()) t = text(m, "title"); line(s, head, t); } } }
    }
    private static void line(StringBuilder s, String head, String t) { if (t != null && !t.trim().isEmpty()) s.append(head).append(t.length() > 20_000 ? t.substring(0, 20_000) + " …" : t).append("\n"); }
    private static String text(Map<?, ?> m, String k) { Object o = m.get(k); return o instanceof String ? ((String) o).trim() : ""; }
    private static Map<String, Object> no(String why) { return map("why", why); }
    private static Map<String, Object> map(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]); return m; }
    private static Map<String, Object> q(String engine, String ask, int seconds, Object... input) { return map("engine", engine, "ask", ask, "input", map(input), "seconds", (double) seconds); }
    @SuppressWarnings("unchecked") private static void put(Map<String, Object> m, String k, Object v) { ((Map<String, Object>) m.get("input")).put(k, v); }
}
