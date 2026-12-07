package meridian.fixer.modelrepair;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import meridian.fixer.codeslice.CodeSlice;
import meridian.fixer.templates.Templates;
import meridian.kernel.jscompat.Js;

/**
 * Asks a line of the ladder for a fix and turns its reply into candidate programs; the Sandbox decides which one works
 * (Agentless: sample, then test). Nothing here says a fix works, and nothing runs a program.
 *
 *   Repair r = new Repair(models, knowledge, reader);
 *   r.candidates(case, n, options)    n replies, one after the other (one phone, one model), temperatures 0.2, 0.6, 0.9
 *                                     (wide: up to 16, rising past the list); a patch already seen is kept once, a change
 *                                     already known to fail is passed on as a repeat and never run
 *   r.prepare(case, options)          what every sample of a case shares: the slice, the regions, the prompt, the grammar
 *
 * The three lines are one Repair with a different Role; the models are a port (ModelJob), the library's cards a port
 * (Knowledge), Diagnose's reading of the error a function, so each can be swapped without touching this.
 */
public final class Repair {
    static final int MAX_PROGRAM = 5000, WHOLE_LINES = 150;
    public static final double[] TEMPS = { 0.2, 0.6, 0.9 };

    /** the failing program */
    public static final class Case {
        public final String lang, errorText, tool, expect, build, cmd; public final Integer exit;
        /** path to text, in the program's order */
        public final Map<String, String> files;
        public Case(String lang, String errorText, Integer exit, String tool, String expect, String build, String cmd, Map<String, String> files) {
            this.lang = lang; this.errorText = errorText == null ? "" : errorText; this.exit = exit; this.tool = tool == null ? "" : tool; this.expect = expect == null ? "" : expect;
            this.build = build == null ? "" : build; this.cmd = cmd == null ? "" : cmd; this.files = files;
        }
    }
    /** an attempt that failed in the Sandbox: the files it made, what the run printed, a trace, which line made it */
    public static final class Attempt {
        public final Map<String, String> files; public final String error, trace, by; Map<String, Object> change;
        public Attempt(Map<String, String> files, String error, String trace, String by) { this.files = files; this.error = error == null ? "" : error; this.trace = trace == null ? "" : trace; this.by = by == null ? "" : by; }
    }
    /** what a call may set; all optional */
    public static final class Options {
        public Role role = Role.FIXER;
        /** only these files may change (a locked test); null or empty = all */
        public List<String> editable;
        /** replaces the line's own task */
        public String goal = "";
        public List<Attempt> history = new ArrayList<>();
        /** one more attempt (self-debug) */
        public Attempt feedback;
        /** Core's lessons: { kind: "lesson", lang, wrong, tried, outcome } */
        public List<Object> lessons = new ArrayList<>();
        public String debug = "";
        /** ask for the smallest change */
        public boolean minimal;
        /** up to 16 samples */
        public boolean wide;
        /** a patch that changes more lines is a rewrite, not a fix (0 = no limit) */
        public int maxLines;
        public long deadline;
        /** the line's model name, when known (a model that reasons is asked differently) */
        public String model = "";
    }
    /** the library's cards for this error: text for the prompt and which cards, or none */
    public interface Knowledge {
        Cards cards(Case c, String shownCode, Role role);
        final class Cards { public final String text; public final List<String> used; public Cards(String text, List<String> used) { this.text = text == null ? "" : text; this.used = used; } }
        Knowledge NONE = (c, code, role) -> new Cards("", new ArrayList<>());
    }

    /** what every sample of one case shares */
    public static final class Context {
        public final String lang; public final Role role; public final List<CodeSlice.Source> files; public final Predicate<String> ok;
        public final CodeSlice.Slice slice; public final boolean whole; public final List<CodeSlice.Region> regions;
        public final List<Attempt> history; public final Set<String> tried; public final List<Map<String, Object>> base;
        public Prompt.Text prompt; public String grammar, thinkGrammar; public int maxTokens; public long deadline; public List<String> cards = new ArrayList<>();
        Context(String lang, Role role, List<CodeSlice.Source> files, Predicate<String> ok, CodeSlice.Slice slice, boolean whole, List<CodeSlice.Region> regions, List<Attempt> history, Set<String> tried, List<Map<String, Object>> base) {
            this.lang = lang; this.role = role; this.files = files; this.ok = ok; this.slice = slice; this.whole = whole; this.regions = regions; this.history = history; this.tried = tried; this.base = base;
        }
        public CodeSlice.Source file(String path) { return CodeSlice.fileOf(files, path); }
        /** the files that may change, in order */
        public List<String> mayChange() { List<String> o = new ArrayList<>(); for (CodeSlice.Source f : files) if (ok.test(f.path)) o.add(f.path); return o; }
        int targetCount() { return whole ? mayChange().size() : regions.size(); }
    }

    /** one candidate: the program after the reply, or the program unchanged and why */
    public static final class Candidate {
        public final Map<String, String> files; public final String note, model, key, format; public final boolean changed, repeat; public double temperature; public Role role;
        Candidate(Map<String, String> files, String note, boolean changed, String model, String key, String format, boolean repeat) {
            this.files = files; this.note = note; this.changed = changed; this.model = model; this.key = key; this.format = format; this.repeat = repeat;
        }
    }
    /** prepare could not make a context: why */
    public static final class Done extends Exception {
        private static final long serialVersionUID = 1L;
        public final transient Candidate candidate;
        Done(Candidate c) { super(c.note); candidate = c; }
    }

    private final ModelJob models; private final Knowledge knowledge; private final Function<Case, String> reader;

    /** models: the port to Core's jobs; knowledge: the library's cards (Knowledge.NONE); reader: Diagnose's reading of the error */
    public Repair(ModelJob models, Knowledge knowledge, Function<Case, String> reader) { this.models = models; this.knowledge = knowledge; this.reader = reader; }

    static Map<String, String> texts(List<CodeSlice.Source> files) { Map<String, String> o = new LinkedHashMap<>(); for (CodeSlice.Source f : files) o.put(f.path, String.join("\n", f.lines)); return o; }
    static List<Map<String, Object>> mapsOf(Map<String, String> files) {
        List<Map<String, Object>> o = new ArrayList<>();
        for (Map.Entry<String, String> e : files.entrySet()) { Map<String, Object> m = new LinkedHashMap<>(); m.put("path", e.getKey()); m.put("text", e.getValue()); o.add(m); }
        return o;
    }
    static Candidate unchanged(List<CodeSlice.Source> files, String note, String model) { return new Candidate(texts(files), note, false, model, "", "", false); }
    static String keyOf(List<Map<String, Object>> before, Map<String, String> after) {
        Map<String, Object> ch = Templates.change(before, mapsOf(after));
        return ch == null ? "" : Templates.changeKey(Js.string(ch.get("wrong")), Js.string(ch.get("fixed")));
    }

    public Context prepare(Case c, Options o) throws Done {
        List<CodeSlice.Source> files = new ArrayList<>();
        for (Map.Entry<String, String> f : c.files.entrySet()) files.add(new CodeSlice.Source(f.getKey(), java.util.Arrays.asList((f.getValue() == null ? "" : f.getValue()).split("\n", -1))));
        List<String> only = o.editable != null && !o.editable.isEmpty() ? o.editable : null;
        Predicate<String> ok = p -> only == null || only.contains(p);
        if (files.isEmpty()) throw new Done(unchanged(files, "The case has no files.", ""));
        int total = 0; for (CodeSlice.Source f : files) total += f.lines.size();
        if (total > MAX_PROGRAM + 50) throw new Done(unchanged(files, "The program has " + total + " lines; Diagnose takes up to " + MAX_PROGRAM + ".", ""));
        CodeSlice.Failure failure = new CodeSlice.Failure(c.lang, c.errorText, c.exit == null ? 1 : c.exit, c.expect);
        CodeSlice.Slice sl = CodeSlice.slice(failure, files);
        boolean any = false; int mayLines = 0;
        for (CodeSlice.Source f : files) if (ok.test(f.path)) { any = true; mayLines += f.lines.size(); }
        if (!any) throw new Done(unchanged(files, "None of the files may change.", ""));
        boolean whole = sl.whole && mayLines <= WHOLE_LINES;
        List<CodeSlice.Region> regs = whole ? new ArrayList<>() : CodeSlice.regions(failure, files, sl, ok);
        /* every attempt that failed, with what it changed: never run again */
        List<Map<String, Object>> base = mapsOf(texts(files)); Set<String> tried = new HashSet<>(); List<Attempt> history = new ArrayList<>(o.history);
        if (o.feedback != null) history.add(o.feedback);
        for (Attempt h : history) { h.change = Templates.change(base, mapsOf(h.files)); if (h.change != null) tried.add(Templates.changeKey(Js.string(h.change.get("wrong")), Js.string(h.change.get("fixed")))); }
        tried.addAll(Templates.lessonKeys(o.lessons, c.lang));
        Context ctx = new Context(c.lang, o.role, files, ok, sl, whole, regs, history, tried, base);
        int lines = mayLines; if (!whole) { lines = 0; for (CodeSlice.Region r : regs) lines += r.b - r.a + 1; }
        StringBuilder shown = new StringBuilder();
        for (CodeSlice.Seg s : sl.segs) { CodeSlice.Source f = ctx.file(s.file); if (shown.length() > 0) shown.append('\n'); shown.append(String.join("\n", f.lines.subList(Math.max(0, s.a - 1), Math.max(Math.max(0, s.a - 1), Math.min(s.b, f.lines.size()))))); }
        Knowledge.Cards kn = knowledge.cards(c, shown.toString(), o.role);
        ctx.cards = kn.used;
        ctx.prompt = Prompt.build(c, ctx, reader.apply(c), kn.text, o, o.goal.isEmpty() ? o.role.goal : o.goal);
        List<String> tg = new ArrayList<>(); if (whole) tg.addAll(ctx.mayChange()); else for (int i = 0; i < regs.size(); i++) tg.add("");
        ctx.grammar = Reply.grammar(c.lang, whole, tg, false); ctx.thinkGrammar = Reply.grammar(c.lang, whole, tg, true);
        ctx.deadline = o.deadline;
        ctx.maxTokens = Math.max(512, Math.min(6144, lines * 12 + 300));
        if (o.minimal) ctx.prompt = new Prompt.Text(ctx.prompt.system, ctx.prompt.user + "\n\nChange as little as possible: the bug is almost always one line or one expression (an operator, a comparison, a number, a name, the order of arguments). Leave every other line exactly as it is.", ctx.prompt.isReason, ctx.prompt.preset);
        return ctx;
    }

    private static final Pattern CODEISH = Js.re("[{};=]|function |def |class |int |void |return "), COMMENT = Js.re("^\\s*\\/\\/"), HASH = Js.re("^\\s*#"), END_SENTENCE = Js.re("([^.!?])$");

    /** one reply at one temperature, applied to a fresh copy of the files */
    public Candidate sample(Context ctx, double temp) {
        Candidate r = sampleOnce(ctx, temp); r.temperature = temp; r.role = ctx.role; return r;
    }
    private Candidate sampleOnce(Context ctx, double temp) {
        List<List<String>> lines = new ArrayList<>(); List<String> paths = new ArrayList<>(); List<CodeSlice.Source> files = new ArrayList<>();
        for (CodeSlice.Source f : ctx.files) { List<String> L = new ArrayList<>(f.lines); lines.add(L); paths.add(f.path); }
        ModelJob.Answer a;
        try { a = models.ask(new ModelJob.Request(ctx.role, ctx.prompt.system, ctx.prompt.user, ctx.grammar, temp, ctx.maxTokens, ctx.deadline)); }
        catch (ModelJob.NoAnswer e) { return unchanged(ctx.files, e.getMessage(), ""); }
        String raw = a.text;
        if (Reply.isGarbage(raw)) return unchanged(ctx.files, "Model returned a placeholder, not code.", a.model);
        int thinkEnd = raw.indexOf("</think>"); if (thinkEnd >= 0) raw = raw.substring(thinkEnd + 8);
        if (!raw.contains("```")) {
            List<String> code = new ArrayList<>(); for (String l : raw.split("\n", -1)) if (CODEISH.matcher(l).find()) code.add(l);
            String codeish = String.join("\n", code);
            if (codeish.length() > 40) raw = "```\n" + codeish + "\n```";
            else return unchanged(ctx.files, "Model returned only thinking, no code.", a.model);
        }
        Reply.Parsed p = Reply.parse(raw, ctx);
        boolean onlyComments = !p.edits.isEmpty();
        for (Reply.Edit e : p.edits) for (String l : e.lines) if (!Js.trim(l).isEmpty() && !COMMENT.matcher(l).find() && !HASH.matcher(l).find()) { onlyComments = false; break; }
        if (onlyComments) return unchanged(ctx.files, "Model returned only comments.", a.model);
        if (p.edits.isEmpty()) return unchanged(ctx.files, p.why, a.model);
        List<Reply.Edit> fixed = new ArrayList<>();
        for (Reply.Edit e : p.edits) { int i = paths.indexOf(e.file); fixed.add(i < 0 ? e : ctx.whole ? Edits.wholeEnd(e, lines.get(i)) : Edits.tidy(e, lines.get(i))); }
        Edits.Result res = Edits.apply(lines, paths, fixed, ctx.slice, ctx.ok);
        for (int i = 0; i < paths.size(); i++) files.add(new CodeSlice.Source(paths.get(i), lines.get(i)));
        Map<String, String> out = texts(files); String key = res.applied.isEmpty() ? "" : keyOf(ctx.base, out);
        if (!res.applied.isEmpty() && key.isEmpty()) return unchanged(files, "The model wrote the program back unchanged.", a.model);
        if (!key.isEmpty() && ctx.tried.contains(key)) return new Candidate(out, "The model repeated a change that already failed in the Sandbox; not run again.", false, a.model, "", "", true);
        String note = "Edited " + (res.applied.isEmpty() ? "nothing" : String.join(", ", res.applied)) +
            (res.refused.isEmpty() ? "" : "; refused (outside the lines shown, overlapping, or in a file that may not change) " + String.join(", ", res.refused)) +
            "." + (ctx.role != Role.FIXER ? " By line " + ctx.role.line + "." : "") + (p.cause.isEmpty() ? "" : " The model's reading: " + Js.replace(END_SENTENCE, p.cause, "$1.", false)) + " Not verified yet.";
        return new Candidate(out, note, !res.applied.isEmpty(), a.model, key, ctx.whole ? "whole" : "region", false);
    }

    /** how many lines a candidate changes against the case */
    static int changedLines(Context ctx, Candidate r) {
        int n = 0;
        for (Map.Entry<String, String> f : r.files.entrySet()) {
            CodeSlice.Source g = ctx.file(f.getKey()); List<String> a = g == null ? Collections.emptyList() : g.lines; String[] b = f.getValue().split("\n", -1);
            if (a.size() != b.length) { n += Math.abs(a.size() - b.length) + 1; continue; }
            for (int i = 0; i < b.length; i++) if (!a.get(i).equals(b[i])) n++;
        }
        return n;
    }

    /** n candidates (1 to 3; wide: 1 to 16), one after the other; stop(candidate) true ends the search early (a Sandbox pass) */
    public List<Candidate> candidates(Case c, int n, Options o, Predicate<Candidate> stop) {
        n = o.wide ? Math.max(1, Math.min(16, n)) : Math.max(1, Math.min(TEMPS.length, n));
        Context ctx;
        try { ctx = prepare(c, o); } catch (Done d) { List<Candidate> one = new ArrayList<>(); one.add(d.candidate); return one; }
        List<Candidate> list = new ArrayList<>(); Set<String> seen = new HashSet<>();
        for (int k = 0; k < n; k++) {
            double t = Math.min(1.2, TEMPS[k % TEMPS.length] + 0.15 * (k / TEMPS.length));
            Candidate r = sample(ctx, t);
            if (!r.key.isEmpty() && seen.contains(r.key)) continue;
            if (!r.key.isEmpty()) seen.add(r.key);
            if (r.changed && o.maxLines > 0 && changedLines(ctx, r) > o.maxLines) continue;   /* a rewrite, not a fix */
            list.add(r);
            if (stop != null && stop.test(r)) break;
        }
        return list;
    }
}
