package meridian.fixer.localize;

import java.util.ArrayList;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.program.Program;
import meridian.fixer.program.Program.File;
import meridian.fixer.program.Program.Fn;
import meridian.fixer.sbfl.Sbfl;
import meridian.kernel.jscompat.Js;

/**
 * Where the fault is, from the error alone, ranked: the places the error names (100, then 8 less each, down to 36), every
 * line that uses a name the error calls unknown (70), for a wrong output the print line that wrote the first differing
 * line and a backward slice from the values on it that differ (assignments, the conditions that decide whether the line
 * runs, the return lines and bodies of the functions it calls), and every other line last (1). Spectrum coverage, when
 * given, reweighs the ranking (fixer/sbfl). From Parallel's meridian-repair.js (localize, outputSlice, fmtOf, splitArgs,
 * changedIds, slice, guardExits, isGlobal, callees, callsIn, assignRe), the same ranking.
 */
public final class Localize {
    private Localize() { }

    static void addW(Map<String, Sbfl.Location> map, String file, int line, double w) {
        String k = file + ":" + line; Sbfl.Location o = map.get(k);
        if (o == null || o.w < w) map.put(k, new Sbfl.Location(file, line, w));
    }

    /** the ranked places; coverage: { failed: {file:line: n}, passed: {...}, totalFailed } or null */
    @SuppressWarnings("unchecked")
    public static List<Sbfl.Location> localize(String lang, Object expect, Map<String, Object> error, List<File> prog, Map<String, Object> coverage) {
        String text = ErrorFacts.text(error); Map<String, Sbfl.Location> map = new LinkedHashMap<>();
        List<ErrorFacts.Loc> ls = ErrorFacts.locations(text, prog);
        for (int i = 0; i < ls.size(); i++) addW(map, ls.get(i).file, ls.get(i).line, 100 - 8 * Math.min(i, 8));
        for (String n : ErrorFacts.namesIn(text)) {
            Pattern re = Js.re("(^|[^\\w$])" + Program.esc(n) + "(?![\\w$])");
            for (File F : prog) for (int i = 0; i < F.L.size(); i++) if (re.matcher(F.L.get(i)).find()) addW(map, F.path, i + 1, 70);
        }
        if (ErrorFacts.isDiff(error) || map.isEmpty()) outputSlice(lang, expect, error, prog, map);
        for (File F : prog) for (int i = 0; i < F.L.size(); i++) if (!Program.blank(F.L.get(i))) addW(map, F.path, i + 1, 1);
        List<Sbfl.Location> ranked = new ArrayList<>(map.values());
        ranked.sort((a, b) -> { if (b.w - a.w != 0) return b.w - a.w < 0 ? -1 : 1; int c = a.file.compareTo(b.file); return c != 0 ? (c < 0 ? -1 : 1) : a.line - b.line; });
        if (coverage != null) {
            double tf = coverage.get("totalFailed") instanceof Number ? ((Number) coverage.get("totalFailed")).doubleValue() : 0;
            if (tf != 0) ranked = Sbfl.rerank(ranked, ints(coverage.get("failed")), ints(coverage.get("passed")), (int) tf);
        }
        return ranked;
    }
    @SuppressWarnings("unchecked")
    static Map<String, Integer> ints(Object o) {
        Map<String, Integer> m = new LinkedHashMap<>();
        if (o instanceof Map) for (Map.Entry<String, Object> e : ((Map<String, Object>) o).entrySet()) if (e.getValue() instanceof Number) m.put(e.getKey(), ((Number) e.getValue()).intValue());
        return m;
    }

    private static final Pattern WORDS = Js.re("[A-Za-z_][\\w]{2,}");
    static void outputSlice(String lang, Object expect, Map<String, Object> error, List<File> prog, Map<String, Sbfl.Location> map) {
        List<ErrorFacts.Diff> ds = ErrorFacts.differing(expect, error);
        for (int k = 0; k < Math.min(2, ds.size()); k++) {
            ErrorFacts.Diff d = ds.get(k);
            List<String> words = Js.all(WORDS, d.want); List<Object[]> best = new ArrayList<>(); int top = 0;
            for (File F : prog) for (int i = 0; i < F.L.size(); i++) {
                String t = F.L.get(i);
                if (!Program.PRINT.matcher(t).find()) continue;
                int s = 0; for (String w : words) if (t.contains(w)) s++;
                if (s > top) { top = s; best = new ArrayList<>(); best.add(new Object[] { F, i }); } else if (s == top && s > 0) best.add(new Object[] { F, i });
            }
            for (Object[] b : best.subList(0, Math.min(2, best.size()))) {
                File F = (File) b[0]; int i = (Integer) b[1];
                slice(prog, F, i + 1, changedIds(F.L.get(i), lang, d.want, d.got), 60 - 10 * k, lang, map);
            }
        }
    }

    /** a print line split into literal pieces and value expressions */
    static final class Fmt { final List<String> pieces = new ArrayList<>(); List<String> exprs = new ArrayList<>(); }
    private static final Pattern BACKTICK = Js.re("`((?:[^`\\\\]|\\\\.)*)`"), DOLLAR_BRACE = Js.re("\\$\\{"), FSTR = Js.re("\\bf([\"'])(.*?)\\1"), DQ = Js.re("\"((?:[^\"\\\\]|\\\\.)*)\""),
        HASH_BRACE = Js.re("#\\{"), PRINTF = Js.re("\\bprintf\\b"), LEAD_ARGS = Js.re("^\\s*(%\\s*\\(?|,)");
    static Fmt fmtOf(String line, String lang) {
        Matcher m;
        if ((m = BACKTICK.matcher(line)).find() && DOLLAR_BRACE.matcher(m.group(1)).find()) return splitBy(new Fmt(), m.group(1), Js.re("\\$\\{([^}]*)\\}"));
        if ((m = FSTR.matcher(line)).find() && "python".equals(lang)) return splitBy(new Fmt(), m.group(2), Js.re("\\{([^{}:!]*)[^{}]*\\}"));
        if ("ruby".equals(lang) && (m = DQ.matcher(line)).find() && HASH_BRACE.matcher(m.group(1)).find()) return splitBy(new Fmt(), m.group(1), Js.re("#\\{([^}]*)\\}"));
        if ("bash".equals(lang) && (m = DQ.matcher(line)).find() && !PRINTF.matcher(line).find()) return splitBy(new Fmt(), m.group(1), Js.re("\\$\\(\\((.+?)\\)\\)|\\$\\{#?([^}]+)\\}|\\$(\\w+)"));
        if ((m = DQ.matcher(line)).find()) {
            String fmt = m.group(1), rest = line.substring(m.end());
            Pattern spec = "rust".equals(lang) ? Js.re("\\{(\\w*)[^}]*\\}") : Js.re("%[-+ #0]*\\d*(?:\\.\\d+)?(?:hh|h|ll|l|z|j|t|L|q)?[diouxXeEfgGcspvq]");
            List<String> args = splitArgs(Js.replace(LEAD_ARGS, rest, "", false));
            Fmt res = splitBy(new Fmt(), fmt, spec); int j = 0; List<String> ex = new ArrayList<>();
            for (String e : res.exprs) { if (!e.isEmpty() && "rust".equals(lang)) ex.add(e); else { ex.add(j < args.size() ? args.get(j) : ""); j++; } }
            res.exprs = ex;
            return res;
        }
        Fmt f = new Fmt(); f.pieces.add(line); return f;
    }
    static Fmt splitBy(Fmt f, String s, Pattern re) {
        int last = 0; Matcher mm = re.matcher(s);
        while (mm.find()) {
            f.pieces.add(s.substring(last, mm.start()));
            String e = "";
            for (int g = 1; g <= Math.min(4, mm.groupCount()); g++) if (mm.group(g) != null && !mm.group(g).isEmpty()) { e = mm.group(g); break; }
            f.exprs.add(e);
            last = mm.end();
        }
        f.pieces.add(s.substring(last));
        return f;
    }
    static List<String> splitArgs(String s) {
        List<String> out = new ArrayList<>(); int depth = 0; StringBuilder cur = new StringBuilder(); char q = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (q != 0) { cur.append(c); if (c == '\\' && i + 1 < s.length()) cur.append(s.charAt(++i)); else if (c == q) q = 0; continue; }   /* a comma in a text parts nothing */
            if (c == '"' || c == '\'' && s.indexOf('\'', i + 1) > 0) { q = c; cur.append(c); continue; }
            if ("([{".indexOf(c) >= 0) depth++;
            else if (")]}".indexOf(c) >= 0) { if (depth == 0) break; depth--; }
            if (c == ',' && depth == 0) { out.add(Js.trim(cur.toString())); cur.setLength(0); continue; }
            cur.append(c);
        }
        if (!Js.trim(cur.toString()).isEmpty()) out.add(Js.trim(cur.toString()));
        return out;
    }

    private static final Pattern LIT_NL = Js.re("\\\\n$"), LIT_TAB = Js.re("\\\\t");
    /** what stands between the pieces of a print in the line it printed, each as short as it can be; null when it is not that line.
     *  Read once from left to right: a regular expression with ten (.*?) can try for minutes on one long line that does not fit */
    static List<String> between(List<String> pieces, String line) {
        if (!line.startsWith(pieces.get(0))) return null;
        List<String> out = new ArrayList<>(); int at = pieces.get(0).length(), last = pieces.size() - 1;
        for (int i = 1; i <= last; i++) {
            String p = pieces.get(i); int to = i < last ? line.indexOf(p, at) : line.length() - p.length();
            if (to < at || !line.startsWith(p, to)) return null;
            out.add(line.substring(at, to)); at = to + p.length();
        }
        return at == line.length() ? out : null;
    }
    static List<String> changedIds(String line, String lang, String want, String got) {
        Fmt f = fmtOf(line, lang);
        List<String> all = new ArrayList<>(); for (String x : Program.idsIn(Program.mask(line, lang), lang)) if (!Program.PRINT.matcher(x).find()) all.add(x);
        if (f.exprs.isEmpty()) return all;
        List<String> ps = new ArrayList<>(); for (String p : f.pieces) ps.add(Js.replace(LIT_TAB, Js.replace(LIT_NL, p, "", false), "\t", true));
        List<String> a = between(ps, want), b = between(ps, got);
        if (a == null || b == null) return all;
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < a.size(); i++) if (!a.get(i).equals(b.get(i))) for (String x : Program.idsIn(f.exprs.get(i), lang)) if (!ids.contains(x)) ids.add(x);
        return ids.isEmpty() ? all : ids;
    }

    static final class Q { final File F; final int line; final List<String> ids; final double w; final int d; Q(File F, int line, List<String> ids, double w, int d) { this.F = F; this.line = line; this.ids = ids; this.w = w; this.d = d; } }
    private static final Pattern BRANCH = Js.re("^\\s*(\\}\\s*)?(if|elif|elsif|elseif|else|while|for|until|unless|case|switch)\\b"), RETURN_HEAD = Js.re("^\\s*return\\b");
    /** backward slice from line0's ids: assignments, conditions around, returns and bodies of called functions */
    static void slice(List<File> prog, File F0, int line0, List<String> ids0, double w0, String lang, Map<String, Sbfl.Location> map) {
        Deque<Q> queue = new ArrayDeque<>(); queue.add(new Q(F0, line0, ids0, w0, 0)); Set<String> seen = new HashSet<>(); int steps = 0;
        while (!queue.isEmpty() && steps++ < 300) {
            Q q = queue.poll(); String key = q.F.path + ":" + q.line + ":" + String.join(",", q.ids);
            if (seen.contains(key) || q.w < 3) continue; seen.add(key);
            addW(map, q.F.path, q.line, q.w);
            Fn sc = Program.scopeOf(q.F, q.line, lang); String t = q.line - 1 < q.F.L.size() && q.line - 1 >= 0 ? q.F.L.get(q.line - 1) : "";
            int ind = Program.indentOf(t).length();
            for (int u = q.line - 2; u >= sc.a - 1 && u >= 0; u--) {
                String tu = q.F.L.get(u); if (Program.blank(tu)) continue;
                int iu = Program.indentOf(tu).length(); boolean branch = BRANCH.matcher(tu).find();
                if (iu < ind) { ind = iu; if (branch) queue.add(new Q(q.F, u + 1, Program.idsIn(Program.mask(tu, lang), lang), q.w * 0.85, q.d + 1)); }
                else if (branch && iu == ind && guardExits(q.F, u, lang)) queue.add(new Q(q.F, u + 1, Program.idsIn(Program.mask(tu, lang), lang), q.w * 0.8, q.d + 1));
            }
            for (String id : q.ids) {
                Pattern re = assignRe(id); boolean local = false;
                for (int i = sc.a - 1; i < sc.b; i++) if (i != q.line - 1 && re.matcher(q.F.code(i, lang)).find()) { local = true; queue.add(new Q(q.F, i + 1, Program.idsIn(Program.mask(q.F.L.get(i), lang), lang), q.w * 0.85, q.d + 1)); }
                if (!local || isGlobal(prog, id, lang)) for (File G : prog) for (int j = 0; j < G.L.size(); j++) {
                    String tj = G.L.get(j);
                    if ((G != q.F || j < sc.a - 1 || j >= sc.b) && re.matcher(G.code(j, lang)).find()) queue.add(new Q(G, j + 1, Program.idsIn(Program.mask(tj, lang), lang), q.w * 0.6, q.d + 1));
                }
            }
            for (String name : callsIn(Program.mask(t, lang), lang)) {
                Object[] hit = Program.findFn(prog, name, lang); if (hit == null || q.d > 4) continue;
                File HF = (File) hit[0]; Fn fn = (Fn) hit[1];
                for (int i = fn.a; i <= fn.b; i++) {
                    String tl = HF.L.get(i - 1);
                    if (!Program.blank(tl)) addW(map, HF.path, i, q.w * 0.35);
                    if (RETURN_HEAD.matcher(tl).find()) queue.add(new Q(HF, i, Program.idsIn(Program.mask(Js.replace(RETURN_HEAD, tl, "", false), lang), lang), q.w * 0.75, q.d + 1));
                }
                callees(HF, fn, prog, lang, q.w * 0.25, map, 2);
            }
        }
    }

    private static final Pattern EXITS = Js.re("\\b(return|break|continue|exit)\\b"), EXITS_HEAD = Js.re("^\\s*(return|break|continue|exit)\\b");
    static boolean guardExits(File F, int u, String lang) {
        List<String> L = F.L; int ind = Program.indentOf(L.get(u)).length();
        if (EXITS.matcher(F.code(u, lang)).find()) return true;
        for (int j = u + 1; j < L.size() && j < u + 12; j++) { if (Program.blank(L.get(j))) continue; if (Program.indentOf(L.get(j)).length() <= ind) return false; if (EXITS_HEAD.matcher(L.get(j)).find()) return true; }
        return false;
    }
    static boolean isGlobal(List<File> prog, String id, String lang) {
        Pattern re = assignRe(id);
        for (File F : prog) for (int i = 0; i < F.L.size(); i++) if (re.matcher(F.code(i, lang)).find() && Program.scopeOf(F, i + 1, lang).top) return true;
        return false;
    }
    static void callees(File HF, Fn fn, List<File> prog, String lang, double w, Map<String, Sbfl.Location> map, int depth) {
        if (depth <= 0 || w < 3) return;
        for (int i = fn.a; i <= fn.b; i++) for (String n : callsIn(Program.mask(HF.L.get(i - 1), lang), lang)) {
            Object[] h = Program.findFn(prog, n, lang); if (h == null || h[1] == fn) continue;
            File GF = (File) h[0]; Fn g = (Fn) h[1];
            for (int j = g.a; j <= g.b; j++) if (!Program.blank(GF.L.get(j - 1))) addW(map, GF.path, j, w);
            callees(GF, g, prog, lang, w * 0.7, map, depth - 1);
        }
    }
    private static final Pattern CALLS_SH = Js.re("(?:^|[;&|(]\\s*|\\$\\(\\s*|\\bthen\\s+|\\bdo\\s+|\\bif\\s+|!\\s+)([A-Za-z_][\\w-]*)"), CALLS = Js.re("\\b([A-Za-z_]\\w*)\\s*\\(");
    public static List<String> callsIn(String t, String lang) {
        List<String> out = new ArrayList<>(); Matcher m = ("bash".equals(lang) ? CALLS_SH : CALLS).matcher(t);
        while (m.find()) if (!Program.keyword(m.group(1), lang) && !out.contains(m.group(1))) out.add(m.group(1));
        return out;
    }
    public static Pattern assignRe(String id) {
        String i = Program.esc(id);
        return Js.re("(^|[^\\w$])" + i + "\\s*(\\[[^\\]]*\\]\\s*)?([-+*/%|&^]|<<|>>|\\?\\?|\\|\\||&&)?=(?!=)|(\\+\\+|--)\\s*" + i + "\\b|\\b" + i + "\\s*(\\+\\+|--)|\\b" + i
            + "\\s*:=|\\b" + i + "\\s*\\.\\s*(push|append|add|insert|set|extend|update|pop|push_back|emplace_back)\\s*\\(|(^|,\\s*)" + i + "\\s*,[^=]*=[^=]|\\b(let|const|var|local|my|mut|declare)\\s+(mut\\s+)?" + i + "\\b|\\(\\(\\s*" + i + "\\b");
    }
}
