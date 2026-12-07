package meridian.fixer.codeslice;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * A long program cut to the part an error is about, so a model reads 50 to 300 lines instead of up to 5000.
 *
 *   slice(failure, files)                   the lines to show: the named lines, their whole functions, what those call
 *   regions(failure, files, slice, may)     the parts the model rewrites whole (at most 4), only in files that may change
 *   locations(error, files)                 the file:line places an error names, the failing one first
 *   numbered(file, segment)                 a segment as the model reads it: "12| code"
 *
 * Ten languages through one table (Lang). The same answers as Parallel's meridian-diag-fix.js (CodeSliceSameAsOldTest).
 * Nothing here runs or asks anything; it only reads text.
 */
public final class CodeSlice {
    private CodeSlice() { }

    /* the budgets of the old code, unchanged */
    static final int SMALL_LINES = 300, MAX_LINES = 300, MIN_LINES = 50, AROUND = 20, CALLEE_LINES = 60, BLOCK_MAX = 150;
    static final int MAX_REGIONS = 3, REGION_AROUND = 8, REGION_MAX = 120;

    /** a file of the program */
    public static final class Source {
        public final String path; public final List<String> lines;
        public Source(String path, List<String> lines) { this.path = path; this.lines = Collections.unmodifiableList(new ArrayList<>(lines)); }
        /** line n (1-based); past either end it reads "undefined", as the old JavaScript read it */
        public String line(int n) { return n >= 1 && n <= lines.size() ? lines.get(n - 1) : "undefined"; }
    }

    /** what failed: the language, what the run printed, its exit, and the output it should have printed (or "") */
    public static final class Failure {
        public final String lang, error, expect; public final int exit;
        public Failure(String lang, String error, int exit, String expect) { this.lang = lang; this.error = error == null ? "" : error; this.exit = exit; this.expect = expect == null ? "" : expect; }
    }

    /** a place the error names */
    public static final class Hit {
        public final String file; public final int line; final int at;
        Hit(String file, int line, int at) { this.file = file; this.line = line; this.at = at; }
        @Override public String toString() { return file + ":" + line; }
    }

    /** lines a to b (1-based, inclusive) of a file */
    public static final class Seg {
        public final String file; public int a, b;
        public Seg(String file, int a, int b) { this.file = file; this.a = a; this.b = b; }
        public int size() { return b - a + 1; }
        @Override public String toString() { return file + ":" + a + "-" + b; }
    }

    /** what the model is shown: the whole program, or segments of it */
    public static final class Slice {
        public final boolean whole; public final int total; public final List<Hit> hits; public final List<Seg> segs;
        Slice(boolean whole, int total, List<Hit> hits, List<Seg> segs) { this.whole = whole; this.total = total; this.hits = hits; this.segs = segs; }
    }

    /** a part the model rewrites whole; name is the function it is, or "" */
    public static final class Region {
        public final String file; public int a, b; public String name;
        public Region(String file, int a, int b, String name) { this.file = file; this.a = a; this.b = b; this.name = name; }
        @Override public String toString() { return file + ":" + a + "-" + b + (name == null || name.isEmpty() ? "" : " " + name); }
    }

    /* ---------------------------------------------------------------- where the error points */
    private static final Pattern[] LOC = {
        Js.re("File \"([^\"]+)\", line (\\d+)"),                                         /* Python traceback and SyntaxError */
        Js.re("-->\\s*([^\\s:]+):(\\d+):\\d+"),                                         /* rustc */
        Js.re("(?:^|[\\s(])((?:\\.{0,2}\\/)?[\\w.\\/-]+\\.(?:c|h|cc|cpp|cxx|hpp|go|rs|js|mjs|cjs|ts|lua|rb|py|sh)):(\\d+)(?::\\d+)?", Js.M),   /* gcc/clang/go/node/tsc/lua/ruby */
        Js.re("([\\w.\\/-]+\\.(?:ts|tsx))\\((\\d+),\\d+\\)"),                          /* tsc --pretty false */
        Js.re("([\\w.\\/-]+\\.(?:sh|bash)): line (\\d+)")                               /* bash */
    };
    private static final Pattern TRACEBACK = Js.re("Traceback \\(most recent call last\\)"), DOT_SLASH = Js.re("^\\.\\/"), DIRS = Js.re("^.*\\/");

    public static List<Hit> locations(String text, List<Source> files) {
        List<Hit> out = new ArrayList<>(); Map<String, Boolean> seen = new LinkedHashMap<>();
        for (Pattern re : LOC) {
            Matcher m = re.matcher(text);
            while (m.find()) {
                Source f = matchFile(m.group(1), files); double n = Double.parseDouble(m.group(2));
                if (f == null || !(n >= 1)) continue;
                String k = f.path + ":" + Js.string(n); if (seen.containsKey(k)) continue; seen.put(k, true);
                out.add(new Hit(f.path, (int) n, m.start()));
            }
        }
        out.sort(Comparator.comparingInt(h -> h.at));
        /* a Python traceback lists the outermost call first; the line that failed is the last frame */
        if (TRACEBACK.matcher(text).find()) Collections.reverse(out);
        return out;
    }

    static Source matchFile(String p, List<Source> files) {
        p = Js.replace(DOT_SLASH, p == null ? "" : p, "", false);
        for (Source f : files) if (f.path.equals(p)) return f;
        String base = Js.replace(DIRS, p, "", false);
        for (Source f : files) if (Js.replace(DIRS, f.path, "", false).equals(base)) return f;
        return null;
    }

    /** the file at this path, or null */
    public static Source fileOf(List<Source> files, String p) { for (Source f : files) if (f.path.equals(p)) return f; return null; }

    /* ---------------------------------------------------------------- blocks: the function a line sits in */
    private static final Pattern LEAD = Pattern.compile("^[ \\t]*"), COMMENT_LINE = Js.re("^\\s*(#|\\/\\/|--)"), END = Js.re("^\\s*end\\b");
    private static final Pattern STRINGS = Js.re("\"(\\\\.|[^\"\\\\])*\"|'(\\\\.|[^'\\\\])*'|`[^`]*`"), TAIL_COMMENT = Js.re("\\/\\/.*$|#.*$");

    static int indentOf(String s) { Matcher m = LEAD.matcher(s); m.find(); return m.group().replace("\t", "    ").length(); }
    static boolean blank(String s) { return Js.trim(s).isEmpty() || COMMENT_LINE.matcher(s).find(); }

    /** lines [a, b] (1-based) of the block that starts at line s */
    static int[] blockFrom(Source f, int s, String lang) {
        Lang.Kind k = Lang.kind(lang); int n = f.lines.size(), i;
        if (k == Lang.Kind.PYTHON) {
            int ind = indentOf(f.line(s));
            for (i = s; i < n; i++) if (!blank(f.lines.get(i)) && indentOf(f.lines.get(i)) <= ind) break;
            return new int[] { s, i };
        }
        if (k == Lang.Kind.RUBY || k == Lang.Kind.LUA) {
            int ind = indentOf(f.line(s));
            for (i = s; i < n; i++) if (END.matcher(f.lines.get(i)).find() && indentOf(f.lines.get(i)) == ind) return new int[] { s, i + 1 };
            return new int[] { s, Math.min(n, s + BLOCK_MAX) };
        }
        /* braces: count { } outside strings and comments, roughly; good enough to find a function's end */
        int depth = 0; boolean opened = false;
        for (i = s - 1; i < n && i < s - 1 + 4 * BLOCK_MAX; i++) {
            String t = Js.replace(TAIL_COMMENT, Js.replace(STRINGS, f.lines.get(i), "\"\"", true), "", false);
            for (int c = 0; c < t.length(); c++) { if (t.charAt(c) == '{') { depth++; opened = true; } else if (t.charAt(c) == '}') depth--; }
            if (opened && depth <= 0) return new int[] { s, i + 1 };
        }
        return new int[] { s, Math.min(n, s + BLOCK_MAX) };
    }

    /** the block (function) that contains line n, or null */
    static int[] enclosing(Source f, int n, String lang) {
        Lang.Kind k = Lang.kind(lang); Pattern re = Lang.head(k);
        int want = indentOf(n >= 1 && n <= f.lines.size() ? f.lines.get(n - 1) : "");
        for (int i = n - 1; i >= 0 && i >= n - 1 - 2 * BLOCK_MAX; i--) {
            String l = f.line(i + 1);
            if (!re.matcher(l).find()) continue;
            if (k == Lang.Kind.PYTHON && i != n - 1 && indentOf(l) >= want) continue;
            int[] b = blockFrom(f, i + 1, lang);
            if (b[1] >= n) return b;
            if (k != Lang.Kind.PYTHON) return null;   /* the nearest header above ended before n: n is at top level */
        }
        return null;
    }

    private static final Pattern CALL = Js.re("\\b([A-Za-z_][\\w]*)\\s*\\(");

    /** the names a piece of code calls, in the order they first appear */
    static List<String> calls(String text) {
        Map<String, Boolean> out = new LinkedHashMap<>(); Matcher m = CALL.matcher(text);
        while (m.find()) if (!Lang.KEYWORDS.matcher(m.group(1)).find()) out.put(m.group(1), true);
        return new ArrayList<>(out.keySet());
    }

    static String joined(Source f, int from, int to) {   /* f.L.slice(from, to).join("\n") */
        int n = f.lines.size(); from = Math.max(0, Math.min(from, n)); to = Math.max(from, Math.min(to, n));
        return String.join("\n", f.lines.subList(from, to));
    }

    /* ---------------------------------------------------------------- the slice */
    static List<Seg> merge(List<Seg> segs, List<Source> files) {
        Map<String, List<Seg>> by = new LinkedHashMap<>(); List<Seg> out = new ArrayList<>();
        for (Seg s : segs) {
            Source f = fileOf(files, s.file); if (f == null) continue;
            s.b = Math.min(s.b, f.lines.size());
            if (s.b >= s.a) by.computeIfAbsent(s.file, x -> new ArrayList<>()).add(s);
        }
        for (Source f : files) {
            List<Seg> list = by.getOrDefault(f.path, new ArrayList<>()); list.sort(Comparator.comparingInt(x -> x.a));
            Seg cur = null;
            for (Seg s : list) { if (cur != null && s.a <= cur.b + 3) cur.b = Math.max(cur.b, s.b); else { cur = new Seg(s.file, s.a, s.b); out.add(cur); } }
        }
        return out;
    }

    /** how many lines the segments hold */
    public static int count(List<Seg> segs) { int n = 0; for (Seg s : segs) n += s.size(); return n; }

    /** the lines the error points at, best first (at most 6) */
    static List<Hit> hitsOf(Failure c, List<Source> files) {
        List<Hit> hits = locations(c.error, files);
        /* no file:line in the error (wrong output, a bare exception): names the error mentions, then printed text that differs */
        if (hits.isEmpty()) hits = namedLines(c.error, files);
        if (hits.isEmpty()) hits = outputLines(c, files);
        if (hits.isEmpty()) for (Source f : files) { int m = mainLine(f, c.lang); if (m != 0) hits.add(new Hit(f.path, m, 0)); }
        return new ArrayList<>(hits.subList(0, Math.min(6, hits.size())));
    }

    public static Slice slice(Failure c, List<Source> files) {
        int total = 0; for (Source f : files) total += f.lines.size();
        List<Hit> hits = hitsOf(c, files);
        /* a short program is shown whole; its hits still pick the regions the model is asked to rewrite */
        if (total <= SMALL_LINES) { List<Seg> all = new ArrayList<>(); for (Source f : files) all.add(new Seg(f.path, 1, f.lines.size())); return new Slice(true, total, hits, all); }
        String lang = c.lang; List<Seg> segs = new ArrayList<>();
        /* 1. each named line: its function (cut to BLOCK_MAX), at least AROUND lines either side */
        for (Hit h : hits) {
            int[] blk = enclosing(fileOf(files, h.file), h.line, lang);
            if (blk != null && blk[1] - blk[0] < BLOCK_MAX) segs.add(new Seg(h.file, Math.max(1, Math.min(blk[0], h.line - AROUND)), Math.max(blk[1], h.line + AROUND)));
            else segs.add(new Seg(h.file, Math.max(1, h.line - AROUND), h.line + AROUND));
        }
        segs = merge(segs, files);
        /* 2. the functions those lines call, defined anywhere in the program, while the budget lasts */
        Map<String, Boolean> used = new LinkedHashMap<>(); List<String> called = new ArrayList<>();
        for (Seg s : segs) for (String n : calls(joined(fileOf(files, s.file), s.a - 1, s.b))) if (!used.containsKey(n)) { used.put(n, true); called.add(n); }
        for (String name : called) {
            if (count(segs) >= MAX_LINES) continue;
            Pattern re = Lang.definition(lang, name);
            search:
            for (Source f : files) for (int i = 0; i < f.lines.size(); i++) if (re.matcher(f.lines.get(i)).find()) {
                final int at = i + 1; boolean inside = false;
                for (Seg s : segs) if (s.file.equals(f.path) && s.a <= at && s.b >= at) { inside = true; break; }
                if (inside) break search;
                int[] b = blockFrom(f, i + 1, lang); int end = Math.min(b[1], Math.min(i + CALLEE_LINES, i + MAX_LINES - count(segs)));
                if (end > i) { segs.add(new Seg(f.path, i + 1, end)); segs = merge(segs, files); }
                break search;
            }
        }
        /* 3. at least MIN_LINES: widen around the first hit */
        for (int r = MIN_LINES / 2; count(segs) < MIN_LINES && !hits.isEmpty() && r <= MAX_LINES; r += MIN_LINES / 2) {
            segs.add(new Seg(hits.get(0).file, hits.get(0).line - r, hits.get(0).line + r)); segs = merge(segs, files);
        }
        /* 4. never over MAX_LINES: cut segments far from the first hit */
        final Hit first = hits.isEmpty() ? null : hits.get(0);
        Predicate<Seg> holdsHit = s -> first != null && s.file.equals(first.file) && s.a <= first.line && s.b >= first.line;
        for (int k = segs.size() - 1; k >= 0 && count(segs) > MAX_LINES && segs.size() > 1; k--) if (!holdsHit.test(segs.get(k))) segs.remove(k);
        if (count(segs) > MAX_LINES) {
            Seg s0 = null; for (Seg s : segs) if (holdsHit.test(s)) { s0 = s; break; }
            if (s0 == null) s0 = segs.get(0);
            int mid = first != null ? first.line : s0.a;
            segs = new ArrayList<>(List.of(s0)); s0.a = Math.max(s0.a, mid - MAX_LINES / 2); s0.b = Math.min(s0.b, s0.a + MAX_LINES - 1);
        }
        return new Slice(false, total, hits, segs);
    }

    private static final Pattern NAMED = Js.re("(?:name|function|method|variable|identifier|symbol|undefined|undeclared|attribute|field|member)\\s+['\"`‘]?([A-Za-z_]\\w{2,})['\"`’]?", Js.I);

    static List<Hit> namedLines(String err, List<Source> files) {
        List<Hit> out = new ArrayList<>(); Map<String, Boolean> names = new LinkedHashMap<>(); Matcher m = NAMED.matcher(err);
        while (m.find()) names.put(m.group(1), true);
        int k = 0;
        for (String n : names.keySet()) {
            if (k++ >= 4) break;
            Pattern w = Js.re("\\b" + n + "\\b");
            for (Source f : files) for (int i = 0; i < f.lines.size() && out.size() < 6; i++) if (w.matcher(f.lines.get(i)).find()) { out.add(new Hit(f.path, i + 1, 0)); break; }
        }
        return out;
    }

    private static final Pattern WORDS = Js.re("[A-Za-z][A-Za-z ]{3,}");

    /** wrong output: the first expected line the program did not print; the print of its longest word run */
    static List<Hit> outputLines(Failure c, List<Source> files) {
        String[] want = c.expect.split("\n", -1); List<Hit> out = new ArrayList<>();
        for (int i = 0; i < want.length && out.size() < 2; i++) {
            if (want[i].isEmpty() || c.error.contains(want[i])) continue;
            List<String> words = Js.all(WORDS, want[i]);
            if (words.isEmpty()) continue;
            List<String> sorted = new ArrayList<>(words); sorted.sort((x, y) -> y.length() - x.length());   /* stable, as JavaScript's */
            String w = Js.trim(sorted.get(0));
            for (Source f : files) for (int j = 0; j < f.lines.size(); j++) if (f.lines.get(j).contains(w)) { out.add(new Hit(f.path, j + 1, 0)); break; }
            if (!out.isEmpty()) break;
        }
        return out;
    }

    static int mainLine(Source f, String lang) {
        Pattern re = Lang.main(lang);
        for (int i = 0; i < f.lines.size(); i++) if (re.matcher(f.lines.get(i)).find()) return i + 1;
        return f.lines.isEmpty() ? 0 : 1;
    }

    /* ---------------------------------------------------------------- the regions the model rewrites whole */
    private static final Pattern HEAD_NAME = Js.re("\\b(?:def|class|function|fn|func|module)\\s+([\\w.:]+)"), CALL_NAME = Js.re("([A-Za-z_]\\w*)\\s*\\([^()]*\\)?[^()]*$");

    static String headName(String line) {
        Matcher m = HEAD_NAME.matcher(line); if (m.find()) return m.group(1);
        m = CALL_NAME.matcher(line); return m.find() ? m.group(1) : "";
    }

    /** where called functions are defined in files that may change */
    static List<Region> defsOf(List<String> names, List<Source> files, String lang, Predicate<String> ok) {
        List<Region> out = new ArrayList<>();
        for (String name : names) {
            Pattern re = Lang.definition(lang, name);
            search:
            for (Source f : files) {
                if (!ok.test(f.path)) continue;
                for (int i = 0; i < f.lines.size(); i++) if (re.matcher(f.lines.get(i)).find()) {
                    int[] b = blockFrom(f, i + 1, lang); out.add(new Region(f.path, i + 1, Math.min(b[1], i + REGION_MAX), name)); break search;
                }
            }
        }
        return out;
    }

    /**
     * The function (or a few lines) around each hit, then the functions the failing line calls. When the hit is in a file
     * that may not change (a locked test), the bug is in what that line calls, so those definitions are the regions.
     */
    public static List<Region> regions(Failure c, List<Source> files, Slice sl, Predicate<String> ok) {
        String lang = c.lang; List<Region> out = new ArrayList<>();
        for (Hit h : sl.hits) {
            Source f = fileOf(files, h.file); if (f == null) continue;
            int[] blk = enclosing(f, h.line, lang);
            if (ok.test(h.file)) {
                if (blk != null && blk[1] - blk[0] < REGION_MAX) out.add(new Region(h.file, blk[0], blk[1], headName(f.line(blk[0]))));
                else out.add(new Region(h.file, h.line - REGION_AROUND, h.line + REGION_AROUND, null));
            }
            List<String> names = calls(joined(f, Math.max(0, h.line - 2), h.line + 1));
            if (!ok.test(h.file) && names.isEmpty() && blk != null) names = calls(joined(f, blk[0] - 1, blk[1]));
            out.addAll(defsOf(names, files, lang, ok));
        }
        /* only lines the model is shown; overlapping regions become one */
        List<Region> clipped = new ArrayList<>();
        for (Region r : out) {
            Seg s = null; for (Seg x : sl.segs) if (x.file.equals(r.file) && x.a <= r.b && x.b >= r.a) { s = x; break; }
            if (s == null) continue;
            int a = Math.max(r.a, s.a), b = Math.min(r.b, s.b); Source f = fileOf(files, r.file);
            while (b > a && Js.trim(f.line(b)).isEmpty()) b--;   /* a Python block ends at the next header: its trailing blank lines are not part of it */
            Region same = null; for (Region x : clipped) if (x.file.equals(r.file) && a <= x.b + 1 && b >= x.a - 1) { same = x; break; }
            if (same != null) { same.a = Math.min(same.a, a); same.b = Math.max(same.b, b); if (!Objects.equals(same.name, r.name)) same.name = ""; }
            else clipped.add(new Region(r.file, a, b, r.name == null ? "" : r.name));
        }
        if (clipped.isEmpty()) for (Seg s : sl.segs) if (ok.test(s.file)) clipped.add(new Region(s.file, s.a, s.b, ""));
        return new ArrayList<>(clipped.subList(0, Math.min(MAX_REGIONS + 1, clipped.size())));
    }

    /** a segment as the model reads it: each line with its number and "| " */
    public static String numbered(Source f, Seg s) {
        StringBuilder o = new StringBuilder();
        for (int i = s.a; i <= s.b; i++) { if (i > s.a) o.append('\n'); o.append(i).append("| ").append(f.line(i)); }
        return o.toString();
    }
}
