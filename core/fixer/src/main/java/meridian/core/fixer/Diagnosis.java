package meridian.core.fixer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.evidence.ErrorReader;
import meridian.fixer.localize.Localize;
import meridian.fixer.program.Program;
import meridian.fixer.sbfl.Sbfl;

/**
 * repair.diagnose as Core answers it for an app when Parallel is not there: a program and the error it gave, read by the
 * Fixer's own Java engine without a model and without running anything. It says which line of the error counts, what kind
 * of failure it is, where to look (Localize) and which small rewrites the templates and the learned rules would try. So the
 * verdict is empty: nothing was checked. What needs more (a command's error without files, a run, the phone's own checks,
 * the debugger, "deep") is not for here: null, and the ask goes to Parallel. The same output form as the page's
 * (fixer/autofeed): verdict, summary, kind, lang, where, causes, fixes, tries, evidence, used, by.
 */
public final class Diagnosis {
    private Diagnosis() { }
    static final int WHERE = 6, TRIES = 8;

    /** candidates: the case and its error -> the engine's candidates ({file, line, desc, pattern}), empty when it has none */
    public static Map<String, Object> of(Map<String, Object> in, Function<Map<String, Object>, List<Object>> candidates) {
        if (Boolean.TRUE.equals(in.get("deep")) || Boolean.TRUE.equals(in.get("checks"))) return null;
        List<Map<String, Object>> files = new ArrayList<>();
        for (Object o : list(in.get("files"))) {
            Map<String, Object> f = map(o); Object t = f.get("text") != null ? f.get("text") : f.get("broken");
            if (!(f.get("path") instanceof String) || !(t instanceof String)) continue;
            Map<String, Object> g = new LinkedHashMap<>(); g.put("path", f.get("path")); g.put("text", t); files.add(g);
        }
        Map<String, Object> err = new LinkedHashMap<>(in.get("error") instanceof Map ? map(in.get("error")) : new LinkedHashMap<>());
        if (in.get("error") instanceof String) err.put("text", in.get("error"));
        String text = ErrorFacts.text(err);
        if (files.isEmpty() || text.trim().isEmpty()) return null;
        String lang = in.get("lang") instanceof String && !((String) in.get("lang")).isEmpty() ? (String) in.get("lang") : Program.languageOf((String) files.get(0).get("path"));
        if (lang == null) lang = "";
        String key = ErrorReader.read(text).keyLine, kind = ErrorFacts.errClass(err);
        List<Object> where = new ArrayList<>(), tries = new ArrayList<>(), causes = new ArrayList<>();
        for (Sbfl.Location l : Localize.localize(lang, in.get("expect"), err, Program.of(files), null)) {
            if (where.size() >= WHERE) break;
            Map<String, Object> w = new LinkedHashMap<>(); w.put("file", l.file); w.put("line", (double) l.line); w.put("w", l.w); w.put("text", lineOf(files, l.file, l.line)); where.add(w);
        }
        Map<String, Object> c = new LinkedHashMap<>(); c.put("lang", lang); c.put("files", files); c.put("expect", in.get("expect")); c.put("cards", list(in.get("cards"))); c.put("lessons", list(in.get("lessons"))); c.put("error", err);
        for (Object o : candidates.apply(c)) {
            if (tries.size() >= TRIES) break;
            Map<String, Object> k = map(o), t = new LinkedHashMap<>(); for (String x : new String[] { "file", "line", "desc", "pattern" }) t.put(x, k.get(x)); tries.add(t);
        }
        if (!where.isEmpty()) {
            Map<String, Object> w = map(where.get(0)), cause = new LinkedHashMap<>();
            cause.put("text", WORDS.getOrDefault(kind, "The program stops with an error") + "; look first at " + w.get("file") + " line " + (long) ((Double) w.get("line")).doubleValue() + ".");
            cause.put("confidence", "medium"); cause.put("confirmed", false); cause.put("evidence", new ArrayList<Object>(java.util.Collections.singletonList("error line: " + key))); causes.add(cause);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("verdict", ""); out.put("summary", key); out.put("kind", kind); out.put("lang", lang); out.put("where", where); out.put("causes", causes);
        out.put("fixes", new ArrayList<>()); out.put("tries", tries);
        out.put("evidence", "read from the error and the code; nothing was run"); out.put("used", new ArrayList<>()); out.put("by", "core");
        return out;
    }
    private static final Map<String, String> WORDS = new LinkedHashMap<>();
    static {
        WORDS.put("diff", "The program runs but prints something else than expected"); WORDS.put("syntax", "The code does not parse");
        WORDS.put("timeout", "The program did not end in time"); WORDS.put("name", "A name is used that nothing defines");
        WORDS.put("import", "A module or a file it needs is not found"); WORDS.put("type", "A value has another type than the code expects"); WORDS.put("crash", "The program stops with an error");
    }
    private static String lineOf(List<Map<String, Object>> files, String path, int n) {
        for (Map<String, Object> f : files) if (path.equals(f.get("path"))) { String[] l = ((String) f.get("text")).split("\n", -1); return n >= 1 && n <= l.length ? l[n - 1].trim() : ""; }
        return "";
    }
    @SuppressWarnings("unchecked") private static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>(); }
    @SuppressWarnings("unchecked") private static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : new ArrayList<>(); }
}
