package meridian.fixer.program;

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
import meridian.kernel.jscompat.Js;

/**
 * A program as the repair engine reads it, for twelve languages: its files as lines, comments and strings masked, the names in
 * a line, the functions and the scope that holds a line, and names close to a misspelt one. From Parallel's
 * meridian-repair.js (FAM, KEYWORDS, mask, idsIn, progOf, fileOf, FN_HEAD, functions, endOf, scopeOf, findFn, dist,
 * nearest, PRINT), the same results.
 */
public final class Program {
    /** one file: its path and lines */
    public static final class File {
        public final String path; public final List<String> L;
        public File(String path, List<String> lines) { this.path = path; this.L = java.util.Collections.unmodifiableList(new ArrayList<>(lines == null ? java.util.Collections.emptyList() : lines)); }
        List<Fn> fns;
        private String[] masked;
        /** a line with its texts and comments blanked, kept: the search for a failure asks for the same lines many times */
        public String code(int i, String lang) { if (masked == null) masked = new String[L.size()]; return masked[i] != null ? masked[i] : (masked[i] = mask(L.get(i), lang)); }
    }
    /** a function: name and its first and last line (1-based); top = the whole file as one scope */
    public static final class Fn {
        public final String name; public final int a, b; public final boolean top;
        public Fn(String name, int a, int b, boolean top) { this.name = name; this.a = a; this.b = b; this.top = top; }
    }

    public static final Map<String, String> FAM = new HashMap<>();
    static {
        String[] f = { "python", "py", "ruby", "rb", "lua", "lua", "bash", "sh", "c", "brace", "cpp", "brace", "javascript", "brace", "typescript", "brace", "go", "brace", "rust", "brace", "java", "brace", "kotlin", "brace" };
        for (int i = 0; i < f.length; i += 2) FAM.put(f[i], f[i + 1]);
    }
    /** Source language by file extension; an extension not listed is given back as it is (never guessed to be another language). */
    public static final Map<String, String> EXT_LANG = new HashMap<>();
    static {
        String[][] extensions = {
            {"py","python"}, {"js","javascript"}, {"mjs","javascript"}, {"cjs","javascript"}, {"ts","typescript"}, {"tsx","typescript"},
            {"c","c"}, {"h","c"}, {"cc","cpp"}, {"cpp","cpp"}, {"cxx","cpp"}, {"hpp","cpp"},
            {"sh","bash"}, {"bash","bash"}, {"go","go"}, {"rs","rust"}, {"lua","lua"}, {"rb","ruby"},
            {"java","java"}, {"kt","kotlin"}, {"kts","kotlin"}
        };
        for (String[] e : extensions) EXT_LANG.put(e[0], e[1]);
    }
    public static String languageOf(String path) {
        if (path == null) return "";
        String name = path.replace('\\', '/');
        int slash = name.lastIndexOf("/"); if (slash >= 0) name = name.substring(slash + 1);
        int dot = name.lastIndexOf("."); if (dot < 0 || dot == name.length() - 1) return "";
        String ext = name.substring(dot + 1).toLowerCase(java.util.Locale.ROOT);
        return EXT_LANG.getOrDefault(ext, ext);
    }

    public static final Set<String> KEYWORDS = new HashSet<>(Arrays.asList(("if else elif elsif elseif for while do done fi then end return break continue def class function func fn let const var local "
        + "int long char void double float unsigned signed static struct enum typedef include import from as in is not and or true false True False None nil null "
        + "undefined new delete this self super sizeof case switch default try catch except finally raise throw with yield pub mut use mod impl match loop "
        + "package go defer range map chan type interface select echo printf print puts require module begin unless until when then esac auto bool string std constructor "
        ).split("\\s+")));
    /** Java's and Kotlin's own keywords: keywords only in a Java or Kotlin program. In the other languages they are ordinary
     *  names (Python's open(), data, object), so the shared set above stays the old one and the repair answers stay the same */
    public static final Set<String> JVM_KEYWORDS = new HashSet<>(Arrays.asList(("public private protected final abstract native synchronized transient volatile strictfp extends implements record throws instanceof boolean byte short assert fun val object companion open override internal sealed data suspend inline reified lateinit by where out infix operator tailrec expect actual typealias").split("\\s+")));
    /** a keyword of this language (the shared set, plus Java's and Kotlin's own for those two) */
    public static boolean keyword(String name, String lang) { return KEYWORDS.contains(name) || ("java".equals(lang) || "kotlin".equals(lang)) && JVM_KEYWORDS.contains(name); }
    public static final Pattern PRINT = Js.re("\\b(print|printf|println|puts|echo|console\\.log|io\\.write|fmt\\.Print\\w*|cout|write|format|fprintf)\\b|print!|println!");

    /** a JavaScript regular expression's escape of a text (as the old esc) */
    public static String esc(String s) { return Js.replace(Js.re("[.*+?^${}()|[\\]\\\\\\/]"), s, "\\$&", true); }
    private static final Pattern INDENT = Pattern.compile("^[ \\t]*");
    public static String indentOf(String s) { Matcher m = INDENT.matcher(s); m.find(); return m.group(); }
    public static boolean blank(String s) { return s == null || Js.trim(s).isEmpty(); }
    public static int count(String s, char ch) { int n = 0; for (int i = 0; i < s.length(); i++) if (s.charAt(i) == ch) n++; return n; }

    private static final Pattern SH_HASH_PREV = Js.re("[\\w${]"), ANY = Js.re(".");
    /** in Rust a ' opens a character only when it closes right after one ('a', '\\n', a sign of two units); else it is a lifetime (<'a>, &'a str) */
    private static boolean rustChar(String s, int i) {
        return i + 1 < s.length() && s.charAt(i + 1) == '\\' || i + 2 < s.length() && s.charAt(i + 2) == '\'' || i + 3 < s.length() && Character.isHighSurrogate(s.charAt(i + 1)) && s.charAt(i + 3) == '\'';
    }
    /** string literals and comments blanked (same length); bash double-quoted text is kept (it holds code) */
    public static String mask(String line, String lang) {
        String f = FAM.get(lang); StringBuilder out = new StringBuilder(); Character q = null;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (q != null) {
                if ("sh".equals(f) && q == '"') {
                    if (c == '\\' && i + 1 < line.length()) { out.append(c).append(line.charAt(++i)); continue; }
                    if (c == q) { q = null; out.append(c); } else out.append(c);
                    continue;
                }
                if (c == '\\' && !("sh".equals(f) && q == '\'')) {
                    if (i + 1 < line.length()) { out.append("\u0001\u0001"); i++; }
                    else out.append('\u0001');
                    continue;
                }
                if (c == q) { q = null; out.append(c); } else out.append('\u0001');
                continue;
            }
            String prev = i > 0 ? String.valueOf(line.charAt(i - 1)) : "", next = i + 1 < line.length() ? String.valueOf(line.charAt(i + 1)) : "";
            if (c == '#' && ("py".equals(f) || "rb".equals(f) || "sh".equals(f)) && !("sh".equals(f) && SH_HASH_PREV.matcher(prev).find()) && !("sh".equals(f) && "{".equals(next))) { out.append(Js.replace(ANY, line.substring(i), " ", true)); break; }
            if (c == '/' && "/".equals(next) && "brace".equals(f)) { out.append(Js.replace(ANY, line.substring(i), " ", true)); break; }
            if (c == '-' && "-".equals(next) && "lua".equals(f)) { out.append(Js.replace(ANY, line.substring(i), " ", true)); break; }
            if (c == '"' || c == '`' && "brace".equals(f) || (c == '\'' && (!"rust".equals(lang) || rustChar(line, i)))) { q = c; out.append(c); continue; }
            out.append(c);
        }
        return out.toString();
    }

    private static final Pattern ID = Js.re("[A-Za-z_][A-Za-z0-9_]*");
    public static List<String> idsIn(String text) { return idsIn(text, ""); }
    /** the names in a text, this language's keywords left out */
    public static List<String> idsIn(String text, String lang) { List<String> o = new ArrayList<>(); for (String x : Js.all(ID, text)) if (!keyword(x, lang)) o.add(x); return o; }

    /** the files of a case: text, else broken */
    public static List<File> of(List<Map<String, Object>> files) {
        List<File> out = new ArrayList<>();
        for (Map<String, Object> f : files) {
            Object t = f.get("text") != null ? f.get("text") : f.get("broken") != null ? f.get("broken") : "";
            out.add(new File(Js.string(f.get("path")), new ArrayList<>(Arrays.asList(Js.string(t).split("\n", -1)))));
        }
        return out;
    }

    private static final Pattern DOT_SLASH = Js.re("^\\.\\/"), DIR = Js.re("^.*\\/");
    public static File fileOf(List<File> prog, Object p0) {
        String p = Js.replace(DOT_SLASH, p0 == null ? "" : Js.string(p0), "", false);
        for (File F : prog) if (F.path.equals(p)) return F;
        String base = Js.replace(DIR, p, "", false);
        for (File F : prog) if (Js.replace(DIR, F.path, "", false).equals(base)) return F;
        return null;
    }

    static final Map<String, Pattern> FN_HEAD = new HashMap<>();
    static {
        FN_HEAD.put("py", Js.re("^(\\s*)(?:async\\s+)?def\\s+(\\w+)"));
        FN_HEAD.put("rb", Js.re("^(\\s*)def\\s+(?:self\\.)?(\\w+[?!]?)"));
        FN_HEAD.put("lua", Js.re("^(\\s*)(?:local\\s+)?function\\s+(?:[\\w.:]*[.:])?(\\w+)\\s*\\(|^(\\s*)(?:local\\s+)?(\\w+)\\s*=\\s*function\\b"));
        FN_HEAD.put("sh", Js.re("^(\\s*)(?:function\\s+)?([A-Za-z_][\\w-]*)\\s*\\(\\s*\\)\\s*\\{?\\s*$|^(\\s*)function\\s+([A-Za-z_][\\w-]*)\\s*\\{?\\s*$"));
        FN_HEAD.put("brace", Js.re("^(\\s*)(?:export\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(\\w+)\\s*\\(|^(\\s*)(?:pub(?:\\([^)]*\\))?\\s+)?(?:async\\s+)?(?:unsafe\\s+)?fn\\s+(\\w+)|^(\\s*)func\\s+(?:\\([^)]*\\)\\s*)?(\\w+)\\s*[\\[(]|^()[A-Za-z_][\\w\\s\\*&:<>,]*?[\\s\\*&](\\w+)\\s*\\([^;]*\\)\\s*(?:const\\s*)?\\{?\\s*$|^(\\s+)(?:static\\s+|async\\s+)?(\\w+)\\s*\\([^;]*\\)\\s*\\{\\s*$|^(\\s*)(?:(?:public|private|protected|static|final|synchronized|abstract)\\s+)+[\\w<>\\[\\],.? ]*?\\s(\\w+)\\s*\\(|^(\\s*)(?:(?:public|private|internal|protected|override|suspend|inline|open)\\s+)*fun\\s+(?:<[^>]*>\\s*)?(?:[\\w.<>?]+\\.)?(\\w+)\\s*\\("));
    }

    /** the functions of a file (none for a script without any: callers use the whole file) */
    public static List<Fn> functions(File F, String lang) {
        if (F.fns != null) return F.fns;
        String fam = FAM.get(lang); if (fam == null) return java.util.Collections.emptyList(); Pattern re = FN_HEAD.get(fam); List<Fn> out = new ArrayList<>();
        for (int i = 0; i < F.L.size(); i++) {
            Matcher m = re.matcher(F.L.get(i)); if (!m.find()) continue;
            String name = null; for (int g = 2; g <= m.groupCount(); g += 2) if (m.group(g) != null && !m.group(g).isEmpty()) { name = m.group(g); break; }
            if (name == null || keyword(name, lang) && !"main".equals(name)) continue;
            int end = endOf(F.L, i, fam);
            if (end > i || "py".equals(fam)) out.add(new Fn(name, i + 1, end + 1, false));
        }
        return F.fns = out;
    }

    private static final Pattern END_KW = Js.re("^\\s*end\\b"), STRINGS = Js.re("\"(\\\\.|[^\"\\\\])*\"|'(\\\\.|[^'\\\\])*'|`[^`]*`"), SLASHES = Js.re("\\/\\/.*$"), HASH = Js.re("#.*$");
    /** index of the last line of the block that starts at index s */
    static int endOf(List<String> L, int s, String fam) {
        int ind = indentOf(L.get(s)).length(), i;
        if ("py".equals(fam)) { for (i = s + 1; i < L.size(); i++) if (!blank(L.get(i)) && indentOf(L.get(i)).length() <= ind) break; i--; while (i > s && blank(L.get(i))) i--; return i; }
        if ("rb".equals(fam) || "lua".equals(fam)) { for (i = s + 1; i < L.size(); i++) if (END_KW.matcher(L.get(i)).find() && indentOf(L.get(i)).length() == ind) return i; return s; }
        int depth = 0; boolean opened = false;
        for (i = s; i < L.size() && i < s + 2000; i++) {
            String t = Js.replace(SLASHES, Js.replace(STRINGS, L.get(i), "\"\"", true), "", false);
            if ("sh".equals(fam)) t = Js.replace(HASH, t, "", false);
            for (int c = 0; c < t.length(); c++) { if (t.charAt(c) == '{') { depth++; opened = true; } else if (t.charAt(c) == '}') depth--; }
            if (opened && depth <= 0) return i;
            if (!opened && i > s + 1) return s;
        }
        return s;
    }

    /** the innermost function holding line n, else the whole file as one scope */
    public static Fn scopeOf(File F, int n, String lang) {
        Fn best = null;
        for (Fn f : functions(F, lang)) if (f.a <= n && f.b >= n && (best == null || f.b - f.a < best.b - best.a)) best = f;
        return best != null ? best : new Fn("", 1, F.L.size(), true);
    }

    /** a function by name in the program: the file and the function, or null */
    public static Object[] findFn(List<File> prog, String name, String lang) {
        for (File F : prog) for (Fn f : functions(F, lang)) if (f.name.equals(name)) return new Object[] { F, f };
        return null;
    }

    /** Damerau-Levenshtein (optimal string alignment): a transposed pair costs 1, the usual typo */
    public static int dist(String a, String b) {
        if (a.equals(b)) return 0;
        int m = a.length(), n = b.length(); int[][] d = new int[m + 1][n + 1];
        for (int i = 0; i <= m; i++) d[i][0] = i;
        for (int j = 0; j <= n; j++) d[0][j] = j;
        for (int i = 1; i <= m; i++) for (int j = 1; j <= n; j++) {
            int c = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
            d[i][j] = Math.min(Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1), d[i - 1][j - 1] + c);
            if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
        return d[m][n];
    }

    /** the names closest to bad, at most k, within a distance that grows with its length (a prefix of each other: 1.5) */
    public static List<String> nearest(String bad, List<String> pool, int k) {
        int lim = Math.max(2, (int) Math.ceil(bad.length() / 3.0));
        Set<String> seen = new HashSet<>(); List<Object[]> out = new ArrayList<>();
        for (String p : pool) {
            if (p == null || p.isEmpty() || p.equals(bad) || !seen.add(p)) continue;
            double d = dist(bad.toLowerCase(java.util.Locale.ROOT), p.toLowerCase(java.util.Locale.ROOT));
            if (p.startsWith(bad) || bad.startsWith(p)) d = Math.min(d, 1.5);
            if (d <= lim) out.add(new Object[] { p, d });
        }
        out.sort((x, y) -> { double c = (Double) x[1] - (Double) y[1]; if (c != 0) return c < 0 ? -1 : 1; return ((String) x[0]).length() - ((String) y[0]).length(); });
        List<String> r = new ArrayList<>();
        for (int i = 0; i < Math.min(k == 0 ? 3 : k, out.size()); i++) r.add((String) out.get(i)[0]);
        return r;
    }

    /** the files back as path and text */
    public static List<Map<String, Object>> texts(List<File> prog) {
        List<Map<String, Object>> o = new ArrayList<>();
        for (File F : prog) { Map<String, Object> m = new LinkedHashMap<>(); m.put("path", F.path); m.put("text", String.join("\n", F.L)); o.add(m); }
        return o;
    }
}
