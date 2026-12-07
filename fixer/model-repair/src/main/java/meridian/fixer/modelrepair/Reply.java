package meridian.fixer.modelrepair;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.codeslice.CodeSlice;
import meridian.kernel.jscompat.Js;

/**
 * The reply form, both ways: the GBNF grammar a local llama-server decodes under, and reading a reply back into edits.
 *
 *     CAUSE: <one sentence>
 *     FILE main.py            (a short program: the whole corrected file)   or   REGION 2   (a numbered region)
 *     ```python
 *     <the code as it is written, nothing escaped>
 *     ```
 *
 * No JSON around the code: a small model loses count of the escapes. A model that thinks may think first, inside
 * <think>...</think>; the grammar then still asks for the CAUSE line and the blocks.
 */
public final class Reply {
    private Reply() { }

    /** a change: lines a to b of a file become these lines */
    public static final class Edit {
        public final String file; public final int a, b; public final List<String> lines;
        public Edit(String file, int a, int b, List<String> lines) { this.file = file; this.a = a; this.b = b; this.lines = lines; }
    }
    /** what a reply said: its edits, the model's one-sentence cause, and why nothing could be read ("" when edits came) */
    public static final class Parsed {
        public final List<Edit> edits; public final String cause, why;
        Parsed(List<Edit> edits, String cause, String why) { this.edits = edits; this.cause = cause; this.why = why; }
    }

    /* ---------------------------------------------------------------- the language a block may be tagged with */
    private static final Map<String, String> TAGS = new HashMap<>();
    static {
        TAGS.put("python", "python|py|python3"); TAGS.put("c", "c|h"); TAGS.put("cpp", "cpp|c\\+\\+|cc|cxx|hpp"); TAGS.put("javascript", "javascript|js|node|mjs");
        TAGS.put("typescript", "typescript|ts"); TAGS.put("bash", "bash|sh|shell"); TAGS.put("go", "go|golang"); TAGS.put("rust", "rust|rs"); TAGS.put("lua", "lua"); TAGS.put("ruby", "ruby|rb");
    }
    /** a block tagged for another language (```json) is not code for this program; no tag is fine */
    static boolean tagOk(String lang, String tag) {
        tag = Js.trim(tag == null ? "" : tag).toLowerCase(Locale.ROOT);
        return tag.isEmpty() || Js.re("^(" + TAGS.getOrDefault(lang, "[a-z0-9+#]+") + ")$").matcher(tag).find();
    }
    /** the tag this language's blocks carry (```python) */
    public static String tagOf(String lang) { String t = TAGS.containsKey(lang) ? TAGS.get(lang) : lang == null ? "" : lang; return t.split("\\|", -1)[0]; }

    /* ---------------------------------------------------------------- the grammar */
    static String gbnf(String s) { return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }
    private static final Pattern NOT_TAG = Pattern.compile("[^a-z0-9+#]", Pattern.CASE_INSENSITIVE);

    /** the reply form as GBNF: a CAUSE line, then 1..n blocks, each naming one of the targets; a block cannot hold ``` */
    public static String grammar(String lang, boolean whole, List<String> targets, boolean think) {
        List<String> heads = new ArrayList<>();
        for (int i = 0; i < targets.size(); i++) heads.add(gbnf(whole ? "FILE " + targets.get(i) : "REGION " + (i + 1)));
        StringBuilder more = new StringBuilder();
        for (int i = 1; i < targets.size(); i++) more.append(" (\"\\n\" blk");
        for (int i = 1; i < targets.size(); i++) more.append(")?");
        return "root ::= " + (think ? "thought? " : "") + "\"CAUSE: \" [^\\n]+ \"\\n\" blk" + more + "\n" +
            (think ? "thought ::= \"<think>\" ( [^<] | \"<\" [^/] | \"</\" [^t] )* \"</think>\" [ \\n]*\n" : "") +
            "blk ::= (" + String.join(" | ", heads) + ") \"\\n```" + NOT_TAG.matcher(tagOf(lang)).replaceAll("") + "\\n\" body \"```\"\n" +
            "body ::= ( [^`] | \"`\" [^`] | \"``\" [^`] )*\n";
    }

    /* ---------------------------------------------------------------- cleaning */
    private static final Pattern THINK = Js.re("<think>[\\s\\S]*?(<\\/think>|$)"), PLACEHOLDER = Js.re("<the corrected|<what is wrong|<one sentence>|<file name>|<its number>", Js.I),
        PROSE = Js.re("\\b(the corrected code|insert the fixed|replace with the)\\b", Js.I), NUMBERED = Js.re("^\\s*\\d+\\| ?");

    /** the reply without its thinking */
    public static String stripThink(String t) { return Js.replace(THINK, (t == null ? "" : t).replace("\r", ""), "", true); }

    /** the form's placeholders sent back, or prose about code instead of code */
    public static boolean isGarbage(String reply) {
        String t = reply == null ? "" : reply;
        if (PLACEHOLDER.matcher(t).find()) return true;
        return PROSE.matcher(t).find() && !t.contains("```");
    }

    /** a block's lines; line numbers copied from the prompt ("12| x = 1") come off when every line has one */
    public static List<String> unnumber(String body) {
        String s = body.endsWith("\n") ? body.substring(0, body.length() - 1) : body;
        String[] lines = s.split("\n", -1); boolean any = false, all = true;
        for (String l : lines) if (!Js.trim(l).isEmpty()) { any = true; if (!NUMBERED.matcher(l).find()) { all = false; break; } }
        List<String> out = new ArrayList<>();
        for (String l : lines) out.add(any && all ? Js.replace(NUMBERED, l, "", false) : l);
        return out;
    }

    /* ---------------------------------------------------------------- reading a reply */
    private static final Pattern CAUSE = Js.re("^[ \\t]*CAUSE:[ \\t]*(.+)$", Js.M),
        BLOCK = Js.re("^[ \\t]*(?:\\*\\*)?(FILE|REGION)\\b[ \\t:#]*([^\\s*`]+)[^\\n]*\\n+[ \\t]*```([^\\n`]*)\\n([\\s\\S]*?)\\n?[ \\t]*```", Js.M),
        FENCES = Js.re("```[^\\n`]*\\n[\\s\\S]*?\\n?```"), FENCE = Js.re("```([^\\n`]*)\\n([\\s\\S]*?)\\n?```"),
        QUOTES = Js.re("^[`\"']|[`\"':]$"), DOT_SLASH = Js.re("^\\.\\/");

    /** a reply as edits of the targets it may name; a lone block with no header is the one target, when there is one */
    public static Parsed parse(String raw, Repair.Context ctx) {
        String t = stripThink(raw); Matcher cm = CAUSE.matcher(t); String cause = cm.find() ? Js.trim(cm.group(1)) : "";
        List<Edit> edits = new ArrayList<>(); Map<String, Boolean> seen = new HashMap<>(); int headed = 0;
        Matcher m = BLOCK.matcher(t);
        while (m.find()) {
            headed++;
            if (m.group(1).equals("FILE") && ctx.whole) put(edits, seen, ctx, byPath(ctx, m.group(2)), m.group(3), m.group(4));
            else if (m.group(1).equals("REGION") && !ctx.whole) put(edits, seen, ctx, region(ctx, m.group(2)), m.group(3), m.group(4));
        }
        if (headed == 0 && ctx.targetCount() == 1) {
            List<String> fences = Js.all(FENCES, t);
            if (fences.size() == 1) {
                Matcher f = FENCE.matcher(fences.get(0)); f.find();
                put(edits, seen, ctx, ctx.whole ? byPath(ctx, ctx.mayChange().get(0)) : ctx.regions.get(0), f.group(1), f.group(2));
            }
        }
        return new Parsed(edits, cause.length() > 300 ? cause.substring(0, 300) : cause, edits.isEmpty() ? unusable(raw, headed > 0) : "");
    }
    private static void put(List<Edit> edits, Map<String, Boolean> seen, Repair.Context ctx, CodeSlice.Region target, String tag, String body) {
        if (target == null || !tagOk(ctx.lang, tag) || seen.containsKey(target.file + ":" + target.a)) return;
        seen.put(target.file + ":" + target.a, true);
        edits.add(new Edit(target.file, target.a, target.b, unnumber(body)));
    }
    private static CodeSlice.Region byPath(Repair.Context ctx, String p) {
        String q = Js.replace(QUOTES, p, "", true);
        CodeSlice.Source f = ctx.file(Js.replace(DOT_SLASH, q, "", false));
        if (f == null) f = matchFile(q, ctx.files);
        return f != null && ctx.ok.test(f.path) && ctx.mayChange().contains(f.path) ? new CodeSlice.Region(f.path, 1, f.lines.size(), "") : null;
    }
    private static CodeSlice.Region region(Repair.Context ctx, String n) {
        double d = jsNumber(n) - 1;
        return d >= 0 && d < ctx.regions.size() && d == Math.floor(d) ? ctx.regions.get((int) d) : null;
    }
    static CodeSlice.Source matchFile(String p, List<CodeSlice.Source> files) {
        String q = Js.replace(DOT_SLASH, p, "", false);
        for (CodeSlice.Source f : files) if (f.path.equals(q)) return f;
        String base = q.replaceAll("^[^\\n\\r\\u2028\\u2029]*/", "");
        for (CodeSlice.Source f : files) if (f.path.replaceAll("^[^\\n\\r\\u2028\\u2029]*/", "").equals(base)) return f;
        return null;
    }
    /** JavaScript's Number(s) for what a header may carry: decimal, 0x, 0o, 0b, exponents, Infinity; else NaN */
    static double jsNumber(String s) {
        String t = Js.trim(s);
        if (t.isEmpty()) return 0;
        try {
            if (t.matches("0[xX][0-9a-fA-F]+")) return Long.parseLong(t.substring(2), 16);
            if (t.matches("0[oO][0-7]+")) return Long.parseLong(t.substring(2), 8);
            if (t.matches("0[bB][01]+")) return Long.parseLong(t.substring(2), 2);
            if (t.matches("[+-]?Infinity")) return t.startsWith("-") ? Double.NEGATIVE_INFINITY : Double.POSITIVE_INFINITY;
            if (t.matches("[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?")) return Double.parseDouble(t);
        } catch (NumberFormatException e) { return Double.NaN; }
        return Double.NaN;
    }

    private static final Pattern OPEN_FENCE = Js.re("^[ \\t]*```[^\\n`]*\\n", Js.M), ANY_FENCE = Js.re("^[ \\t]*```", Js.M), RUNS = Js.re("\\s+");

    /** why a reply gave nothing to run, in words */
    public static String unusable(String raw, boolean headed) {
        String r = raw == null ? "" : raw, t = Js.trim(stripThink(r));
        if (Js.trim(r).isEmpty()) return "The model returned nothing.";
        if (t.isEmpty()) return "The model returned only its thinking and no answer (" + r.length() + " characters).";
        if (OPEN_FENCE.matcher(t).find() && Js.all(ANY_FENCE, t).size() % 2 != 0) return "The model's reply was cut off inside its code block (its token or time limit ended it).";
        return "The model's reply had no usable block (" + (headed ? "its FILE or REGION headers name nothing it may change, or the block is in another language" : "no FILE or REGION block") +
            "). It returned: \"" + Js.replace(RUNS, t.length() > 200 ? t.substring(0, 200) : t, " ", true) + (t.length() > 200 ? "\u2026" : "") + "\"";
    }
}
