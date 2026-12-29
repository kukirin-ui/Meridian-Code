package meridian.fixer.templaterepair;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.program.Program;
import meridian.fixer.templates.Priors;
import meridian.fixer.templates.Templates;
import meridian.kernel.jscompat.Js;

/**
 * The template repair loop: every candidate is proven or refused by running the whole program in the Sandbox (it builds,
 * exits 0 and prints exactly the expected output). A beam of 2, 3 levels deep: a candidate that makes real progress on a
 * multi-fault case is kept and repaired further. Real progress means the run got further and nothing else: more of the
 * expected output in order, a build error gone, or the same kind of failure at a later line; a crash that turns into a
 * wrong output with no more correct output is never progress. A level that found progress leaves 40% of the budget to the
 * next. Budget: 40 runs, fewer for slow compiles. Every run teaches the Priors. From Parallel's meridian-repair.js
 * (repair, budgetFor, errorFrom, reach, progress, better, lineSim, firstLoc, skillsFor), the same runs in the same order;
 * the Sandbox runs one candidate at a time.
 */
public final class TemplateRepair {
    public static final int BUDGET = 40, BEAM = 2, DEPTH = 3;

    /** the Sandbox: runs the case with these files; {pass, out, err, exit, timedOut, phase, diff} or {error} */
    public interface Sandbox { Map<String, Object> verify(Map<String, Object> caseObj, List<Map<String, Object>> files); }
    /** after every Sandbox run of a candidate */
    public interface OnTry { void tried(Map<String, Object> t); }

    /** how far a run got: pass; cls 0 does not build or parse, 1 crash or hang, 2 ran to its end, 3 passed; prefix; sim */
    public static final class Reach { public final boolean pass; public final int cls, prefix; public final double sim; Reach(boolean p, int c, int x, double s) { pass = p; cls = c; prefix = x; sim = s; } }
    static final class State { List<Map<String, Object>> files; Map<String, Object> error; Reach s; ErrorFacts.Loc loc; List<String> chain; List<String> descs = new ArrayList<>(); }

    public static int budgetFor(Map<String, Object> c) {
        int lines = 0;
        for (Object f0 : list(c.get("files"))) { Map<String, Object> f = obj(f0); Object t = truthy(f.get("broken")) ? f.get("broken") : truthy(f.get("text")) ? f.get("text") : ""; lines += Js.string(t).split("\n", -1).length; }
        String lang = Js.string(c.get("lang"));
        if ("cpp".equals(lang) || "rust".equals(lang) || "go".equals(lang)) return lines >= 5000 ? 8 : lines >= 2500 ? 14 : lines >= 1000 ? 24 : BUDGET;
        if ("c".equals(lang) || "typescript".equals(lang)) return lines >= 5000 ? 20 : lines >= 2500 ? 30 : BUDGET;
        return lines <= 60 && lang.matches("python|javascript|bash|ruby|lua|perl|php") ? 2 * BUDGET : BUDGET;   /* a small script runs in a blink */
    }

    /** the error a run shows, in the generator's shape, with the whole stdout for the next localization */
    public static Map<String, Object> errorFrom(Map<String, Object> v, String expect) {
        Map<String, Object> e = new LinkedHashMap<>();
        String tool = "build".equals(v.get("phase")) ? "build" : "run";
        String err = truthy(v.get("err")) ? Js.string(v.get("err")) : "", out = truthy(v.get("out")) ? Js.string(v.get("out")) : "";
        if ("build".equals(v.get("phase"))) { e.put("tool", tool); e.put("phase", "build"); e.put("exit", v.get("exit")); e.put("text", err + out); e.put("out", null); return e; }
        if (truthy(v.get("timedOut"))) { e.put("tool", tool); e.put("exit", v.get("exit")); e.put("text", "timed out\n" + err); e.put("out", v.get("out")); return e; }
        if (!zero(v.get("exit")) && !Js.trim(err).isEmpty()) { e.put("tool", tool); e.put("exit", v.get("exit")); e.put("text", err); e.put("out", v.get("out")); return e; }
        String[] a = expect.split("\n", -1), b = out.split("\n", -1); int i = 0; while (i < a.length && i < b.length && a[i].equals(b[i])) i++;
        e.put("tool", zero(v.get("exit")) ? "diff" : tool); e.put("exit", v.get("exit")); e.put("out", v.get("out"));
        e.put("text", (zero(v.get("exit")) ? "exit 0, but " : "exit " + Js.string(v.get("exit")) + ", ") + "stdout differs from the expected output at line " + (i + 1) + "\nexpected: " + (i < a.length ? a[i] : "(end of output)") + "\ngot:      " + (i < b.length ? b[i] : "(end of output)"));
        return e;
    }

    public static Reach reach(Map<String, Object> v, String expect) {
        String[] a = expect.split("\n", -1), b = (truthy(v.get("out")) ? Js.string(v.get("out")) : "").split("\n", -1); int k = 0;
        while (k < a.length && k < b.length && a[k].equals(b[k])) k++;
        String err = truthy(v.get("err")) ? Js.string(v.get("err")) : "";
        boolean pass = truthy(v.get("pass"));
        int cls = pass ? 3 : "build".equals(v.get("phase")) || (!zero(v.get("exit")) && ErrorFacts.isSyntax(err)) ? 0 : truthy(v.get("timedOut")) || (!zero(v.get("exit")) && !Js.trim(err).isEmpty()) ? 1 : 2;
        return new Reach(pass, cls, cls == 0 ? 0 : k, cls == 0 || k >= a.length ? 0 : lineSim(a[k], k < b.length ? b[k] : null));
    }

    /** real progress from s to t (loc: where each error points; never a crash that only became a wrong output) */
    public static boolean progress(Reach s, Reach t, ErrorFacts.Loc sLoc, ErrorFacts.Loc tLoc, int editLine) { return progress(s, t, sLoc, tLoc, editLine, 0); }
    /** moved: the lines the change itself put in above the later place, which are no progress */
    public static boolean progress(Reach s, Reach t, ErrorFacts.Loc sLoc, ErrorFacts.Loc tLoc, int editLine, int moved) {
        if (t.pass) return true;
        if (t.prefix > s.prefix) return true;
        if (t.prefix < s.prefix) return false;
        if (s.cls == 0 && t.cls > 0) return true;
        return t.cls == s.cls && t.cls < 2 && sLoc != null && tLoc != null && sLoc.file.equals(tLoc.file) && tLoc.line - (tLoc.line > editLine ? moved : 0) > sLoc.line && tLoc.line != editLine;
    }
    static int linesOf(List<Map<String, Object>> files, String path) { int n = 0; for (Map<String, Object> f : files) if (path.equals(Js.string(f.get("path")))) n = Js.string(f.get("text")).split("\n", -1).length; return n; }
    /** the order of equal progress: further output, a later kind of failure, a nearer first differing line */
    static double better(Reach t, Reach s) {
        if (s == null) return 1;
        if (t.prefix != s.prefix) return t.prefix - s.prefix;
        if (t.cls != s.cls) return t.cls - s.cls;
        return t.sim - s.sim;
    }
    private static final Pattern WS = Js.re("\\s+"), NUM = Js.re("^-?\\d+(\\.\\d+)?$");
    /** how close a wrong line is: words that match 1, a number by how near, at half weight; only an exact line reaches 1 */
    public static double lineSim(String x, String y) {
        if (x.equals(y)) return 1;
        if (y == null) return 0;
        List<String> ta = Js.split(WS, Js.trim(x)), tb = Js.split(WS, Js.trim(y)); double m = 0;
        for (int j = 0; j < ta.size(); j++) {
            String p = ta.get(j), q = j < tb.size() ? tb.get(j) : null;
            if (q == null) continue;
            if (p.equals(q)) m += 1;
            else if (NUM.matcher(p).find() && NUM.matcher(q).find()) { double u = Double.parseDouble(p), w = Double.parseDouble(q); if (!Double.isInfinite(u) && !Double.isInfinite(w)) m += 0.5 * (1 - Math.min(1, Math.abs(u - w) / Math.max(Math.max(Math.abs(u), Math.abs(w)), 1))); }
        }
        return 0.9 * m / Math.max(ta.size(), tb.size());
    }
    static ErrorFacts.Loc firstLoc(Map<String, Object> err, List<Map<String, Object>> files) {
        List<ErrorFacts.Loc> l = ErrorFacts.locations(ErrorFacts.text(err), Program.of(files)); return l.isEmpty() ? null : l.get(0);
    }

    /* ------------------------------------------------------------------ the loop */
    final Map<String, Object> caseObj; final Sandbox S; final Priors priors; final OnTry onTry; final java.util.function.BooleanSupplier stopped;
    final int budget; final String expect, lang; final List<Object> cards, lessons; final List<String> locked = new ArrayList<>(); final Map<String, String> startText = new HashMap<>();
    int tries = 0; final Set<String> seen = new HashSet<>(); Map<String, Object> win; String fatal; List<State> frontier = new ArrayList<>(); State best;

    /** opts: budget, cards, lessons, locked (paths never changed) */
    public TemplateRepair(Map<String, Object> caseObj, Map<String, Object> opts, Sandbox sandbox, Priors priors, OnTry onTry, java.util.function.BooleanSupplier stop) {
        this.caseObj = caseObj; this.S = sandbox; this.priors = priors; this.onTry = onTry == null ? t -> { } : onTry; this.stopped = stop == null ? () -> false : stop;
        Object b = opts == null ? null : opts.get("budget");
        this.budget = Math.max(1, b instanceof Number && ((Number) b).doubleValue() != 0 ? ((Number) b).intValue() : budgetFor(caseObj));
        this.cards = opts != null && opts.get("cards") instanceof List ? list(opts.get("cards")) : null;
        this.lessons = opts != null && opts.get("lessons") instanceof List ? list(opts.get("lessons")) : null;
        if (opts != null) for (Object l : list(opts.get("locked"))) locked.add(Js.string(l));
        this.expect = caseObj.get("expect") == null ? "" : Js.string(caseObj.get("expect"));
        this.lang = Js.string(caseObj.get("lang"));
    }

    static String key(List<Map<String, Object>> files) { StringBuilder b = new StringBuilder(); for (int i = 0; i < files.size(); i++) { if (i > 0) b.append('\u0000'); b.append(files.get(i).get("text")); } return b.toString(); }

    /** { ok, files, tries, pattern, desc, depth } or { ok: false, files: null, tries, pattern: "", error, best } */
    public Map<String, Object> run() {
        if (cards != null && !cards.isEmpty()) priors.seedFromCards(cards);
        List<Map<String, Object>> start = new ArrayList<>();
        for (Object f0 : list(caseObj.get("files"))) { Map<String, Object> f = obj(f0), m = new LinkedHashMap<>(); m.put("path", f.get("path")); m.put("text", f.get("broken") == null ? "" : Js.string(f.get("broken"))); start.add(m); startText.put(Js.string(f.get("path")), (String) m.get("text")); }
        seen.add(key(start));
        Map<String, Object> v = S.verify(caseObj, start);
        tries++;
        if (v != null && truthy(v.get("error"))) fatal = Js.string(v.get("error"));
        else if (truthy(v.get("pass"))) fatal = "The broken program already passes; nothing to repair.";
        else {
            Map<String, Object> err = new LinkedHashMap<>(caseObj.get("error") instanceof Map ? obj(caseObj.get("error")) : caseObj.get("error") instanceof String && truthy(caseObj.get("error")) ? java.util.Collections.<String, Object>singletonMap("text", caseObj.get("error")) : errorFrom(v, expect));
            err.put("out", v.get("out")); err.put("phase", v.get("phase"));
            State st = new State(); st.files = start; st.error = err; st.s = reach(v, expect); st.loc = firstLoc(err, start); st.chain = new ArrayList<>();
            frontier.add(st);
            level(1);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        if (win != null) { out.put("ok", true); out.put("files", win.get("files")); out.put("tries", (double) tries); out.put("pattern", win.get("pattern")); out.put("desc", win.get("desc")); out.put("depth", win.get("depth")); return out; }
        out.put("ok", false); out.put("files", null); out.put("tries", (double) tries); out.put("pattern", ""); out.put("error", fatal == null ? "" : fatal);
        if (fatal == null && best != null) {
            Map<String, Object> b = new LinkedHashMap<>(); b.put("files", best.files); b.put("s", best.s); b.put("chain", best.chain); b.put("error", best.error); b.put("loc", best.loc);
            out.put("best", b);
        } else out.put("best", null);
        return out;
    }

    void level(int depth) {
        if (win != null || fatal != null || stopped.getAsBoolean() || tries >= budget || frontier.isEmpty() || depth > DEPTH) return;
        List<State> next = new ArrayList<>();
        for (int i = 0; i < frontier.size(); ) {
            if (win != null || fatal != null) break;
            State st = frontier.get(i++); int left = budget - tries, cap = (int) Math.ceil((double) left / (frontier.size() - i + 1));
            next.addAll(explore(st, depth, cap));
        }
        next.sort((a, b) -> { double d = better(b.s, a.s); return d == 0 ? 0 : d < 0 ? -1 : 1; });
        frontier = new ArrayList<>(next.subList(0, Math.min(BEAM, next.size())));
        level(depth + 1);
    }

    List<State> explore(State st, int depth, int cap) {
        Map<String, Object> cl = new LinkedHashMap<>();
        cl.put("lang", caseObj.get("lang")); cl.put("files", st.files); cl.put("expect", expect); cl.put("cards", cards); cl.put("lessons", lessons);
        List<Templates.Candidate> list = new ArrayList<>();
        for (Templates.Candidate c : Templates.candidates(cl, st.error, priors)) {
            if (!seen.add(key(c.files))) continue;
            if (!locked.isEmpty()) { boolean touches = false; for (Map<String, Object> f : c.files) if (locked.contains(Js.string(f.get("path"))) && !Js.string(f.get("text")).equals(startText.get(Js.string(f.get("path"))))) touches = true; if (touches) continue; }
            list.add(c);
        }
        int idx = 0, used = 0; List<State> found = new ArrayList<>();
        while (win == null && fatal == null && !stopped.getAsBoolean() && idx < list.size() && tries < budget && used < cap && !(!found.isEmpty() && depth < DEPTH && tries >= Math.floor(budget * 0.6))) {
            Templates.Candidate c = list.get(idx++); tries++; used++;
            runOne(st, c, tries, depth, found);
        }
        return found;
    }

    void runOne(State st, Templates.Candidate c, int n, int depth, List<State> found) {
        Map<String, Object> v = S.verify(caseObj, c.files);
        if (v != null && truthy(v.get("error"))) { fatal = Js.string(v.get("error")); return; }
        Reach sc = reach(v, expect);
        Map<String, Object> err = sc.pass ? null : errorFrom(v, expect);
        ErrorFacts.Loc loc = err != null ? firstLoc(err, c.files) : null;
        boolean prog = progress(st.s, sc, st.loc, loc, c.line, loc != null && loc.file.equals(c.file) ? linesOf(c.files, c.file) - linesOf(st.files, c.file) : 0);
        boolean pass = truthy(v.get("pass"));
        priors.learn(lang, ErrorFacts.errClass(st.error), c.pattern, pass ? 1 : prog ? 0.5 : 0);
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("n", (double) n); t.put("of", (double) budget); t.put("depth", (double) depth); t.put("pattern", c.pattern); t.put("desc", c.desc); t.put("file", c.file); t.put("line", (double) c.line);
        t.put("pass", pass); t.put("progress", prog && !pass); t.put("diff", truthy(v.get("diff")) ? v.get("diff") : "");
        onTry.tried(t);
        if (pass) {
            if (win == null) {
                List<String> ch = new ArrayList<>(st.chain); ch.add(c.pattern);
                List<String> ds = new ArrayList<>(st.descs); ds.add(c.desc);
                win = new LinkedHashMap<>(); win.put("files", c.files); win.put("pattern", String.join("+", ch)); win.put("desc", String.join("; ", ds)); win.put("depth", (double) depth);
            }
            return;
        }
        if (!prog) return;
        State at = new State(); at.files = c.files; at.error = err; at.s = sc; at.loc = loc; at.chain = new ArrayList<>(st.chain); at.chain.add(c.pattern); at.descs = new ArrayList<>(st.descs); at.descs.add(c.desc);
        if (better(sc, best == null ? null : best.s) > 0) best = at;
        if (depth < DEPTH) found.add(at);
    }
    /* ------------------------------------------------------------------ skills */
    static final Map<String, String> SK_LANG = new HashMap<>(), SK_CLS = new HashMap<>(), SK_PAT = new HashMap<>();
    static {
        String[] l = { "python", "L-11", "c", "L-12", "cpp", "L-12", "javascript", "L-13", "typescript", "L-13", "rust", "L-14", "go", "L-14", "bash", "L-05", "lua", "L-10", "ruby", "L-10", "java", "L-25", "kotlin", "L-25" };
        for (int i = 0; i < l.length; i += 2) SK_LANG.put(l[i], l[i + 1]);
        String[] c = { "diff", "L-16", "crash", "L-17", "import", "L-07", "type", "L-22", "timeout", "L-20" };
        for (int i = 0; i < c.length; i += 2) SK_CLS.put(c[i], c[i + 1]);
        String[] p = { "off-by-one", "L-08", "operator", "L-08", "invert", "L-08", "return", "L-08", "args", "L-08", "widen", "L-09", "null-guard", "L-21", "donor", "L-18",
            "replay", "L-32", "missing-import", "L-07", "undefined-name", "L-10", "type", "L-22", "syntax", "L-10", "close", "L-26" };
        for (int i = 0; i < p.length; i += 2) SK_PAT.put(p[i], p[i + 1]);
    }
    private static final Pattern VIA = Js.re("^(template|model):");
    /** which Code Master skills a fix uses: the kind of error, the language, the patterns, and the three in every fix */
    public static List<String> skillsFor(String lang, String cls, String via) {
        List<String> list = new ArrayList<>();
        list.add(SK_CLS.containsKey(cls) ? SK_CLS.get(cls) : SK_LANG.containsKey(lang) ? SK_LANG.get(lang) : "L-16"); list.add(SK_LANG.get(lang));
        for (String p : Js.replace(VIA, via == null ? "" : via, "", false).split("\\+", -1)) list.add(SK_PAT.get(Priors.patBase(p)));
        list.addAll(Arrays.asList("L-03", "L-16", "L-32"));
        List<String> out = new ArrayList<>(); for (String x : list) if (x != null && !out.contains(x)) out.add(x);
        return out;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object v) { return v instanceof List ? (List<Object>) v : new ArrayList<Object>(); }
    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(Object v) { return v instanceof Map ? (Map<String, Object>) v : new LinkedHashMap<String, Object>(); }
    static boolean zero(Object v) { return v instanceof Number && ((Number) v).doubleValue() == 0; }
    static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Number && (((Number) v).doubleValue() == 0 || Double.isNaN(((Number) v).doubleValue()))); }
}
