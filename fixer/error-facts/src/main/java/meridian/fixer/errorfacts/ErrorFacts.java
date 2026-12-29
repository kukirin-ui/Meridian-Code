package meridian.fixer.errorfacts;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.program.Program;
import meridian.kernel.jscompat.Js;

/**
 * What an error text says, for the repair engine, in twelve programming languages: the file:line places it names (in the order a
 * reader meets them; Python's traceback reversed, its failing frame is last), the unknown names, the compiler's own
 * suggestions, a missing module, whether it is a syntax error, its class, and for a wrong output the lines that differ.
 * From Parallel's meridian-repair.js (LOC, locations, NAME_RX, namesIn, suggestions, MOD_RX, missingModule, STD,
 * BUILTINS, isSyntax, isDiff, errClass, differing), the same results.
 */
public final class ErrorFacts {
    private ErrorFacts() { }

    /** a place in the program an error names */
    public static final class Loc { public final String file; public final int line, at; Loc(String f, int l, int a) { file = f; line = l; at = a; } }

    static final Pattern[] LOC = {
        Js.re("File \"([^\"]+)\", line (\\d+)"), Js.re("-->\\s*([^\\s:]+):(\\d+):\\d+"), Js.re("([\\w.\\/-]+\\.(?:ts|tsx))\\((\\d+),\\d+\\)"),
        Js.re("([\\w.\\/-]+\\.(?:sh|bash)): line (\\d+)"), Js.re("(?:Build|Settings) file '([^'\\n]+)' line: (\\d+)"), Js.re("Invalid (package\\.json):[^\\n]*?\\(line (\\d+) column"), Js.re("(?:^|[\\s(\\[])((?:\\.{0,2}\\/)?[\\w.\\/-]+\\.[A-Za-z0-9_+-]+):(\\d+)", Js.M)
    };
    private static final Pattern TRACEBACK = Js.re("Traceback \\(most recent call last\\)");
    public static List<Loc> locations(String text, List<Program.File> prog) {
        List<Loc> out = new ArrayList<>(); Set<String> seen = new HashSet<>();
        for (Pattern re : LOC) {
            Matcher m = re.matcher(text);
            while (m.find()) {
                Program.File F = Program.fileOf(prog, m.group(1)); double n = Double.parseDouble(m.group(2));
                if (F == null || !(n >= 1) || n > F.L.size() + 1) continue;
                int ln = (int) Math.min(n, F.L.size());
                if (!seen.add(F.path + ":" + ln)) {   /* a warning and an error about the same line: the error counts */
                    for (int i = 0; i < out.size(); i++) { Loc o = out.get(i); if (o.file.equals(F.path) && o.line == ln && warned(text, o.at) && !warned(text, m.start())) out.set(i, new Loc(F.path, ln, m.start())); }
                    continue;
                }
                out.add(new Loc(F.path, ln, m.start()));
            }
        }
        out.sort((a, b) -> a.at - b.at);
        if (TRACEBACK.matcher(text).find()) java.util.Collections.reverse(out);
        /* a compiler prints its warnings first; what stopped it is the error, so a warning's place comes after every error's */
        else if (ERROR.matcher(text).find()) out.sort((a, b) -> Boolean.compare(warned(text, a.at), warned(text, b.at)));
        return out;
    }
    private static final Pattern ERROR = Js.re("(?:^|: )(?:fatal )?error(?:\\[\\w+\\])?:", Js.M);
    /** the place at this point of the text belongs to a warning: its own line says so, or (rustc) the line above the arrow */
    static boolean warned(String text, int at) {
        while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++;
        int a = text.lastIndexOf('\n', Math.max(0, at - 1)) + 1, e = text.indexOf('\n', at);
        String line = text.substring(a, e < 0 ? text.length() : e);
        if (line.contains("-->")) { int b = a < 2 ? 0 : text.lastIndexOf('\n', a - 2) + 1; line = text.substring(b, Math.max(b, a - 1)); return line.startsWith("warning"); }
        return line.contains(": warning:");
    }
    /** compilers in a UTF-8 terminal write \u2018name\u2019 (gcc), the patterns here say 'name' */
    static String plain(String text) { return text.indexOf('\u2018') < 0 && text.indexOf('\u2019') < 0 ? text : text.replace('\u2018', '\'').replace('\u2019', '\''); }

    static final Pattern[] NAME_RX = {
        Js.re("undefined reference to [`'](\\w+)'"), Js.re("no field `(\\w+)`"), Js.re("(?:undeclared crate or module|unlinked crate|undeclared type) `(\\w+)`"),
        Js.re("Could not find method (\\w+)\\("), Js.re("unknown property '(\\w+)'"), Js.re("Task '(\\w+)' not found"),
        Js.re("name '(\\w+)' is not defined"), Js.re("undeclared (?:function|identifier) '(\\w+)'"), Js.re("'(\\w+)' was not declared"), Js.re("implicit declaration of function '(\\w+)'"),
        Js.re("\\b(\\w+) is not defined"), Js.re("\\b(?:[\\w.]+\\.)?(\\w+) is not a function"), Js.re("(?:^|: )([\\w-]+): command not found", Js.M), Js.re("undefined: (\\w+)"),
        Js.re("cannot find (?:function|value|type|macro|struct|trait)(?: `[\\w:]*::)? `?(\\w+)`"), Js.re("no method named `(\\w+)`"), Js.re("has no attribute '(\\w+)'"),
        Js.re("undefined (?:local variable or )?method [`'](\\w+[?!]?)'"), Js.re("\\((?:global|field|method|upvalue|local) '(\\w+)'\\)"), Js.re("Cannot find name '(\\w+)'"),
        Js.re("unknown type name '(\\w+)'"), Js.re("no member named '(\\w+)'"), Js.re("Property '(\\w+)' does not exist"), Js.re("uninitialized constant (\\w+)"), Js.re("identifier \"(\\w+)\" is undefined"), Js.re("symbol:\\s*(?:class|variable|method|package)\\s+([A-Za-z_$][\\w$]*)"), Js.re("[Uu]nresolved reference:?\\s+([A-Za-z_$][\\w$]*)"), Js.re("\\b([A-Za-z_]\\w*): unbound variable"), Js.re("['‘](\\w+)['’] undeclared")
    };
    public static List<String> namesIn(String given) {
        String text = plain(given);
        List<String> out = new ArrayList<>();
        List<String> more = new ArrayList<>();   /* the first name of each kind comes first; the compiler often names several more */
        for (Pattern re : NAME_RX) {
            Matcher m = re.matcher(text); boolean first = true;
            while (m.find()) { String n = m.group(1); if (!Program.KEYWORDS.contains(n)) (first ? out : more).add(n); first = false; }
        }
        out.addAll(more); return new ArrayList<>(new java.util.LinkedHashSet<>(out));
    }

    private static final Pattern SUGG = Js.re("[Dd]id you mean:? ['`‘]?(\\w+)['`’]?|similar name exists: `(\\w+)`|Did you mean\\?\\s+(\\w+)");
    /** what the compiler itself suggests */
    public static List<String> suggestions(String given) {
        String text = plain(given);
        List<String> out = new ArrayList<>(); Matcher m = SUGG.matcher(text);
        while (m.find()) { String s = m.group(1) != null && !m.group(1).isEmpty() ? m.group(1) : m.group(2) != null && !m.group(2).isEmpty() ? m.group(2) : m.group(3); if (s != null && !s.isEmpty() && !out.contains(s)) out.add(s); }
        return out;
    }

    static final Pattern[] MOD_RX = {
        Js.re("No module named '([\\w.]+)'"), Js.re("'([\\w.\\/+-]+)' file not found"), Js.re("fatal error: ([\\w.\\/+-]+): No such file or directory"), Js.re("Cannot find module '([^']+)'"),
        Js.re("line \\d+: ([^:\\n]+): No such file or directory"), Js.re("module '([\\w.\\/]+)' not found"), Js.re("cannot load such file -- ([\\w.\\/]+)"),
        Js.re("package ([\\w.\\/]+) is not in (?:GOROOT|std)"), Js.re("cannot find package \"([^\"]+)\""), Js.re("unresolved import `([\\w:]+)`"), Js.re("file not found for module `(\\w+)`"), Js.re("package ([\\w.]+) does not exist"), Js.re("Unresolved reference: ([A-Za-z_][\\w.]*)")
    };
    public static String missingModule(String given) { String text = plain(given); for (Pattern re : MOD_RX) { Matcher m = re.matcher(text); if (m.find()) return m.group(1); } return null; }

    public static final Map<String, String> STD = new HashMap<>();
    public static final Map<String, List<String>> BUILTINS = new HashMap<>();
    static {
        STD.put("python", "sys os re math json collections itertools functools string io random heapq bisect typing dataclasses copy operator statistics struct array textwrap fractions decimal");
        STD.put("c", "stdio.h stdlib.h string.h math.h stdint.h stdbool.h ctype.h limits.h assert.h stddef.h errno.h inttypes.h");
        STD.put("cpp", "iostream vector string map unordered_map set unordered_set algorithm sstream fstream cstdio cstdlib cstring cmath cstdint memory numeric functional iomanip utility array deque queue stack tuple optional climits cassert string.h stdio.h");
        STD.put("javascript", "fs fs/promises path os util assert crypto events child_process readline stream zlib url buffer");
        STD.put("go", "fmt os strings sort strconv math bufio errors bytes unicode io");
        STD.put("rust", "std::collections::HashMap std::collections::HashSet std::collections::BTreeMap std::collections::VecDeque std::fs std::io std::fmt std::fs::File std::io::Write std::io::Read std::io::BufRead std::io::BufReader");
        STD.put("lua", "string table math io os"); STD.put("ruby", "set json stringio");
        STD.put("typescript", STD.get("javascript"));
        STD.put("java", "java.lang java.util java.io java.nio java.net java.time java.math java.text java.security java.sql java.util.concurrent javax.crypto javax.net");
        STD.put("kotlin", "kotlin kotlin.collections kotlin.io kotlin.ranges kotlin.sequences kotlin.text kotlin.math kotlin.coroutines kotlin.jvm java.lang java.util java.io java.nio");
        BUILTINS.put("javascript", Arrays.asList("toUpperCase toLowerCase slice substring split join reverse replace replaceAll includes indexOf trim padStart padEnd repeat charAt charCodeAt startsWith endsWith map filter reduce forEach push pop shift unshift sort concat toFixed parseInt parseFloat length log".split(" ")));
        BUILTINS.put("python", Arrays.asList("upper lower strip split join replace append extend insert pop remove sort reverse items keys values get startswith endswith find count format isdigit isalpha range len print sum min max sorted enumerate".split(" ")));
        BUILTINS.put("go", Arrays.asList("Println Printf Sprintf Itoa Atoi ToUpper ToLower Split Join Contains Repeat TrimSpace len append".split(" ")));
        BUILTINS.put("typescript", BUILTINS.get("javascript"));
        BUILTINS.put("java", Arrays.asList("toString equals hashCode getClass clone notify notifyAll wait length size isEmpty contains add remove put get set stream map filter reduce forEach collect close read write".split(" ")));
        BUILTINS.put("kotlin", Arrays.asList("toString equals hashCode length size isEmpty contains add remove put get set map filter fold forEach let also apply run use".split(" ")));
    }

    private static final Pattern SYNTAX = Js.re("SyntaxError|syntax error|IndentationError|[Ee]xpected [`'\"]?[,;:)\\]}]|'[;:,(){}\\[\\]]' expected|expected (?:one of|expression|declaration|statement)|Unexpected (?:token|end|identifier|string|number)|unexpected end of file|end of input|'(?:end|then|do|\\)|\\]|\\})' expected|unexpected end-of-input|expecting (?:end|'\\)')|unclosed delimiter|was never closed|missing \\) after|missing terminating|unterminated|EOF while|unmatched|reached end of file while parsing|class, interface, enum, or record expected|Expecting a top level declaration|Expecting .+");
    public static boolean isSyntax(String text) { return SYNTAX.matcher(plain(text)).find(); }

    private static final Pattern DIFFERS = Js.re("stdout differs");
    /** a wrong output (the tool is diff, or the text says the output differs) */
    public static boolean isDiff(Map<String, Object> error) { return error != null && ("diff".equals(error.get("tool")) || DIFFERS.matcher(text(error)).find()); }

    private static final Pattern TIMEOUT = Js.re("timed out", Js.I), NAME = Js.re("not defined|undeclared|was not declared|cannot find symbol|Unresolved reference|NameError|ReferenceError|undefined (reference|variable|name)", Js.I),
        IMPORT = Js.re("ModuleNotFound|No module|cannot find module|No such file|import|include|package [\\w./]+ is not in (?:GOROOT|std)", Js.I), TYPE = Js.re("TypeError|type mismatch|incompatible|invalid operands|cannot convert|makes (?:pointer|integer) from", Js.I);
    public static String errClass(Map<String, Object> error) {
        String t = plain(text(error));
        if (isDiff(error)) return "diff";
        if (isSyntax(t)) return "syntax";
        if (TIMEOUT.matcher(t).find()) return "timeout";
        if (NAME.matcher(t).find()) return "name";
        if (IMPORT.matcher(t).find()) return "import";
        if (TYPE.matcher(t).find()) return "type";
        return "crash";
    }

    /** an expected and a printed line that differ */
    public static final class Diff { public final String want, got; Diff(String w, String g) { want = w; got = g; } }
    private static final Pattern STDOUT_END = Js.re("--- stdout \\(end\\) ---\\n([\\s\\S]*)$"), EXPECTED = Js.re("expected: (.*)\\ngot:\\s+(.*)");
    /** the expected and printed lines that differ (the error text has the first; a verify result has them all), 4 at most */
    public static List<Diff> differing(Object expect, Map<String, Object> error) {
        List<String> want = Arrays.asList((expect == null ? "" : Js.string(expect)).split("\n", -1));
        String text = text(error); List<Diff> out = new ArrayList<>();
        List<String> got = error != null && error.get("out") != null ? Arrays.asList(Js.string(error.get("out")).split("\n", -1)) : null;
        if (got == null) { Matcher m = STDOUT_END.matcher(text); if (m.find() && m.group(1).length() < 2900) got = Arrays.asList(m.group(1).split("\n", -1)); }
        if (got != null) for (int i = 0; i < Math.max(want.size(), got.size()); i++) {
            String w = i < want.size() ? want.get(i) : null, g = i < got.size() ? got.get(i) : null;
            if (!java.util.Objects.equals(w, g)) out.add(new Diff(w == null ? "" : w, g == null ? "" : g));
        }
        Matcher e = EXPECTED.matcher(text);
        if (e.find()) { boolean have = false; for (Diff d : out) if (d.want.equals(e.group(1))) have = true; if (!have) out.add(0, new Diff("(end of output)".equals(e.group(1)) ? "" : e.group(1), e.group(2))); }
        return new ArrayList<>(out.subList(0, Math.min(4, out.size())));
    }

    public static String text(Map<String, Object> error) { return error == null || !truthy(error.get("text")) ? "" : Js.string(error.get("text")); }
    static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Number && (((Number) v).doubleValue() == 0 || Double.isNaN(((Number) v).doubleValue()))); }
}
