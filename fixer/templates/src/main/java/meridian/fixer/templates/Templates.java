package meridian.fixer.templates;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.localize.Localize;
import meridian.fixer.program.Program;
import meridian.fixer.program.Program.File;
import meridian.fixer.program.Program.Fn;
import meridian.fixer.sbfl.Sbfl;
import meridian.kernel.jscompat.Js;

/**
 * Template-based program repair (the TBar idea, Liu et al. 2019): fix patterns tried at the places the error points to,
 * cheapest and most likely first, no model needed. Tied to the error (high precision, first): a proven card's change
 * replayed, an unknown name to the nearest one, a missing module or header, a number written as text, a lost token by line
 * shape and indentation, a null default, a file not closed before it is read back, a type conversion, a name used once.
 * Then on the ranked lines: a sibling function's lines, operator swaps, an inverted condition, off-by-one, a wrong return,
 * swapped arguments, a conversion dropped, a widened integer; each weighed by the line's suspicion and what the patterns
 * learned (Priors). A change a Core lesson says failed before is never offered. From Parallel's meridian-repair.js
 * (the patterns, closers, diffHunks, change, changeKey, lessonKeys, replayPatterns, candidates), the same candidates in
 * the same order.
 */
public final class Templates {
    private Templates() { }

    public static final int MAX_CANDS = 400;

    /** one edit on one file: replace del lines at line with ins */
    public static final class Cand {
        public final String pattern, desc, file; public final int line, del; public final List<String> ins; public final double cost; double r, s;
        Cand(String pattern, String desc, String file, int line, int del, List<String> ins, double cost) { this.pattern = pattern; this.desc = desc; this.file = file; this.line = line; this.del = del; this.ins = ins; this.cost = cost == 0 ? 1 : cost; }
    }
    /** a candidate as the repair loop gets it: the whole changed program */
    public static final class Candidate {
        public final String file, desc, pattern; public final int line; public final List<Map<String, Object>> files;
        Candidate(Cand c, List<Map<String, Object>> files) { this.file = c.file; this.line = c.line; this.desc = c.desc; this.pattern = c.pattern; this.files = files; }
    }

    static Cand cand(String pattern, String desc, File F, int line, int del, List<String> ins, double cost) { return new Cand(pattern, desc, F.path, line, del, ins, cost); }
    static Cand replaceLine(String pattern, String desc, File F, int line, String text, double cost) {
        String cur = line - 1 >= 0 && line - 1 < F.L.size() ? F.L.get(line - 1) : null;
        return text.equals(cur) ? null : cand(pattern, desc, F, line, 1, Arrays.asList(text), cost);
    }
    static List<Map<String, Object>> applyEdit(List<File> prog, Cand c) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (File F : prog) {
            Map<String, Object> m = new LinkedHashMap<>(); m.put("path", F.path);
            if (!F.path.equals(c.file)) { m.put("text", String.join("\n", F.L)); out.add(m); continue; }
            List<String> L = new ArrayList<>(F.L); int at = Math.min(Math.max(c.line - 1, 0), L.size()), del = Math.max(0, Math.min(c.del, L.size() - at));
            for (int k = 0; k < del; k++) L.remove(at);
            L.addAll(at, c.ins);
            m.put("text", String.join("\n", L)); out.add(m);
        }
        return out;
    }
    static String shortText(String s) { s = Js.trim(s); return s.length() > 60 ? s.substring(0, 57) + "..." : s; }
    static String slice(String s, int a, int b) { a = Math.max(0, Math.min(a, s.length())); b = Math.max(0, Math.min(b, s.length())); return a >= b ? "" : s.substring(a, b); }
    static String slice(String s, int a) { return slice(s, a, s.length()); }
    static String substr(String s, int a, int len) { return slice(s, a, a + Math.max(0, len)); }
    static String trimEnd(String s) { return Js.replace(TRAIL, s, "", false); }
    private static final Pattern TRAIL = Js.re("\\s+$");

    /** the context of one candidates() call */
    static final class Ctx {
        String lang, text; List<File> prog; List<Sbfl.Location> ranked; ErrorFacts.Loc first; Map<String, File> byFile = new HashMap<>();
        File file(String p) { return byFile.get(p); }
        List<Sbfl.Location> top(int k) { List<Sbfl.Location> o = new ArrayList<>(); for (Sbfl.Location h : ranked) if (h.w > 1 && o.size() < k) o.add(h); return o; }
    }

    /* ---------- tied to the error ---------- */
    static List<Cand> namePatterns(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); List<String> sugg = ErrorFacts.suggestions(ctx.text);
        for (String bad : ErrorFacts.namesIn(ctx.text)) {
            List<String> pool = new ArrayList<>();
            for (File F : ctx.prog) for (String t : F.L) pool.addAll(Program.idsIn(Program.mask(t, ctx.lang), ctx.lang));
            List<String> b = ErrorFacts.BUILTINS.get(ctx.lang); if (b != null) pool.addAll(b);
            List<String> pick0 = new ArrayList<>(); for (String s : sugg) if (!s.equals(bad)) pick0.add(s);
            pick0.addAll(Program.nearest(bad, pool, 3));
            List<String> pick = new ArrayList<>(); for (String x : pick0) if (!pick.contains(x)) pick.add(x);
            pick = pick.subList(0, Math.min(4, pick.size()));
            Pattern re = Js.re("(^|[^\\w" + ("bash".equals(ctx.lang) ? "" : "$") + "])" + Program.esc(bad) + "(?![\\w$])");
            for (String good : pick) for (File F : ctx.prog) {
                List<String> L = new ArrayList<>(); List<Integer> ch = new ArrayList<>();
                for (int i = 0; i < F.L.size(); i++) { String t = Js.replace(re, F.L.get(i), "$1" + good, true); L.add(t); if (!t.equals(F.L.get(i))) ch.add(i); }
                if (ch.isEmpty()) continue;
                int a = ch.get(0), z = ch.get(ch.size() - 1);
                out.add(cand("undefined-name", "`" + bad + "` renamed to `" + good + "`", F, a + 1, z - a + 1, new ArrayList<>(L.subList(a, z + 1)), 0));
            }
        }
        return out;
    }

    private static final Pattern MIXED = Js.re("mismatched types string and untyped (int|float)|invalid operands? .*(string|str).*(int|untyped)", Js.I),
        CONCAT = Js.re("can only concatenate str|unsupported operand type\\(s\\) for \\+: '(int|str)' and '(str|int)'"), COMMENT = Js.re("^\\s*(#|\\/\\/)"),
        QUOTED_NUM = Js.re("([\"'])(-?\\d+(?:\\.\\d+)?)\\1(?=\\s*[-+*\\/%)\\],;]|\\s*$)"), JOINED_NUM = Js.re("((?:[\"'][^\"']*[\"']|\\])\\s*(?:\\[[^\\]]*\\])?\\s*\\+\\s*)(-?\\d+(?:\\.\\d+)?)(?![\\w.])"),
        HAS_JOIN = Js.re("[\"'][^\"']*[\"']\\s*\\+|\\+\\s*[\"']"), STR_JOIN = Js.re("([\"'][^\"']*[\"']\\s*\\+\\s*)(-?\\d+(?:\\.\\d+)?|[A-Za-z_]\\w*(?:\\[[^\\]]*\\])?)(?!\\s*\\()"), IS_STR = Js.re("^str$");
    static List<Cand> textNumberPatterns(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); String t = ctx.text; boolean py = "python".equals(ctx.lang);
        boolean mixed = MIXED.matcher(t).find(), concat = py && CONCAT.matcher(t).find();
        for (File F : ctx.prog) for (int i = 0; i < F.L.size(); i++) {
            String L = F.L.get(i);
            if (COMMENT.matcher(L).find()) continue;
            /* only a string of its own: '5' inside a longer text, or in a comment, is that text's */
            String qm = Program.mask(L, ctx.lang); Matcher qk = QUOTED_NUM.matcher(L); StringBuffer qb = new StringBuffer();
            while (qk.find()) { char mark = qk.group(1).charAt(0); qk.appendReplacement(qb, Matcher.quoteReplacement(qm.charAt(qk.start()) == mark && qm.charAt(qk.end() - 1) == mark ? qk.group(2) : qk.group())); }
            String q = qk.appendTail(qb).toString();
            if (!q.equals(L)) add(out, replaceLine("type", "a number written as text loses its quotes", F, i + 1, q, 0.8));
            if (mixed) { String g = Js.replace(JOINED_NUM, L, "$1\"$2\"", true); if (!g.equals(L)) add(out, replaceLine("type", "the number joined to a string becomes text", F, i + 1, g, 0.85)); }
            if (concat && HAS_JOIN.matcher(L).find()) {
                String w = Js.replace(STR_JOIN, L, m -> IS_STR.matcher(m.group(2)).find() ? m.group() : m.group(1) + "str(" + m.group(2) + ")", true);
                if (!w.equals(L)) add(out, replaceLine("type", "str() around the number joined to text", F, i + 1, w, 0.85));
            }
        }
        return out;
    }
    static void add(List<Cand> out, Cand c) { if (c != null) out.add(c); }

    private static final Map<String, String> JAVA_HOME = new LinkedHashMap<>();
    static {
        JAVA_HOME.put("java.util", "List ArrayList LinkedList Map HashMap TreeMap LinkedHashMap Set HashSet TreeSet LinkedHashSet Collection Collections Arrays Deque ArrayDeque Queue PriorityQueue Iterator Scanner Random Optional Objects Comparator StringJoiner UUID Locale");
        JAVA_HOME.put("java.util.function", "Function BiFunction Supplier Consumer Predicate UnaryOperator BinaryOperator");
        JAVA_HOME.put("java.util.stream", "Collectors Stream IntStream");
        JAVA_HOME.put("java.io", "File IOException BufferedReader InputStreamReader InputStream OutputStream PrintWriter FileReader FileWriter");
        JAVA_HOME.put("java.nio.file", "Files Path Paths");
        JAVA_HOME.put("java.math", "BigInteger BigDecimal");
        JAVA_HOME.put("java.time", "LocalDate LocalDateTime Instant Duration");
        JAVA_HOME.put("java.util.concurrent", "ExecutorService Executors ConcurrentHashMap TimeUnit CompletableFuture");
        JAVA_HOME.put("java.util.regex", "Pattern Matcher");
    }
    private static final Pattern JAVA_SYM = Js.re("([\\w\\/.-]+\\.java):\\d+: error: cannot find symbol[\\s\\S]{0,300}?symbol:\\s+(?:class|variable) (\\w+)"), PKG_LINE = Js.re("^\\s*package\\s");
    static List<Cand> javaImports(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); if (!"java".equals(ctx.lang)) return out;
        Map<String, List<String>> by = new LinkedHashMap<>(); Matcher m = JAVA_SYM.matcher(ctx.text);
        while (m.find()) for (Map.Entry<String, String> e : JAVA_HOME.entrySet()) {
            if ((" " + e.getValue() + " ").indexOf(" " + m.group(2) + " ") >= 0) {
                List<String> l = by.computeIfAbsent(m.group(1), k -> new ArrayList<>());
                String t = "import " + e.getKey() + "." + m.group(2) + ";";
                if (!l.contains(t)) l.add(t);
            }
        }
        for (Map.Entry<String, List<String>> e : by.entrySet()) {
            File F = Program.fileOf(ctx.prog, e.getKey()); if (F == null) continue;
            int at = 0; for (int i = 0; i < F.L.size(); i++) if (PKG_LINE.matcher(F.L.get(i)).find()) at = i + 1;
            out.add(cand("missing-import", "added " + String.join(" ", e.getValue()), F, at + 1, 0, new ArrayList<>(e.getValue()), 0.5));
        }
        return out;
    }

    private static final Pattern DIR = Js.re("^.*\\/"), EXT = Js.re("\\.\\w+$"), SEP = Js.re("(::|\\/)"), IMPORT_LINE = Js.re("\\b(import|include|require|require_relative|source|use|from|mod|load)\\b|^\\s*\\.");
    static List<Cand> importPatterns(Ctx ctx) {
        String bad = ErrorFacts.missingModule(ctx.text); if (bad == null) return new ArrayList<>();
        List<Cand> out = new ArrayList<>(); String base = Js.replace(DIR, bad, "", false);
        List<String> pool = new ArrayList<>(Arrays.asList(ErrorFacts.STD.getOrDefault(ctx.lang, "").split(" ", -1)));
        for (File F : ctx.prog) {
            String p = F.path, stem = Js.replace(EXT, p, "", false);
            pool.addAll(Arrays.asList(p, stem, "./" + p, "./" + stem, Js.replace(DIR, p, "", false), Js.replace(DIR, stem, "", false)));
        }
        for (String p : new ArrayList<>(pool)) { List<String> parts = Js.split(SEP, p); for (int k = 1; k < parts.size(); k += 2) pool.add(String.join("", parts.subList(0, k))); }
        List<String> names = new ArrayList<>(Program.nearest(bad, pool, 3)); if (!base.equals(bad)) names.addAll(Program.nearest(base, pool, 2));
        for (File F : ctx.prog) for (int i = 0; i < F.L.size(); i++) {
            String t = F.L.get(i); int at = t.indexOf(bad); String key = bad;
            if (at < 0 && !base.equals(bad)) { at = t.indexOf(base); key = base; }
            if (at < 0 || !IMPORT_LINE.matcher(Program.mask(t, ctx.lang)).find()) continue;   /* the word itself, not one in a text or a comment */
            for (String good : names) {
                if (good.equals(key)) continue;
                String g = key.equals(base) && good.indexOf("/") >= 0 && !base.equals(bad) ? Js.replace(DIR, good, "", false) : good;
                add(out, replaceLine("missing-import", "`" + key + "` changed to `" + g + "`", F, i + 1, t.substring(0, at) + g + t.substring(at + key.length()), 0));
            }
        }
        return out;
    }

    private static final Pattern EXPECTED_AT = Js.re("([\\w.\\/-]+):(\\d+):(\\d+):[^\\n]*?\\bexpected [`'\"]?([;:)\\]}])[`'\"]?"), EXPECTED_TS = Js.re("([\\w.\\/-]+)\\((\\d+),(\\d+)\\):[^\\n]*?'([;:)\\]}])' expected"),
        PY_HEAD = Js.re("^\\s*(def|class|if|elif|else|for|while|try|except|finally|with|async\\s+def)\\b"), COLON_END = Js.re(":\\s*$"), SH_IF = Js.re("^\\s*(if|elif)\\s"), THEN = Js.re("\\bthen\\b"),
        THEN_HEAD = Js.re("^\\s*then\\b"), SH_LOOP = Js.re("^\\s*(for|while|until)\\s"), DO = Js.re("\\bdo\\b"), DO_HEAD = Js.re("^\\s*do\\b"), ONE_LINER = Js.re("^\\s*(?:\\S.*;\\s*)?(if|elif|for|while|until)\\s[^;]*;"),
        IF_ELIF = Js.re("if|elif"), LUA_IF = Js.re("^\\s*(if|elseif)\\b"), LUA_LOOP = Js.re("^\\s*(for|while)\\b"), TERM = Js.re("(\\s*(?:[;{:]|\\)\\s*\\{|\\bthen|\\bdo)?\\s*)$"),
        SEMI_END = Js.re("[\\w)\\]\"'`]$"), COMMENT_LINE = Js.re("^\\s*(#|\\/\\/|\\*|\\/\\*)"), BLOCK_HEAD = Js.re("^\\s*(if|for|while|else|switch|do|fn|func|function|class|struct|enum|impl|pub)\\b.*[^;]$"), OPEN_END = Js.re("[{(,]$");
    private static final Pattern JAVAC_EXPECTED = Js.re("([\\w\\/.-]+\\.java):(\\d+): error: '([;)\\]}{(])' expected");
    static List<Cand> syntaxPatterns(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); String lang = ctx.lang, fam = Program.FAM.get(lang); ErrorFacts.Loc near = ctx.first;
        if ("java".equals(lang)) {
            Matcher je = JAVAC_EXPECTED.matcher(ctx.text);
            if (je.find()) {
                File JF = Program.fileOf(ctx.prog, je.group(1)); int jln = Integer.parseInt(je.group(2));
                if (JF != null && jln - 1 >= 0 && jln - 1 < JF.L.size()) {
                    String jt = Js.replace(TRAIL, JF.L.get(jln - 1), "", false);
                    push(out, cand("syntax", "added '" + je.group(3) + "' at the end of line " + jln, JF, jln, 1, Arrays.asList(jt + je.group(3)), 0), -1);
                }
            }
        }
        Matcher ex = EXPECTED_AT.matcher(ctx.text); boolean exf = ex.find();
        if (!exf) { ex = EXPECTED_TS.matcher(ctx.text); exf = ex.find(); }
        File EF = exf ? Program.fileOf(ctx.prog, ex.group(1)) : null;
        if (EF != null) {
            int l2 = Integer.parseInt(ex.group(2));
            if (l2 - 1 >= 0 && l2 - 1 < EF.L.size()) {
                String et = EF.L.get(l2 - 1); int col = (int) Math.min(et.length(), Math.max(0, Double.parseDouble(ex.group(3)) - 1));
                push(out, cand("syntax", "added '" + ex.group(4) + "' where the compiler expects it (line " + ex.group(2) + ")", EF, l2, 1, Arrays.asList(et.substring(0, col) + ex.group(4) + et.substring(col)), 0), -1);
                if (col >= trimEnd(et).length() - 1 && l2 > 1) { String pt = EF.L.get(l2 - 2); push(out, cand("syntax", "added '" + ex.group(4) + "' at the end of line " + (l2 - 1), EF, l2 - 1, 1, Arrays.asList(trimEnd(pt) + ex.group(4)), 0), -0.5); }
            }
        }
        for (File F : ctx.prog) {
            for (int i = 0; i < F.L.size(); i++) {
                String t = F.L.get(i), m = Program.mask(t, lang), body = trimEnd(m), raw = trimEnd(t);
                double r = near != null && near.file.equals(F.path) ? Math.abs(near.line - (i + 1)) : 50;
                if (Program.blank(t)) continue;
                int opens = Program.count(m, '(') - Program.count(m, ')'), sq = Program.count(m, '[') - Program.count(m, ']');
                String next = i + 1 < F.L.size() ? F.L.get(i + 1) : "";
                if ("py".equals(fam) && PY_HEAD.matcher(m).find() && !COLON_END.matcher(body).find() && opens <= 0) push(out, cand("syntax", "added ':' at the end of line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + ":"), 0), r);
                if ("sh".equals(fam) && SH_IF.matcher(m).find() && !THEN.matcher(m).find() && !THEN_HEAD.matcher(next).find()) push(out, cand("syntax", "added '; then' on line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + "; then"), 0), r);
                if ("sh".equals(fam) && SH_LOOP.matcher(m).find() && !DO.matcher(m).find() && !DO_HEAD.matcher(next).find()) push(out, cand("syntax", "added '; do' on line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + "; do"), 0), r);
                if ("sh".equals(fam)) {
                    Matcher ol = ONE_LINER.matcher(m);
                    if (ol.find()) {
                        String kw = IF_ELIF.matcher(ol.group(1)).find() ? "then" : "do"; int at = ol.group().length();
                        if (!Js.re("^\\s*" + kw + "\\b").matcher(m.substring(at)).find()) push(out, cand("syntax", "added '" + kw + "' after the header on line " + (i + 1), F, i + 1, 1, Arrays.asList(slice(raw, 0, at) + " " + kw + slice(raw, at)), 0), r + 0.1);
                    }
                }
                if ("lua".equals(fam) && LUA_IF.matcher(m).find() && !THEN.matcher(m).find()) push(out, cand("syntax", "added 'then' on line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + " then"), 0), r);
                if ("lua".equals(fam) && LUA_LOOP.matcher(m).find() && !DO.matcher(m).find()) push(out, cand("syntax", "added 'do' on line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + " do"), 0), r);
                int[] counts = { opens, sq }; String[] closer = { ")", "]" };
                for (int p = 0; p < 2; p++) {
                    if (counts[p] != 1 || r > 4) continue;
                    Matcher tm = TERM.matcher(body); int cut = body.length() - (tm.find() ? tm.group(1).length() : 0);
                    push(out, cand("syntax", "added '" + closer[p] + "' on line " + (i + 1), F, i + 1, 1, Arrays.asList(slice(raw, 0, cut) + closer[p] + slice(raw, cut)), 0), r);
                    if (cut != body.length()) push(out, cand("syntax", "added '" + closer[p] + "' at the end of line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + closer[p]), 0), r + 0.5);
                }
                if ("brace".equals(fam) && !"go".equals(lang) && r <= 2 && SEMI_END.matcher(body).find() && !COMMENT_LINE.matcher(t).find() && !BLOCK_HEAD.matcher(m).find() && !OPEN_END.matcher(body).find())
                    push(out, cand("syntax", "added ';' at the end of line " + (i + 1), F, i + 1, 1, Arrays.asList(raw + ";"), 0), r + 0.2);
            }
            for (Cand c : closers(F, lang)) push(out, c, 0.5);
        }
        out.sort((a, b) -> Double.compare(a.r, b.r) == 0 ? 0 : a.r - b.r < 0 ? -1 : 1);
        return out;
    }
    static void push(List<Cand> out, Cand c, double r) { if (c != null) { c.r = r; out.add(c); } }

    /* missing closers found by indentation */
    interface Block { int open(String m); boolean close(String m); boolean middle(String m); String text(String o); }
    private static final Pattern BR_CLOSE = Js.re("^\\s*\\}"), BR_MID = Js.re("^\\s*\\}?\\s*(else|catch|finally)\\b"),
        SH_OPEN = Js.re("\\b(if|case)\\b|\\bdo\\b|\\{\\s*$"), SH_SHUT = Js.re("\\b(fi|esac|done)\\b|^\\s*\\}"), SH_CLOSE = Js.re("^\\s*(fi|done|esac|\\})\\b"), SH_MID = Js.re("^\\s*(else|elif|then|do|;;|\\S+\\))"),
        IF = Js.re("\\bif\\b"), CASE = Js.re("\\bcase\\b"), BRACE_END = Js.re("\\{\\s*$"),
        LUA_OPEN = Js.re("\\b(function|if|do|repeat)\\b"), LUA_SHUT = Js.re("\\b(end|until)\\b"), LUA_CLOSE = Js.re("^\\s*(end|until)\\b"), LUA_MID = Js.re("^\\s*(else|elseif)\\b"),
        RB_OPEN = Js.re("^\\s*(def|class|module|if|unless|while|until|case|begin)\\b|\\bdo\\b(\\s*\\|[^|]*\\|)?\\s*$"), RB_SHUT = Js.re("\\bend\\b"), RB_CLOSE = Js.re("^\\s*end\\b"), RB_MID = Js.re("^\\s*(else|elsif|when|rescue|ensure|in)\\b"),
        SKIP_COMMENT = Js.re("^\\s*(#|\\/\\/|--|\\*)");
    static final Map<String, Block> BLOCK = new HashMap<>();
    static {
        BLOCK.put("brace", new Block() { public int open(String m) { return Program.count(m, '{') - Program.count(m, '}'); } public boolean close(String m) { return BR_CLOSE.matcher(m).find(); } public boolean middle(String m) { return BR_MID.matcher(m).find(); } public String text(String o) { return "}"; } });
        BLOCK.put("sh", new Block() { public int open(String m) { return Js.all(SH_OPEN, m).size() - Js.all(SH_SHUT, m).size(); } public boolean close(String m) { return SH_CLOSE.matcher(m).find(); } public boolean middle(String m) { return SH_MID.matcher(m).find(); }
            public String text(String o) { return IF.matcher(o).find() ? "fi" : CASE.matcher(o).find() ? "esac" : BRACE_END.matcher(o).find() ? "}" : "done"; } });
        BLOCK.put("lua", new Block() { public int open(String m) { return Js.all(LUA_OPEN, m).size() - Js.all(LUA_SHUT, m).size(); } public boolean close(String m) { return LUA_CLOSE.matcher(m).find(); } public boolean middle(String m) { return LUA_MID.matcher(m).find(); } public String text(String o) { return "end"; } });
        BLOCK.put("rb", new Block() { public int open(String m) { return Js.all(RB_OPEN, m).size() - Js.all(RB_SHUT, m).size(); } public boolean close(String m) { return RB_CLOSE.matcher(m).find(); } public boolean middle(String m) { return RB_MID.matcher(m).find(); } public String text(String o) { return "end"; } });
    }
    static List<Cand> closers(File F, String lang) {
        Block B = BLOCK.get(Program.FAM.get(lang)); List<Cand> out = new ArrayList<>(); if (B == null) return out;
        List<int[]> stack = new ArrayList<>(); List<String> srcs = new ArrayList<>(); List<String> L = F.L;
        for (int i = 0; i <= L.size() && out.size() < 2; i++) {
            String t = i < L.size() ? L.get(i) : ""; boolean eof = i == L.size();
            if (!eof && Program.blank(t)) continue;
            String m = Program.mask(t, lang); int ind = eof ? -1 : Program.indentOf(t).length();
            if (!eof && SKIP_COMMENT.matcher(t).find()) continue;
            while (!stack.isEmpty() && ind <= stack.get(stack.size() - 1)[0] && !((B.close(m) || B.middle(m)) && ind == stack.get(stack.size() - 1)[0])) {
                int[] top = stack.remove(stack.size() - 1); String src = srcs.remove(srcs.size() - 1);
                int at = i; while (at > 0 && Program.blank(L.get(at - 1))) at--;
                String text = Program.indentOf(L.get(top[1])) + B.text(src);
                out.add(cand("syntax", "added '" + Js.trim(text) + "' closing line " + (top[1] + 1), F, at + 1, 0, Arrays.asList(text), 1));
                if (out.size() >= 2) break;
            }
            if (eof) break;
            int net = B.open(m);
            if (B.middle(m) && BR_CLOSE.matcher(m).find() && "brace".equals(Program.FAM.get(lang))) net = 0;
            for (; net > 0; net--) { stack.add(new int[] { ind, i }); srcs.add(m); }
            for (; net < 0 && !stack.isEmpty(); net++) { stack.remove(stack.size() - 1); srcs.remove(srcs.size() - 1); }
        }
        return out;
    }

    private static final Pattern NULLISH = Js.re("NoneType|KeyError|undefined \\(reading|of undefined|of null|is undefined|unbound variable|nil value|for nil|undefined method .* for nil|Option::unwrap\\(\\)|on a `None`|nil pointer|null pointer|Segmentation fault|exit 139|SIGSEGV"),
        PY_GET = Js.re("\\.get\\(([^(),]+)\\)"), PY_KEY_LIST = Js.re("(\\w+)\\[([^\\[\\]]+)\\]\\.(append|add|extend)\\("), PY_KEY_READ = Js.re("(\\w+)\\[([^\\[\\]=]+)\\](?=\\s*[-+*\\/]|\\s*\\))"),
        JS_MAP = Js.re("(\\w+)\\.get\\(([^()]*(?:\\([^()]*\\))?[^()]*)\\)\\.(\\w+)"), GSH = Js.re("^(get|set|has)$"), JS_ARR = Js.re("(\\w+)\\[([^\\[\\]]+)\\]\\.(push|length)"), JS_READ = Js.re("(\\w+(?:\\.get\\([^()]*\\)|\\[[^\\[\\]]+\\]))(?=\\s*[-+*\\/])"),
        SH_ENTRY = Js.re("\\$\\{(\\w+)\\[([^\\]]+)\\]\\}"), SH_VAR = Js.re("\\$\\{(\\w+)\\}"), ENTRY_READ = Js.re("(\\w+\\[[^\\[\\]]+\\])(?=\\s*[-+*\\/])"), LUA_TABLE = Js.re("(\\w+)\\[([^\\[\\]]+)\\]\\["),
        RB_PUSH = Js.re("(\\w+)\\[([^\\[\\]]+)\\]\\s*<<"), UNWRAP = Js.re("\\.unwrap\\(\\)"), RS_GET = Js.re("\\.get\\(([^()]*)\\)\\.unwrap\\(\\)");
    static List<Cand> nullPatterns(Ctx ctx) {
        String t = ctx.text, lang = ctx.lang; List<Cand> out = new ArrayList<>();
        if (!NULLISH.matcher(t).find()) return out;
        for (Sbfl.Location h : ctx.top(6)) {
            File F = ctx.file(h.file); String s = F.L.get(h.line - 1); int i = h.line; String ind = Program.indentOf(s);
            java.util.function.BiConsumer<Pattern, String[]> rep = (re, td) -> { String x = Js.replace(re, s, td[0], false); if (!x.equals(s)) add(out, replaceLine("null-guard", td[1], F, i, x, 0)); };
            Matcher k;
            if ("python".equals(lang)) {
                rep.accept(PY_GET, new String[] { ".get($1, 0)", "default 0 for a missing key" });
                rep.accept(PY_GET, new String[] { ".get($1, [])", "default [] for a missing key" });
                if ((k = PY_KEY_LIST.matcher(s)).find()) out.add(cand("null-guard", "create the missing list first", F, i, 0, Arrays.asList(ind + k.group(1) + ".setdefault(" + k.group(2) + ", " + ("add".equals(k.group(3)) ? "set()" : "[]") + ")"), 0));
                rep.accept(PY_KEY_READ, new String[] { "$1.get($2, 0)", "missing key reads as 0" });
            } else if ("javascript".equals(lang) || "typescript".equals(lang)) {
                if ((k = JS_MAP.matcher(s)).find()) out.add(cand("null-guard", "create the missing Map entry first", F, i, 0, Arrays.asList(ind + "if (!" + k.group(1) + ".has(" + k.group(2) + ")) " + k.group(1) + ".set(" + k.group(2) + ", " + (GSH.matcher(k.group(3)).find() ? "new Map()" : "[]") + ");"), 0));
                if ((k = JS_ARR.matcher(s)).find()) out.add(cand("null-guard", "create the missing array first", F, i, 0, Arrays.asList(ind + "if (!" + k.group(1) + "[" + k.group(2) + "]) " + k.group(1) + "[" + k.group(2) + "] = [];"), 0));
                rep.accept(JS_READ, new String[] { "($1 || 0)", "missing value reads as 0" });
            } else if ("bash".equals(lang)) {
                rep.accept(SH_ENTRY, new String[] { "${$1[$2]:-0}", "unset entry reads as 0" });
                rep.accept(SH_VAR, new String[] { "${$1:-0}", "unset variable reads as 0" });
                rep.accept(SH_ENTRY, new String[] { "${$1[$2]:-}", "unset entry reads as empty" });
            } else if ("lua".equals(lang)) {
                rep.accept(ENTRY_READ, new String[] { "($1 or 0)", "missing entry reads as 0" });
                if ((k = LUA_TABLE.matcher(s)).find()) out.add(cand("null-guard", "create the missing table first", F, i, 0, Arrays.asList(ind + k.group(1) + "[" + k.group(2) + "] = " + k.group(1) + "[" + k.group(2) + "] or {}"), 0));
            } else if ("ruby".equals(lang)) {
                rep.accept(ENTRY_READ, new String[] { "($1 || 0)", "missing entry reads as 0" });
                rep.accept(RB_PUSH, new String[] { "($1[$2] ||= []) <<", "create the missing array first" });
            } else if ("rust".equals(lang)) {
                rep.accept(UNWRAP, new String[] { ".unwrap_or_default()", "a missing value becomes the default" });
                rep.accept(RS_GET, new String[] { ".get($1).copied().unwrap_or(0)", "a missing entry reads as 0" });
            }
        }
        return out;
    }

    static final Map<String, Object[]> OPENW = new HashMap<>();
    static {
        OPENW.put("python", new Object[] { Js.re("^\\s*(\\w+)\\s*=\\s*open\\(.*[\"'][wa]b?\\+?[\"']"), "{v}.close()" });
        OPENW.put("c", new Object[] { Js.re("\\bFILE\\s*\\*\\s*(\\w+)\\s*=\\s*fopen\\(.*\"[wa]b?\\+?\""), "fclose({v});" });
        OPENW.put("cpp", new Object[] { Js.re("\\b(?:std::)?ofstream\\s+(\\w+)|\\bFILE\\s*\\*\\s*(\\w+)\\s*=\\s*fopen\\(.*\"[wa]"), "{v}.close();" });
        OPENW.put("javascript", new Object[] { Js.re("\\b(?:const|let|var)\\s+(\\w+)\\s*=\\s*fs\\.openSync\\(.*[\"'][wa]"), "fs.closeSync({v});" });
        OPENW.put("ruby", new Object[] { Js.re("^\\s*(\\w+)\\s*=\\s*File\\.open\\(.*[\"'][wa]"), "{v}.close" });
        OPENW.put("lua", new Object[] { Js.re("\\blocal\\s+(\\w+)\\s*=\\s*(?:assert\\()?io\\.open\\(.*[\"'][wa]"), "{v}:close()" });
        OPENW.put("go", new Object[] { Js.re("^\\s*(\\w+),\\s*\\w+\\s*:?=\\s*os\\.(?:Create|OpenFile)\\("), "{v}.Close()" });
        OPENW.put("rust", new Object[] { Js.re("\\blet\\s+(?:mut\\s+)?(\\w+)\\s*=\\s*(?:std::fs::)?File::create\\("), "drop({v});" });
        OPENW.put("bash", new Object[] { Js.re("\\bexec\\s+(\\d+)>"), "exec {v}>&-" });
        OPENW.put("typescript", OPENW.get("javascript"));
    }
    private static final Pattern C_IF_NOT = Js.re("^\\s*if\\s*\\(\\s*!\\s*\\w+\\s*\\)");
    static List<Cand> closePatterns(Ctx ctx) {
        Object[] o = OPENW.get(ctx.lang); List<Cand> out = new ArrayList<>(); if (o == null) return out;
        for (File F : ctx.prog) lines: for (int i = 0; i < F.L.size(); i++) {
            String t = F.L.get(i); Matcher m = ((Pattern) o[0]).matcher(t); if (!m.find()) continue;
            String v = m.group(1) != null && !m.group(1).isEmpty() ? m.group(1) : m.groupCount() >= 2 ? m.group(2) : null;
            if (v == null) v = "undefined";
            Fn sc = Program.scopeOf(F, i + 1, ctx.lang); int last = i; String closeT = Js.replaceFirst((String) o[1], "{v}", v), e = Program.esc(v);
            Pattern closed = Js.re("\\b" + e + "\\s*(\\.|:)\\s*(close|Close|end)\\b|fclose\\(\\s*" + e + "\\s*\\)|closeSync\\(\\s*" + e + "\\b|drop\\(\\s*" + e + "\\s*\\)|exec\\s+" + e + ">&-");
            Pattern used = Js.re("(^|[^\\w])" + e + "(?![\\w])");
            for (int j = i + 1; j < sc.b; j++) { String lj = j < F.L.size() ? F.L.get(j) : "undefined"; if (closed.matcher(lj).find()) continue lines; if (used.matcher(lj).find()) last = j; }
            if ("c".equals(ctx.lang) && C_IF_NOT.matcher(last < F.L.size() ? F.L.get(last) : "").find() && last == i + 1) last = i + 1;
            String li = Program.indentOf(F.L.get(last));
            out.add(cand("close", "close `" + v + "` after its last write (line " + (last + 1) + ")", F, last + 2, 0, Arrays.asList((li.isEmpty() ? Program.indentOf(t) : li) + closeT), 0));
        }
        return out;
    }

    private static final Pattern TYPEISH = Js.re("[Tt]ype|incompatible|cannot convert|mismatched|expected .* found|can't multiply|can only concatenate|not assignable|no implicit conversion|unsupported operand"),
        WORD = Js.re("^\\w+$"), ADDR = Js.re("^&\\w+$"), DEREF = Js.re("^\\*\\w+$"), CONV = Js.re("^(?:int|str|float|Number|String|parseInt|tostring|tonumber)\\((.*)\\)$"), PY_MUL = Js.re("\\*\\s*([A-Za-z_]\\w*)\\b");
    static List<Cand> typePatterns(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); String lang = ctx.lang;
        if (!TYPEISH.matcher(ctx.text).find()) return out;
        for (Sbfl.Location h : ctx.top(3)) {
            File F = ctx.file(h.file); String s = F.L.get(h.line - 1), m = Program.mask(s, lang);
            for (int[] a : callArgs(m)) {
                String x = slice(s, a[0], a[0] + a[1]); List<String> alts = new ArrayList<>();
                if (WORD.matcher(x).find()) {
                    if ("brace".equals(Program.FAM.get(lang)) && !"javascript".equals(lang) && !"typescript".equals(lang) && !"go".equals(lang)) alts.add("&" + x);
                    if ("python".equals(lang)) { alts.add("int(" + x + ")"); alts.add("str(" + x + ")"); }
                    if ("javascript".equals(lang) || "typescript".equals(lang)) { alts.add("Number(" + x + ")"); alts.add("String(" + x + ")"); }
                    if ("ruby".equals(lang)) { alts.add(x + ".to_i"); alts.add(x + ".to_s"); }
                } else if (ADDR.matcher(x).find()) alts.add(x.substring(1));
                else if (DEREF.matcher(x).find()) alts.add(x.substring(1));
                Matcher un = CONV.matcher(x); if (un.find()) alts.add(un.group(1));
                for (String y : alts) add(out, replaceLine("type", "`" + x + "` changed to `" + y + "`", F, h.line, slice(s, 0, a[0]) + y + slice(s, a[0] + a[1]), 0));
            }
            Matcher pm = "python".equals(lang) ? PY_MUL.matcher(m) : null;
            if (pm != null && pm.find()) add(out, replaceLine("type", "`" + pm.group(1) + "` made an int", F, h.line, slice(s, 0, pm.start()) + "* int(" + pm.group(1) + ")" + slice(s, pm.start() + pm.group().length()), 0));
        }
        return out;
    }
    private static final Pattern CALL_OPEN = Js.re("\\b\\w+\\s*\\("), LEAD_WS = Js.re("^\\s+"), TRAIL_WS = Js.re("\\s+$");
    static List<int[]> callArgs(String m) {
        List<int[]> out = new ArrayList<>(); Matcher k = CALL_OPEN.matcher(m);
        while (k.find()) {
            int i = k.end(), depth = 0, start = i;
            for (; i < m.length(); i++) {
                char c = m.charAt(i);
                if (c == '(' || c == '[' || c == '{') depth++;
                else if (c == ')' || c == ']' || c == '}') { if (depth == 0) break; depth--; }
                if ((c == ',' && depth == 0) || i == m.length() - 1) { argPush(out, m, start, i); start = i + 1; }
            }
            argPush(out, m, start, i);
        }
        return out;
    }
    static void argPush(List<int[]> out, String m, int a, int b) {
        String s = slice(m, a, b); int l = s.length() - Js.replace(LEAD_WS, s, "", false).length(), r = s.length() - Js.replace(TRAIL_WS, s, "", false).length();
        if (b - a - l - r > 0) { for (int[] o : out) if (o[0] == a + l) return; out.add(new int[] { a + l, b - a - l - r }); }
    }

    /* ---------- generic mutations on ranked lines (TBar's fix templates) ---------- */
    static final Map<String, String[]> SWAP = new HashMap<>();
    static {
        String[][] sw = { { "<", ">=", "<=", ">" }, { "<=", ">", "<", ">=" }, { ">", "<=", ">=", "<" }, { ">=", "<", ">", "<=" }, { "==", "!=" }, { "!=", "==" }, { "===", "!==" }, { "!==", "===" },
            { "~=", "==" }, { "&&", "||" }, { "||", "&&" }, { "and", "or" }, { "or", "and" }, { "+", "-" }, { "-", "+" }, { "*", "/" }, { "/", "*" }, { "+=", "-=" }, { "-=", "+=" },
            { "-eq", "-ne" }, { "-ne", "-eq" }, { "-lt", "-ge", "-le", "-gt" }, { "-le", "-gt", "-lt", "-ge" }, { "-gt", "-le", "-ge", "-lt" }, { "-ge", "-lt", "-gt", "-le" }, { "=", "!=" } };
        for (String[] x : sw) SWAP.put(x[0], Arrays.copyOfRange(x, 1, x.length));
    }
    private static final Pattern OPS = Js.re(" (===|!==|==|!=|~=|<=|>=|&&|\\|\\||\\+=|-=|<|>|\\+|-|\\*|\\/|and|or|-eq|-ne|-lt|-le|-gt|-ge) "), SH_TEST_OP = Js.re("^-(eq|ne|lt|le|gt|ge)$"),
        SH_EQ = Js.re(" (!?=) "), BRACKET = Js.re("\\["), OPERANDS = Js.re("([\\w.\\[\\]]+) ([-\\/]) ([\\w.\\[\\]]+)"), DIGITS = Js.re("^\\d+$");
    private static final Pattern NO_CODE = Js.re("^\\s*(\\/\\*|\\*|#)"), TIGHT_OPS = Js.re("(?<=[\\w)\\]])(?<!\\d[eE])(===|!==|==|!=|<=|>=|&&|\\|\\||<|>|\\+|-|\\*)(?=[\\w(])");
    static List<Cand> operatorPatterns(File F, int n, String lang) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang); List<Cand> out = new ArrayList<>();
        Matcher k = OPS.matcher(m); int from = 0;
        while (from <= m.length() && k.find(from)) {
            String op = k.group(1); int at = k.start() + 1; from = k.end();
            if ("~=".equals(op) && !"lua".equals(lang)) continue;
            if (SH_TEST_OP.matcher(op).find() && !"bash".equals(lang)) continue;
            if (("and".equals(op) || "or".equals(op)) && !("python".equals(lang) || "lua".equals(lang) || "ruby".equals(lang))) continue;
            for (String to : SWAP.getOrDefault(op, new String[0])) add(out, replaceLine("operator", "`" + op + "` changed to `" + to + "`", F, n, slice(s, 0, at) + to + slice(s, at + op.length()), 0));
            from = k.end() - 1;
        }
        /* the same operators written without blanks: a<b, x+1, i-1. In a language with <T> a tight < or > may be a type. */
        if (!"bash".equals(lang) && !NO_CODE.matcher(s).find()) {
            Matcher t = TIGHT_OPS.matcher(m); boolean types = "cpp".equals(lang) || "rust".equals(lang) || "java".equals(lang) || "kotlin".equals(lang) || "typescript".equals(lang);
            while (t.find()) {
                String op = t.group(1); if (types && ("<".equals(op) || ">".equals(op))) continue;
                for (String to : SWAP.getOrDefault(op, new String[0])) add(out, replaceLine("operator", "`" + op + "` changed to `" + to + "`", F, n, slice(s, 0, t.start()) + to + slice(s, t.start() + op.length()), 0));
            }
        }
        if ("bash".equals(lang)) { Matcher b = SH_EQ.matcher(m); if (b.find() && BRACKET.matcher(m).find()) { String to = "=".equals(b.group(1)) ? "!=" : "="; add(out, replaceLine("operator", "`" + b.group(1) + "` changed to `" + to + "`", F, n, slice(s, 0, b.start() + 1) + to + slice(s, b.start() + 1 + b.group(1).length()), 0)); } }
        Matcher ow = OPERANDS.matcher(m);
        while (ow.find()) {
            if (DIGITS.matcher(ow.group(1)).find() && DIGITS.matcher(ow.group(3)).find()) continue;
            add(out, replaceLine("operator", "`" + ow.group() + "` changed to `" + ow.group(3) + " " + ow.group(2) + " " + ow.group(1) + "`", F, n, slice(s, 0, ow.start()) + ow.group(3) + " " + ow.group(2) + " " + ow.group(1) + slice(s, ow.start() + ow.group().length()), 1));
        }
        return out;
    }

    private static final Pattern BR_COND = Js.re("^(\\s*(?:\\}\\s*)?(?:else\\s+)?(?:if|while)\\s*)\\("), NEGATED = Js.re("^!\\s*\\(.*\\)$|^!\\w+$"), BANG = Js.re("^!\\s*"),
        GO_COND = Js.re("^(\\s*(?:\\}\\s*else\\s+)?(?:if|for)\\s+)(.+?)(\\s*\\{.*)$"), BANG0 = Js.re("^!"), BANG_PAREN = Js.re("^!\\(?|\\)$"),
        PY_COND = Js.re("^(\\s*(?:if|elif|while)\\s+)(.+)(:\\s*)$"), NOT0 = Js.re("^not\\s+"), NOT_PAREN = Js.re("^not\\s+\\(?|\\)$"),
        LUA_COND = Js.re("^(\\s*(?:if|elseif|while)\\s+)(.+?)(\\s+(?:then|do)\\b.*)$"), SH_COND = Js.re("^(\\s*(?:if|elif|while)\\s+)(.+?)(;\\s*(?:then|do)\\b.*)$"), BANG_SP = Js.re("^!\\s"),
        RB_COND = Js.re("^(\\s*)(if|unless|while|until)(\\s.*)$"), TERNARY = Js.re("\\?\\s*([\\w\"'.]+)\\s*:\\s*([\\w\"'.]+)"), PY_TERNARY = Js.re("(\\S+) if (.+?) else (\\S+)"),
        SH_TEST = Js.re("\\] (\\|\\||&&) "), SH_TEST_HEAD = Js.re("^\\s*\\[");
    static List<Cand> invertPatterns(File F, int n, String lang) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang), fam = Program.FAM.get(lang); List<Cand> out = new ArrayList<>(); Matcher k;
        java.util.function.BiConsumer<String, String> put = (t, d) -> add(out, replaceLine("invert", d, F, n, t, 0));
        if ("brace".equals(fam) && (k = BR_COND.matcher(m)).find()) {
            int a = k.group().length(), depth = 1, i = a;
            for (; i < m.length() && depth != 0; i++) { if (m.charAt(i) == '(') depth++; else if (m.charAt(i) == ')') depth--; }
            String cond = slice(s, a, i - 1);
            put.accept(slice(s, 0, a) + (NEGATED.matcher(Js.trim(cond)).find() ? Js.replace(BANG, Js.trim(cond), "", false) : "!(" + cond + ")") + slice(s, i - 1), "condition inverted");
        } else if (("go".equals(lang) || "rust".equals(lang)) && (k = GO_COND.matcher(s)).find()) {
            put.accept(k.group(1) + (BANG0.matcher(k.group(2)).find() ? Js.replace(BANG_PAREN, k.group(2), "", true) : "!(" + k.group(2) + ")") + k.group(3), "condition inverted");
        } else if ("py".equals(fam) && (k = PY_COND.matcher(s)).find()) {
            put.accept(k.group(1) + (NOT0.matcher(k.group(2)).find() ? Js.replace(NOT_PAREN, k.group(2), "", true) : "not (" + k.group(2) + ")") + k.group(3), "condition inverted");
        } else if ("lua".equals(fam) && (k = LUA_COND.matcher(s)).find()) {
            put.accept(k.group(1) + (NOT0.matcher(k.group(2)).find() ? Js.replace(NOT_PAREN, k.group(2), "", true) : "not (" + k.group(2) + ")") + k.group(3), "condition inverted");
        } else if ("sh".equals(fam) && (k = SH_COND.matcher(s)).find()) {
            put.accept(k.group(1) + (BANG_SP.matcher(k.group(2)).find() ? slice(k.group(2), 2) : "! " + k.group(2)) + k.group(3), "condition inverted");
        } else if ("rb".equals(fam) && (k = RB_COND.matcher(s)).find()) {
            Map<String, String> flip = new HashMap<>(); flip.put("if", "unless"); flip.put("unless", "if"); flip.put("while", "until"); flip.put("until", "while");
            put.accept(k.group(1) + flip.get(k.group(2)) + k.group(3), "condition inverted");
        }
        if ((k = TERNARY.matcher(m)).find()) {
            String k0 = k.group(); int ix = k.start();
            put.accept(slice(s, 0, ix) + "? " + substr(s, ix + k0.indexOf(k.group(2), k0.indexOf(":")), k.group(2).length()) + " : " + substr(s, ix + k0.indexOf(k.group(1)), k.group(1).length()) + slice(s, ix + k0.length()), "ternary branches swapped");
        }
        if ("py".equals(fam) && (k = PY_TERNARY.matcher(m)).find()) {
            String k0 = k.group(); int ix = k.start();
            put.accept(slice(s, 0, ix) + substr(s, ix + k0.lastIndexOf(k.group(3)), k.group(3).length()) + " if " + substr(s, ix + k.group(1).length() + 4, k.group(2).length()) + " else " + substr(s, ix, k.group(1).length()) + slice(s, ix + k0.length()), "conditional branches swapped");
        }
        if ("sh".equals(fam) && (k = SH_TEST.matcher(m)).find() && SH_TEST_HEAD.matcher(m).find()) put.accept(slice(s, 0, k.start() + 2) + ("||".equals(k.group(1)) ? "&&" : "||") + slice(s, k.start() + 4), "test outcome inverted");
        return out;
    }

    private static final Pattern PLUS_ONE = Js.re(" ([+-]) 1(?![\\w.])"), INDEX_ID = Js.re("\\[([A-Za-z_]\\w*)\\]"), LITERAL = Js.re("(^|[^\\w.$#])(\\d+)(?![\\w.])");
    private static final Pattern END_LEN = Js.re("\\[(len\\([\\w.]+\\)|[\\w.]+\\.(?:length|size\\(\\)|len\\(\\)|length\\(\\)))\\]"),
        PY_RANGE = Js.re("\\brange\\((?:[^(),]+,\\s*)?([A-Za-z_][\\w.]*|len\\([\\w.]+\\))\\)");
    static List<Cand> offByOnePatterns(File F, int n, String lang) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang); List<Cand> out = new ArrayList<>(); Matcher k;
        k = PLUS_ONE.matcher(m); while (k.find()) add(out, replaceLine("off-by-one", "`" + k.group(1) + " 1` removed", F, n, slice(s, 0, k.start()) + slice(s, k.start() + 4), 0));
        k = END_LEN.matcher(m);
        while (k.find()) add(out, replaceLine("off-by-one", "the last one is at `" + k.group(1) + " - 1`", F, n, slice(s, 0, k.start() + 1) + substr(s, k.start() + 1, k.group(1).length()) + " - 1" + slice(s, k.start() + 1 + k.group(1).length()), 0.6));
        if ("python".equals(lang)) {
            k = PY_RANGE.matcher(m);
            while (k.find()) { int re = k.end() - 1;
                add(out, replaceLine("off-by-one", "range includes `" + k.group(1) + "`", F, n, slice(s, 0, re) + " + 1" + slice(s, re), 0.9));
                add(out, replaceLine("off-by-one", "range stops one sooner", F, n, slice(s, 0, re) + " - 1" + slice(s, re), 1.2)); }
        }
        k = INDEX_ID.matcher(m);
        while (k.find()) { String id = k.group(1); int at = k.start() + 1;
            add(out, replaceLine("off-by-one", "index `" + id + "` + 1", F, n, slice(s, 0, at) + id + " + 1" + slice(s, at + id.length()), 1.1));
            add(out, replaceLine("off-by-one", "index `" + id + "` - 1", F, n, slice(s, 0, at) + id + " - 1" + slice(s, at + id.length()), 1.2)); }
        k = LITERAL.matcher(m);
        while (k.find()) {
            double v = Double.parseDouble(k.group(2)); int p = k.start() + k.group(1).length();
            if (v > 100000 || Program.PRINT.matcher(s).find() && v > 1) continue;
            add(out, replaceLine("off-by-one", "`" + Js.string(v) + "` changed to `" + Js.string(v + 1) + "`", F, n, slice(s, 0, p) + Js.string(v + 1) + slice(s, p + k.group(2).length()), 1.3));
            if (v > 0) add(out, replaceLine("off-by-one", "`" + Js.string(v) + "` changed to `" + Js.string(v - 1) + "`", F, n, slice(s, 0, p) + Js.string(v - 1) + slice(s, p + k.group(2).length()), 1.3));
        }
        return out;
    }

    private static final Pattern RET_CONST = Js.re("^(\\s*return\\s+)(true|false|True|False|0|1)\\b"), RET_NAME = Js.re("^(\\s*return\\s+)([A-Za-z_]\\w*)\\s*;?\\s*$"), CONSTANT = Js.re("^[A-Z_]+$"),
        LOOP_VAR = Js.re("\\bfor\\s*\\(+\\s*(?:let\\s+|var\\s+|int\\s+|size_t\\s+|auto\\s+|long\\s+)?(\\w+)\\s*=|\\bfor\\s+(\\w+)(?:\\s*,\\s*\\w+)?\\s+(?:in|:=)\\b|\\bfor\\s+(?:mut\\s+)?(\\w+)\\s+in\\b"), CONST_INDEX = Js.re("\\[(0|1)\\]");
    static List<Cand> returnPatterns(File F, int n, String lang, Fn scope) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang); List<Cand> out = new ArrayList<>(); Matcher k;
        Map<String, String> flip = new HashMap<>(); String[] fl = { "true", "false", "false", "true", "True", "False", "False", "True", "0", "1", "1", "0" }; for (int i = 0; i < fl.length; i += 2) flip.put(fl[i], fl[i + 1]);
        if ((k = RET_CONST.matcher(m)).find()) add(out, replaceLine("return", "returns " + flip.get(k.group(2)) + " instead of " + k.group(2), F, n, slice(s, 0, k.group(1).length()) + flip.get(k.group(2)) + slice(s, k.group().length()), 0));
        List<String> locals = new ArrayList<>();
        for (int i = scope.a; i <= scope.b; i++) for (String x : Program.idsIn(Program.mask(i - 1 < F.L.size() ? F.L.get(i - 1) : "", lang), lang)) if (!locals.contains(x)) locals.add(x);
        if ((k = RET_NAME.matcher(m)).find()) {
            String v = k.group(2), head = k.group(1); List<Object[]> c = new ArrayList<>();
            for (String x : locals) if (!x.equals(v) && !CONSTANT.matcher(x).find()) c.add(new Object[] { x, (double) Program.dist(x, v) / Math.max(x.length(), v.length()) });
            c.sort((a, b) -> { double d = (Double) a[1] - (Double) b[1]; return d == 0 ? 0 : d < 0 ? -1 : 1; });
            for (Object[] o : c.subList(0, Math.min(2, c.size()))) add(out, replaceLine("return", "returns `" + o[0] + "` instead of `" + v + "`", F, n, slice(s, 0, head.length()) + o[0] + slice(s, head.length() + v.length()), 0));
        }
        List<String> loops = new ArrayList<>();
        for (int i = scope.a; i <= n; i++) { Matcher lv = LOOP_VAR.matcher(i - 1 < F.L.size() ? F.L.get(i - 1) : ""); if (lv.find()) { String nm = lv.group(1) != null && !lv.group(1).isEmpty() ? lv.group(1) : lv.group(2) != null && !lv.group(2).isEmpty() ? lv.group(2) : lv.group(3); if (!loops.contains(nm)) loops.add(nm); } }
        k = CONST_INDEX.matcher(m);
        while (k.find()) for (String lv2 : loops) add(out, replaceLine("return", "index `" + k.group(1) + "` changed to `" + lv2 + "`", F, n, slice(s, 0, k.start() + 1) + lv2 + slice(s, k.start() + 2), 1.2));
        return out;
    }

    private static final Pattern CALL_NAME = Js.re("(?<!\\w)([A-Za-z_][\\w.]*)\\s*\\("), LEAD = Js.re("^\\s*");
    static List<Cand> argsPatterns(File F, int n, String lang, Fn scope) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang); List<Cand> out = new ArrayList<>(); Matcher k = CALL_NAME.matcher(m);
        while (k.find()) {
            String name = k.group(1); int open = k.end() - 1;
            if (Program.keyword(name, lang) || Program.PRINT.matcher(name).find()) continue;
            int depth = 0, i = open; List<Integer> cut = new ArrayList<>(); cut.add(open);
            for (; i < m.length(); i++) {
                char ch = m.charAt(i);
                if (ch == '(' || ch == '[' || ch == '{') depth++;
                else if (ch == ')' || ch == ']' || ch == '}') { if (--depth == 0) break; }
                else if (ch == ',' && depth == 1) cut.add(i);
            }
            if (i >= m.length() || cut.size() < 2 || cut.size() > 3) continue;
            cut.add(i);
            List<String> args = new ArrayList<>(); for (int j = 0; j + 1 < cut.size(); j++) args.add(slice(s, cut.get(j) + 1, cut.get(j + 1)));
            String[] parts = name.split("\\.", -1);
            boolean self = scope != null && !scope.name.isEmpty() && (name.equals(scope.name) || parts[parts.length - 1].equals(scope.name));
            for (int a = 0; a < args.size(); a++) for (int b = a + 1; b < args.size(); b++) {
                if (Js.trim(args.get(a)).equals(Js.trim(args.get(b)))) continue;
                List<String> sw = new ArrayList<>(args);
                sw.set(a, lead(args.get(a)) + Js.trim(args.get(b))); sw.set(b, lead(args.get(b)) + Js.trim(args.get(a)));
                add(out, replaceLine("args", "`" + name + "(...)`: arguments " + (a + 1) + " and " + (b + 1) + " swapped", F, n, slice(s, 0, open + 1) + String.join(",", sw) + slice(s, i), self ? 0.8 : 1.2));
            }
        }
        return out;
    }
    static String lead(String x) { Matcher m = LEAD.matcher(x); m.find(); return m.group(); }

    private static final Pattern TWIN_TEXT = Js.re("'(?:str|bytes)' object has no attribute 'read'"),
        TWIN_FILE = Js.re("must be str, bytes or bytearray, not \\w*(?:IO|Reader)\\w*"),
        TWIN_KEY = Js.re("\\bKeyError\\b"),
        TWIN_LOAD = Js.re("\\b(json|pickle|marshal|tomllib|toml)\\.load\\("),
        TWIN_LOADS = Js.re("\\b(json|pickle|marshal|tomllib|toml)\\.loads\\("),
        TWIN_STMT_SR = Js.re("^\\s*[\\w.]+\\.(?:sort|reverse)\\(.*\\)\\s*$"),
        TWIN_SORT = Js.re("([A-Za-z_][\\w.]*)\\.sort\\("),
        TWIN_CLOSE_P = Js.re("^\\s*\\)"),
        TWIN_REV = Js.re("([A-Za-z_][\\w.]*)\\.reverse\\(\\)"),
        TWIN_JS_SORT = Js.re("\\.sort\\(\\)"),
        TWIN_DICT_KEY = Js.re("([A-Za-z_][\\w.]*)\\[((?:\"[^\"]*\"|'[^']*'|[A-Za-z_]\\w*))\\](?!\\s*(?:[-+*\\/%|&^]|\\/\\/|\\*\\*)?=(?!=))");
    static List<Cand> twinPatterns(Ctx ctx) {
        List<Cand> out = new ArrayList<>(); String t = ctx.text;
        boolean py = "python".equals(ctx.lang), js = "javascript".equals(ctx.lang) || "typescript".equals(ctx.lang);
        if (!py && !js) return out;
        boolean asText = TWIN_TEXT.matcher(t).find(), asFile = TWIN_FILE.matcher(t).find(), key = TWIN_KEY.matcher(t).find();
        for (File F : ctx.prog) for (int i = 0; i < F.L.size(); i++) {
            String L = F.L.get(i), m = Program.mask(L, ctx.lang); Matcher k;
            if (py && asText) add(out, replaceLine("type", "`load` reads a file; a text goes to `loads`", F, i + 1, Js.replace(TWIN_LOAD, L, "$1.loads(", true), 0.4));
            if (py && asFile) add(out, replaceLine("type", "`loads` reads a text; a file goes to `load`", F, i + 1, Js.replace(TWIN_LOADS, L, "$1.load(", true), 0.4));
            if (py && !TWIN_STMT_SR.matcher(m).find()) {
                if ((k = TWIN_SORT.matcher(m)).find()) add(out, replaceLine("return", "`" + k.group(1) + ".sort()` gives None; `sorted` gives the list", F, i + 1, slice(L, 0, k.start()) + "sorted(" + k.group(1) + (TWIN_CLOSE_P.matcher(slice(m, k.end())).find() ? "" : ", ") + slice(L, k.end()), 0.5));
                if ((k = TWIN_REV.matcher(m)).find()) add(out, replaceLine("return", "`" + k.group(1) + ".reverse()` gives None; `reversed` gives the list", F, i + 1, slice(L, 0, k.start()) + "list(reversed(" + k.group(1) + "))" + slice(L, k.end()), 0.5));
            }
            if (js && TWIN_JS_SORT.matcher(m).find()) add(out, replaceLine("args", "numbers are sorted as numbers", F, i + 1, Js.replace(TWIN_JS_SORT, L, ".sort((a, b) => a - b)", false), 0.9));
            if (py && key) {
                k = TWIN_DICT_KEY.matcher(L);
                while (k.find()) add(out, replaceLine("null-guard", "`" + k.group(1) + ".get(" + k.group(2) + ")` for a key that may not be there", F, i + 1, slice(L, 0, k.start()) + k.group(1) + ".get(" + k.group(2) + ")" + slice(L, k.end()), 0.9));
            }
        }
        return out;
    }

    private static final Pattern CONVERSION = Js.re("\\b(String|Number|parseInt|parseFloat|str|int|float|tostring|tonumber|Integer|Float)\\(([^()]*)\\)");
    static List<Cand> unwrapPatterns(File F, int n, String lang) {
        String s = F.L.get(n - 1), m = Program.mask(s, lang); List<Cand> out = new ArrayList<>(); Matcher k = CONVERSION.matcher(m);
        while (k.find()) add(out, replaceLine("type", "`" + k.group(1) + "(...)` removed", F, n, slice(s, 0, k.start()) + substr(s, k.start() + k.group(1).length() + 1, k.group(2).length()) + slice(s, k.start() + k.group().length()), 0));
        return out;
    }

    static List<Cand> lonePatterns(Ctx ctx) {
        Map<String, Integer> cnt = new LinkedHashMap<>(); Map<String, Object[]> where = new HashMap<>(); List<Cand> out = new ArrayList<>();
        for (File F : ctx.prog) for (int i = 0; i < F.L.size(); i++) for (String x : Program.idsIn(Program.mask(F.L.get(i), ctx.lang), ctx.lang)) { cnt.merge(x, 1, Integer::sum); where.put(x, new Object[] { F, i }); }
        List<String> many = new ArrayList<>(); for (String x : cnt.keySet()) if (cnt.get(x) >= 2 && x.length() >= 3) many.add(x);
        for (String x : cnt.keySet()) {
            if (cnt.get(x) != 1 || x.length() < 4) continue;
            List<String> near = new ArrayList<>(); for (String y : many) if (Math.abs(y.length() - x.length()) <= 1 && Program.dist(x, y) == 1) near.add(y);
            if (near.size() != 1) continue;
            File WF = (File) where.get(x)[0]; int wi = (Integer) where.get(x)[1]; String t = WF.L.get(wi);
            add(out, replaceLine("undefined-name", "`" + x + "` (used once) renamed to `" + near.get(0) + "`", WF, wi + 1, Js.replace(Js.re("(^|[^\\w" + ("bash".equals(ctx.lang) ? "" : "$") + "])" + Program.esc(x) + "(?![\\w$])"), t, "$1" + near.get(0), false), 0));
        }
        return new ArrayList<>(out.subList(0, Math.min(4, out.size())));
    }

    static final Map<String, Object[][]> WIDEN = new HashMap<>();
    static {
        Object[][] c = { { Js.re("\\bunsigned int\\b|\\bunsigned\\b(?! long)"), "unsigned long long" }, { Js.re("\\bint\\b(?! main)"), "long long" }, { Js.re("\\blong\\b(?! long)"), "long long" } };
        WIDEN.put("c", c); WIDEN.put("cpp", c);
        WIDEN.put("go", new Object[][] { { Js.re("\\bint32\\b"), "int64" }, { Js.re("\\bint\\b"), "int64" }, { Js.re("\\buint32\\b"), "uint64" } });
        WIDEN.put("rust", new Object[][] { { Js.re("\\bi32\\b"), "i64" }, { Js.re("\\bu32\\b"), "u64" }, { Js.re("\\busize\\b"), "u64" } });
    }
    static List<Cand> widenPatterns(File F, int n, String lang) {
        String s = F.L.get(n - 1); List<Cand> out = new ArrayList<>();
        for (Object[] p : WIDEN.getOrDefault(lang, new Object[0][])) add(out, replaceLine("widen", "integer type widened", F, n, Js.replace((Pattern) p[0], s, (String) p[1], false), 1.5));
        return out;
    }

    private static final Pattern NUMS = Js.re("\\d+"), UNDERSCORE = Js.re("_");
    static List<Cand> donorPatterns(Ctx ctx, File F, Fn fn) {
        List<Cand> out = new ArrayList<>();
        if (fn == null || fn.top || !UNDERSCORE.matcher(fn.name).find()) return out;
        String stem = fn.name.substring(0, fn.name.lastIndexOf("_")), suf = fn.name.substring(fn.name.lastIndexOf("_"));
        List<String> mine = new ArrayList<>(F.L.subList(fn.a - 1, Math.min(fn.b, F.L.size())));
        List<Object[]> sibs = new ArrayList<>();
        for (File G : ctx.prog) for (Fn g : Program.functions(G, ctx.lang)) if (g != fn && g.name.lastIndexOf("_") > 0 && g.name.substring(0, g.name.lastIndexOf("_")).equals(stem)) sibs.add(new Object[] { G, g });
        for (Object[] sb : sibs.subList(0, Math.min(3, sibs.size()))) {
            File G = (File) sb[0]; Fn g = (Fn) sb[1];
            String gsuf = g.name.substring(g.name.lastIndexOf("_")); List<String> theirs = new ArrayList<>(G.L.subList(g.a - 1, Math.min(g.b, G.L.size())));
            List<String> A = new ArrayList<>(), B = new ArrayList<>(); for (String t : mine) A.add(norm(t, suf)); for (String t : theirs) B.add(norm(t, gsuf));
            List<int[]> hunks = diffHunks(A, B); if (hunks.isEmpty() || hunks.size() > 3) continue;
            Pattern gre = Js.re(Program.esc(gsuf) + "\\b");
            for (int[] h : hunks) {
                List<String> ins = new ArrayList<>();
                for (int j = 0; j < h[3] - h[2]; j++) {
                    String u = Js.replace(gre, theirs.get(h[2] + j), suf, true), tgt = h[0] + j < mine.size() ? mine.get(h[0] + j) : null;
                    if (tgt != null) { List<String> na = Js.all(NUMS, tgt), nb = Js.all(NUMS, u); if (na.size() == nb.size()) { int[] q = { 0 }; u = Js.replace(NUMS, u, mm -> na.get(q[0]++), true); } }
                    ins.add(u);
                }
                Cand c = cand("donor", "lines " + (fn.a + h[0]) + (h[1] - h[0] > 1 ? "-" + (fn.a + h[1] - 1) : "") + " taken from " + g.name, F, fn.a + h[0], h[1] - h[0], ins, 0.9);
                boolean differs = h[1] - h[0] != ins.size();
                for (int j = 0; j < ins.size() && !differs; j++) if (!ins.get(j).equals(h[0] + j < mine.size() ? mine.get(h[0] + j) : null)) differs = true;
                if (differs) out.add(c);
            }
        }
        return out;
    }
    static String norm(String t, String sf) { return Js.trim(Js.replace(NUMS, Js.replace(Js.re(Program.esc(sf) + "\\b"), t, "\u0002", true), "#", true)); }

    /** the hunks where A and B differ: [a, b, c, d] = A[a..b) replaced by B[c..d) (LCS; none over 250000 cells) */
    public static List<int[]> diffHunks(List<String> A, List<String> B) {
        int n = A.size(), m = B.size(); List<int[]> out = new ArrayList<>();
        if ((long) n * m > 250000) return out;
        int[][] d = new int[n + 1][m + 1];
        for (int i = n - 1; i >= 0; i--) for (int j = m - 1; j >= 0; j--) d[i][j] = A.get(i).equals(B.get(j)) ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
        int[] cur = null; int i = 0, j = 0;
        while (i < n || j < m) {
            if (i < n && j < m && A.get(i).equals(B.get(j))) { if (cur != null) { out.add(cur); cur = null; } i++; j++; continue; }
            if (cur == null) cur = new int[] { i, i, j, j };
            if (j < m && (i >= n || d[i][j + 1] >= d[i + 1][j])) { j++; cur[3] = j; } else { i++; cur[1] = i; }
        }
        if (cur != null) out.add(cur);
        return out;
    }

    /* ---------- one change, in one form for templates, models, cards and lessons ---------- */
    /** the changed region of the first file that changed: { file, line, lines: [a, b], wrong, fixed }, or null */
    public static Map<String, Object> change(List<Map<String, Object>> before, List<Map<String, Object>> after) {
        Map<String, String> byPath = new HashMap<>(); if (after != null) for (Map<String, Object> f : after) byPath.put(Js.string(f.get("path")), Js.string(f.get("text")));
        if (before == null) return null;
        for (Map<String, Object> f : before) {
            String path = Js.string(f.get("path"));
            String t = f.get("text") != null ? Js.string(f.get("text")) : truthy(f.get("broken")) ? Js.string(f.get("broken")) : "";
            List<String> a = Arrays.asList(t.split("\n", -1)), b = Arrays.asList((byPath.containsKey(path) ? byPath.get(path) : t).split("\n", -1));
            int s = 0; while (s < a.size() && s < b.size() && a.get(s).equals(b.get(s))) s++;
            if (s == a.size() && s == b.size()) continue;
            int ea = a.size() - 1, eb = b.size() - 1; while (ea >= s && eb >= s && a.get(ea).equals(b.get(eb))) { ea--; eb--; }
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("file", path); o.put("line", (double) (s + 1)); o.put("lines", Arrays.asList((Object) (double) (s + 1), (double) Math.max(s + 1, ea + 1)));
            List<String> w = a.subList(s, Math.max(s, ea + 1)), x = b.subList(s, Math.max(s, eb + 1));
            o.put("wrong", String.join("\n", w.subList(0, Math.min(200, w.size())))); o.put("fixed", String.join("\n", x.subList(0, Math.min(200, x.size()))));
            return o;
        }
        return null;
    }
    private static final Pattern LEAD_INDENT = Pattern.compile("^[ \\t]*"), RUNS = Js.re("\\s+");
    /** one change as a key: spacing inside a line and blank lines do not count ("" when nothing that counts changed) */
    public static String changeKey(String wrong, String fixed) { String w = keyNorm(wrong), f = keyNorm(fixed); return w.equals(f) ? "" : w + "\u0001" + f; }
    static String keyNorm(String t) {
        List<String> out = new ArrayList<>();
        for (String l : t.split("\n", -1)) { Matcher m = LEAD_INDENT.matcher(l); m.find(); String tr = Js.trim(l); String v = tr.isEmpty() ? "" : m.group() + Js.replace(RUNS, tr, " ", true); if (!v.isEmpty()) out.add(v); }
        return String.join("\n", out);
    }
    @SuppressWarnings("unchecked")
    public static Set<String> lessonKeys(List<Object> lessons, String lang) {
        Set<String> out = new HashSet<>();
        if (lessons != null) for (Object o : lessons) {
            if (!(o instanceof Map)) continue; Map<String, Object> l = (Map<String, Object>) o;
            if ("lesson".equals(l.get("kind")) && lang.equals(l.get("lang")) && l.get("tried") != null) { String k = truthy(l.get("wrong")) ? changeKey(Js.string(l.get("wrong")), Js.string(l.get("tried"))) : "";   /* lines only put in do not say where: they block nothing */ if (!k.isEmpty()) out.add(k); }
        }
        return out;
    }

    /* ---------- a proven card's change replayed on a line of the same shape ---------- */
    private static final Pattern NUMBERS = Js.re("\\d+(\\.\\d+)?"), TOKS = Js.re("\\w+|\\s+|[^\\s\\w]+");
    static String shapeLine(String t) { return Js.trim(Js.replace(RUNS, Js.replace(NUMBERS, t, "#", true), " ", true)); }
    static List<String> toks(String t) { return Js.all(TOKS, t); }
    @SuppressWarnings("unchecked")
    static List<Cand> replayPatterns(Ctx ctx, List<Object> cards) {
        List<Cand> out = new ArrayList<>(); if (cards == null) return out;
        for (Object c0 : cards) {
            if (!(c0 instanceof Map)) continue; Map<String, Object> card = (Map<String, Object>) c0;
            if (!ctx.lang.equals(card.get("lang")) || card.get("wrong") == null || card.get("fixed") == null) continue;
            String[] w = Js.string(card.get("wrong")).split("\n", -1), f = Js.string(card.get("fixed")).split("\n", -1);
            if (w.length != f.length || w.length > 6) continue;
            for (int k = 0; k < w.length; k++) {
                String wl = w[k], fl = f[k]; if (wl.equals(fl) || Js.trim(wl).isEmpty()) continue;
                List<String> tw = toks(wl), tf = toks(fl); int a = 0, z = 0;
                while (a < tw.size() && a < tf.size() && tw.get(a).equals(tf.get(a))) a++;
                while (z < tw.size() - a && z < tf.size() - a && tw.get(tw.size() - 1 - z).equals(tf.get(tf.size() - 1 - z))) z++;
                String key = shapeLine(wl);
                for (File F : ctx.prog) for (int i = 0; i < F.L.size(); i++) {
                    String L = F.L.get(i);
                    if (!shapeLine(L).equals(key)) continue;
                    List<String> tl = toks(Js.trim(L)); String lead = Program.indentOf(L);
                    List<String> tw2 = toks(Js.trim(wl)); if (tl.size() != tw2.size()) continue;
                    int a2 = a - (tw.size() - tw2.size()); if (a2 < 0) continue;
                    StringBuilder text = new StringBuilder(lead);
                    for (String x : tl.subList(0, Math.min(a2, tl.size()))) text.append(x);
                    if (a < tf.size() - z) for (String x : tf.subList(a, tf.size() - z)) text.append(x);
                    for (String x : tl.subList(Math.max(0, tl.size() - z), tl.size())) text.append(x);
                    add(out, replaceLine("replay", "the change of card " + (truthy(card.get("id")) ? Js.string(card.get("id")) : "?") + " (" + shortText(wl) + " -> " + shortText(fl) + ")", F, i + 1, text.toString(), 0.5));
                }
            }
        }
        return out;
    }

    private static final Pattern TURNED = Pattern.compile("\\bfor !\\(|\\bwhile ! ?(?:\\(|(?:IFS=\\S* )?read\\b)"), TURNED_BEFORE = Pattern.compile("\\bfor !\\(|\\bwhile !"), READS = Pattern.compile("range|read|scanf|getline|cin|Scan|each| in "),
        READ_LOOP = Pattern.compile("\\bwhile\\b.*(?:readLine|scanf|fgets|getline|\\bcin\\b|\\bread\\b|\\.Scan\\()"), TEXT_MINUS = Pattern.compile("[\"'`)] - |- [\"'`]"), TEXT_PLUS = Pattern.compile("[\"'`] \\+ |\\+ [\"'`]"), QUOTED_MINUS = Pattern.compile("[\"'`] - |- [\"'`]"),
        CUT_TYPE = Pattern.compile("[(,]\\s*(?:const )?[\\w:.]+>+[&*\\s,)]");
    /** changes that can only fail, so no run is spent on them: a loop that reads turned round, a minus beside a text, a name cut out of the middle of a type (the same rule as the page's, meridian-repair.js senseless) */
    private static boolean senseless(Cand c, File F, List<Map<String, Object>> files) {
        if (F == null || c.pattern == null) return false; String text = null; for (Map<String, Object> f : files) if (c.file.equals(f.get("path"))) text = Js.string(f.get("text")); if (text == null) return false;
        String[] now = text.split("\n", -1); int n = c.line - 1; String a = n >= 0 && n < F.L.size() ? F.L.get(n) : "", b = n >= 0 && n < now.length ? now[n] : "";
        if (TURNED.matcher(b).find() && !TURNED_BEFORE.matcher(a).find() && READS.matcher(a).find()) return true;
        if (READ_LOOP.matcher(a).find() && (c.pattern.startsWith("operator") || c.pattern.startsWith("invert"))) return true;
        if (TEXT_MINUS.matcher(b).find() && TEXT_PLUS.matcher(a).find() && a.replace('+', '-').equals(b.replace('+', '-')) && QUOTED_MINUS.matcher(b).results().count() > QUOTED_MINUS.matcher(a).results().count()) return true;
        return c.pattern.startsWith("args") && CUT_TYPE.matcher(b).find() && !CUT_TYPE.matcher(a).find();
    }

    /* ---------- candidates ---------- */
    private static final Pattern BUILD = Js.re("build"), CLOSE_HINT = Js.re("\\b(0 rows|empty|EOF|no such file)", Js.I), HEADER_LINE = Js.re("^\\s*(#include|import |from |require|use |package |source )");
    /**
     * The candidates for a case, cheapest and most likely first, each as the whole changed program (at most 400, each
     * program once). caseLike: lang, files [{path, text|broken}], expect, cards, lessons, coverage.
     */
    @SuppressWarnings("unchecked")
    public static List<Candidate> candidates(Map<String, Object> caseLike, Map<String, Object> error, Priors priors) {
        String lang = Js.string(caseLike.get("lang"));
        List<Map<String, Object>> files = new ArrayList<>(); for (Object o : (List<Object>) caseLike.getOrDefault("files", new ArrayList<Object>())) files.add((Map<String, Object>) o);
        List<File> prog = Program.of(files);
        String text = ErrorFacts.text(error);
        Set<String> failed = lessonKeys(caseLike.get("lessons") instanceof List ? (List<Object>) caseLike.get("lessons") : null, lang);
        List<Candidate> res = new ArrayList<>();
        if (!Program.FAM.containsKey(lang) || prog.isEmpty()) return res;
        Ctx ctx = new Ctx(); ctx.lang = lang; ctx.prog = prog; ctx.text = text;
        ctx.ranked = Localize.localize(lang, caseLike.get("expect"), error, prog, caseLike.get("coverage") instanceof Map ? (Map<String, Object>) caseLike.get("coverage") : null);
        for (File F : prog) ctx.byFile.put(F.path, F);
        List<ErrorFacts.Loc> ls = ErrorFacts.locations(text, prog); ctx.first = ls.isEmpty() ? null : ls.get(0);
        List<Cand> tier0 = new ArrayList<>(replayPatterns(ctx, caseLike.get("cards") instanceof List ? (List<Object>) caseLike.get("cards") : null));
        tier0.addAll(javaImports(ctx)); tier0.addAll(namePatterns(ctx)); tier0.addAll(importPatterns(ctx)); tier0.addAll(textNumberPatterns(ctx));
        if (ErrorFacts.isSyntax(text) || (error != null && BUILD.matcher(truthy(error.get("phase")) ? Js.string(error.get("phase")) : "").find())) tier0.addAll(syntaxPatterns(ctx));
        tier0.addAll(twinPatterns(ctx)); tier0.addAll(nullPatterns(ctx)); tier0.addAll(typePatterns(ctx)); tier0.addAll(lonePatterns(ctx));
        if (ErrorFacts.isDiff(error) || CLOSE_HINT.matcher(text).find()) tier0.addAll(closePatterns(ctx));
        List<Cand> gen = new ArrayList<>(); Set<String> doneFn = new HashSet<>(); String cls = ErrorFacts.errClass(error);
        for (Sbfl.Location h : ctx.ranked.subList(0, Math.min(160, ctx.ranked.size()))) {
            File F = ctx.byFile.get(h.file); Fn sc = Program.scopeOf(F, h.line, lang); double w = h.w;
            if (!sc.top && doneFn.add(F.path + sc.a)) for (Cand c : donorPatterns(ctx, F, sc)) { c.s = w * 1.3 / c.cost; gen.add(c); }
            if (HEADER_LINE.matcher(F.L.get(h.line - 1)).find()) continue;
            List<Cand> line = new ArrayList<>();
            Object[][] groups = { { operatorPatterns(F, h.line, lang), 1.0 }, { invertPatterns(F, h.line, lang), 0.9 }, { offByOnePatterns(F, h.line, lang), 0.8 },
                { returnPatterns(F, h.line, lang, sc), 0.7 }, { argsPatterns(F, h.line, lang, sc), 0.85 }, { unwrapPatterns(F, h.line, lang), 0.95 }, { widenPatterns(F, h.line, lang), 0.4 } };
            for (Object[] g : groups) for (Cand c : (List<Cand>) g[0]) { c.s = w * (Double) g[1] / c.cost; line.add(c); }
            for (Cand c : line) c.s *= priors.learnedWeight(lang, cls, c.pattern);
            line.sort((a, b) -> b.s - a.s == 0 ? 0 : b.s - a.s < 0 ? -1 : 1);
            for (int k = 0; k < line.size(); k++) { Cand c = line.get(k); c.s = c.s / (1 + 0.35 * k); gen.add(c); }
        }
        gen.sort((a, b) -> b.s - a.s == 0 ? 0 : b.s - a.s < 0 ? -1 : 1);
        Set<String> seen = new HashSet<>(); List<Cand> all = new ArrayList<>(tier0); all.addAll(gen);
        for (Cand c : all) {
            if (c == null || res.size() >= MAX_CANDS) continue;
            File F = ctx.byFile.get(c.file);
            if (F != null) {
                List<String> was = new ArrayList<>(); for (int k = c.line - 1; k < c.line - 1 + c.del; k++) if (k >= 0 && k < F.L.size()) was.add(F.L.get(k));
                if (failed.contains(changeKey(String.join("\n", was), String.join("\n", c.ins)))) continue;
            }
            List<Map<String, Object>> fs = applyEdit(prog, c);
            if (senseless(c, F, fs)) continue;
            StringBuilder key = new StringBuilder(); for (int k = 0; k < fs.size(); k++) { if (k > 0) key.append('\u0000'); key.append(fs.get(k).get("text")); }
            if (!seen.add(key.toString())) continue;
            res.add(new Candidate(c, fs));
        }
        return res;
    }

    static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Number && (((Number) v).doubleValue() == 0 || Double.isNaN(((Number) v).doubleValue()))); }
}
