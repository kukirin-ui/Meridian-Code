package meridian.kernel.jscompat;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Where JavaScript and Java differ, written out once, so a station rewritten from the old JavaScript gives the old answers:
 *   \b and \w are ASCII in JavaScript (WB); \s and trim() include the Unicode spaces (SPACE, trim);
 *   toFixed(n) rounds the double's exact value half up (toFixed);
 *   an object's keys come back integer-like keys first in numeric order, then the rest in insertion order (keyOrder);
 *   a regular expression's single-character class matches one UTF-16 unit, not one code point (units);
 *   Math.log, exp and pow are fdlibm in JavaScript (V8): StrictMath in Java, never Math (an intrinsic may differ by an ulp);
 *   . stops at \n \r \u2028 \u2029 only (DOT); a number becomes text in JavaScript's own form (string, fixed).
 */
public final class Js {
    private Js() { }

    /** JavaScript's \b */
    public static final String WB = "(?:(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?=[A-Za-z0-9_]))";
    /** JavaScript's \s as a character class */
    public static final String SPACE = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]";
    /** the inside of SPACE, for a class of its own ("[^" + SPACE_CHARS + ",;]") */
    public static final String SPACE_CHARS = SPACE.substring(1, SPACE.length() - 1);

    /** flags of a JavaScript regular expression */
    public static final int I = 1, M = 2;

    /**
     * A JavaScript regular expression in Java's syntax with JavaScript's meaning: \b \B \s \S as JavaScript reads them
     * (ASCII word characters, Unicode spaces), . and $ and ^ as JavaScript reads them (with and without the m flag), a [
     * or & inside a class literal (Java would nest or intersect), a { that is no quantifier literal.
     */
    public static Pattern re(String js, int flags) {
        StringBuilder o = new StringBuilder(); boolean cls = false; boolean m = (flags & M) != 0;
        String LT = "\\n\\r\\u2028\\u2029";
        for (int i = 0; i < js.length(); i++) {
            char c = js.charAt(i);
            if (c == '\\' && i + 1 < js.length()) {
                char n = js.charAt(++i);
                if (cls) {
                    if (n == 's') o.append(SPACE_CHARS);
                    else if (n == 'S') o.append("\\S");          /* [\s\S]: everything, as in JavaScript */
                    else if (n == 'b') o.append("\\x08");
                    else o.append('\\').append(n);
                } else if (n == 's') o.append(SPACE);
                else if (n == 'S') o.append("[^").append(SPACE_CHARS).append(']');
                else if (n == 'b') o.append(WB);
                else if (n == 'B') o.append("(?:(?<=[A-Za-z0-9_])(?=[A-Za-z0-9_])|(?<![A-Za-z0-9_])(?![A-Za-z0-9_]))");
                else if (n == '/') o.append('/');
                else o.append('\\').append(n);
                continue;
            }
            if (cls) {
                if (c == ']') { cls = false; o.append(c); }
                else if (c == '[' || c == '&') o.append('\\').append(c);
                else o.append(c);
                continue;
            }
            if (c == '[') {
                cls = true; o.append('[');
                if (i + 1 < js.length() && js.charAt(i + 1) == '^') { o.append('^'); i++; }
                if (i + 1 < js.length() && js.charAt(i + 1) == ']') { o.append("\\]"); i++; }   /* a ] first is literal in Java, not in JavaScript: rare, kept literal */
                continue;
            }
            if (c == '.') { o.append("[^").append(LT).append(']'); continue; }
            if (c == '$') { o.append(m ? "(?=[" + LT + "]|\\z)" : "\\z"); continue; }
            if (c == '^') { o.append(m ? "(?:(?<=[" + LT + "])|\\A)" : "\\A"); continue; }
            if (c == '{' && !js.substring(i).matches("(?s)\\{\\d+(,\\d*)?\\}.*")) { o.append("\\{"); continue; }
            o.append(c);
        }
        return Pattern.compile(o.toString(), (flags & I) != 0 ? Pattern.CASE_INSENSITIVE : 0);
    }
    public static Pattern re(String js) { return re(js, 0); }

    /** s.replace(re, repl): repl in JavaScript's form ($1, $&, $$ ...); all matches or the first */
    public static String replace(Pattern re, String s, String repl, boolean all) {
        return replace(re, s, m -> expand(repl, m, s), all);
    }
    /** s.replace(re, function) */
    public static String replace(Pattern re, String s, java.util.function.Function<java.util.regex.Matcher, String> fn, boolean all) {
        java.util.regex.Matcher m = re.matcher(s);
        StringBuilder b = new StringBuilder(); int last = 0, from = 0;
        while (from <= s.length() && m.find(from)) {
            b.append(s, last, m.start()).append(fn.apply(m)); last = m.end();
            if (!all) break;
            from = m.end() == m.start() ? m.end() + 1 : m.end();
        }
        return b.append(s.substring(last)).toString();
    }
    static String expand(String r, java.util.regex.Matcher m, String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < r.length(); i++) {
            char c = r.charAt(i);
            if (c != '$' || i + 1 >= r.length()) { b.append(c); continue; }
            char n = r.charAt(i + 1);
            if (n == '$') { b.append('$'); i++; }
            else if (n == '&') { b.append(m.group()); i++; }
            else if (n == '`') { b.append(s, 0, m.start()); i++; }
            else if (n == '\'') { b.append(s.substring(m.end())); i++; }
            else if (n >= '0' && n <= '9') {
                int g1 = n - '0', g2 = i + 2 < r.length() && Character.isDigit(r.charAt(i + 2)) ? g1 * 10 + (r.charAt(i + 2) - '0') : -1;
                if (g2 >= 1 && g2 <= m.groupCount()) { String v = m.group(g2); b.append(v == null ? "" : v); i += 2; }
                else if (g1 >= 1 && g1 <= m.groupCount()) { String v = m.group(g1); b.append(v == null ? "" : v); i++; }
                else b.append(c);
            } else b.append(c);
        }
        return b.toString();
    }
    /** s.replace(text, repl) with a plain text: the first occurrence only, repl in JavaScript's form */
    public static String replaceFirst(String s, String text, String repl) {
        java.util.regex.Matcher m = Pattern.compile(Pattern.quote(text)).matcher(s);
        if (!m.find()) return s;
        return s.substring(0, m.start()) + expand(repl, m, s) + s.substring(m.end());
    }
    /** s.split(re): JavaScript keeps the captured separators, and every empty piece */
    public static List<String> split(Pattern re, String s) {
        List<String> out = new ArrayList<>();
        java.util.regex.Matcher m = re.matcher(s); int last = 0;
        while (m.find()) {
            if (m.end() == m.start()) { if (m.start() >= s.length()) break; continue; }
            out.add(s.substring(last, m.start()));
            for (int g = 1; g <= m.groupCount(); g++) out.add(m.group(g));
            last = m.end();
        }
        out.add(s.substring(last));
        return out;
    }
    /** s.match(re with g): every match, or an empty list */
    public static List<String> all(Pattern re, String s) { List<String> o = new ArrayList<>(); java.util.regex.Matcher m = re.matcher(s); while (m.find()) o.add(m.group()); return o; }

    /** JavaScript's String.prototype.trim */
    public static String trim(String s) {
        int a = 0, b = s.length();
        while (a < b && space(s.charAt(a))) a++;
        while (b > a && space(s.charAt(b - 1))) b--;
        return s.substring(a, b);
    }
    public static boolean space(char c) {
        return c == '\t' || c == '\n' || c == 0x0B || c == '\f' || c == '\r' || c == ' ' || c == 0xA0 || c == 0x1680 || (c >= 0x2000 && c <= 0x200A)
            || c == 0x2028 || c == 0x2029 || c == 0x202F || c == 0x205F || c == 0x3000 || c == 0xFEFF;
    }

    /** +x.toFixed(digits): the exact value of the double rounded half up (away from zero), read back as a double */
    public static double toFixed(double x, int digits) {
        if (Double.isNaN(x) || Double.isInfinite(x) || Math.abs(x) >= 1e21) return x;
        return new BigDecimal(x).setScale(digits, RoundingMode.HALF_UP).doubleValue();
    }

    /** the order JavaScript gives an object's keys: array-index-like keys ascending, then the others as inserted */
    public static List<String> keyOrder(Iterable<String> inserted) {
        List<String> idx = new ArrayList<>(), rest = new ArrayList<>();
        for (String k : inserted) (index(k) ? idx : rest).add(k);
        idx.sort((a, b) -> Long.compare(Long.parseLong(a), Long.parseLong(b)));
        idx.addAll(rest);
        return idx;
    }
    static boolean index(String k) {
        if (k.isEmpty() || k.length() > 10) return false;
        for (int i = 0; i < k.length(); i++) if (k.charAt(i) < '0' || k.charAt(i) > '9') return false;
        if (k.length() > 1 && k.charAt(0) == '0') return false;
        return Long.parseLong(k) < 4294967295L;
    }

    /** a match that is one code point of two UTF-16 units, as JavaScript's one-character class returns it: two tokens */
    public static void units(String tok, List<String> out) {
        if (tok.length() == 2 && Character.isSurrogatePair(tok.charAt(0), tok.charAt(1))) { out.add(tok.substring(0, 1)); out.add(tok.substring(1)); }
        else out.add(tok);
    }

    /** JavaScript's . (any UTF-16 unit but a line terminator) */
    public static final String DOT = "[^\\n\\r\\u2028\\u2029]";

    /** x.toFixed(digits) as text: the exact value rounded half up, "-" kept on a negative that rounds to zero */
    public static String fixed(double x, int digits) {
        if (Double.isNaN(x)) return "NaN";
        if (Double.isInfinite(x) || Math.abs(x) >= 1e21) return string(x);
        String t = new BigDecimal(x).setScale(digits, RoundingMode.HALF_UP).abs().toPlainString();
        return (x < 0 ? "-" : "") + t;
    }

    /** String(x) for a number: integers plainly, otherwise the shortest digits in JavaScript's layout */
    public static String string(double x) {
        if (Double.isNaN(x)) return "NaN";
        if (Double.isInfinite(x)) return x > 0 ? "Infinity" : "-Infinity";
        if (x == 0) return "0";
        BigDecimal d = new BigDecimal(Double.toString(x)).stripTrailingZeros();
        String digits = d.unscaledValue().abs().toString();
        int k = digits.length(), n = k - d.scale();           /* value = 0.digits * 10^n */
        String sign = x < 0 ? "-" : "";
        if (k <= n && n <= 21) return sign + digits + "0".repeat(n - k);
        if (0 < n && n <= 21) return sign + digits.substring(0, n) + "." + digits.substring(n);
        if (-6 < n && n <= 0) return sign + "0." + "0".repeat(-n) + digits;
        String e = (n - 1 >= 0 ? "+" : "-") + Math.abs(n - 1);
        return sign + digits.charAt(0) + (k > 1 ? "." + digits.substring(1) : "") + "e" + e;
    }

    /** String(v) for a value read from JSON: a number in JavaScript's form, null as "null" */
    public static String string(Object v) { return v instanceof Double ? string((double) (Double) v) : String.valueOf(v); }

    /* ---------------------------------------------------------------- values as JavaScript read them (engine stations) */

    /** truthiness: undefined (Java null), false, 0, NaN and "" are false */
    public static boolean truthy(Object v) {
        if (v == null) return false;
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        if (v instanceof String) return !((String) v).isEmpty();
        return true;
    }

    /** Number(v); Java null is undefined (NaN) */
    public static double number(Object v) {
        if (v == null) return Double.NaN;
        if (v instanceof Double) return (Double) v;
        if (v instanceof Boolean) return (Boolean) v ? 1 : 0;
        String s = trim((String) v);
        if (s.isEmpty()) return 0;
        if (s.matches("0[xX][0-9a-fA-F]+")) return new java.math.BigInteger(s.substring(2), 16).doubleValue();
        if (s.matches("0[oO][0-7]+")) return new java.math.BigInteger(s.substring(2), 8).doubleValue();
        if (s.matches("0[bB][01]+")) return new java.math.BigInteger(s.substring(2), 2).doubleValue();
        if (s.matches("[+-]?Infinity")) return s.startsWith("-") ? Double.NEGATIVE_INFINITY : Double.POSITIVE_INFINITY;
        if (!s.matches("[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?")) return Double.NaN;
        return Double.parseDouble(s);
    }

    /** isFinite(v), the global one: v as a number first */
    public static boolean finite(Object v) { double d = number(v); return !Double.isNaN(d) && !Double.isInfinite(d); }

    /** Math.round: halves go up */
    public static double round(double x) { return Math.floor(x + 0.5); }

    /** JSON.stringify for what a page keeps (Map, List, String, Double, Boolean, null): no spaces, non-ASCII as it is */
    public static String json(Object v) { StringBuilder b = new StringBuilder(); json(v, b); return b.toString(); }
    @SuppressWarnings("unchecked")
    private static void json(Object v, StringBuilder b) {
        if (v == null) { b.append("null"); return; }
        if (v instanceof Boolean) { b.append(v); return; }
        if (v instanceof Double) { double d = (Double) v; b.append(Double.isNaN(d) || Double.isInfinite(d) ? "null" : string(d)); return; }
        if (v instanceof String) {
            String s = (String) v; b.append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                switch (c) {
                    case '"': b.append("\\\""); break; case '\\': b.append("\\\\"); break;
                    case '\b': b.append("\\b"); break; case '\f': b.append("\\f"); break; case '\n': b.append("\\n"); break; case '\r': b.append("\\r"); break; case '\t': b.append("\\t"); break;
                    default:
                        boolean lone = Character.isSurrogate(c) && !(Character.isHighSurrogate(c) && i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1)))
                            && !(Character.isLowSurrogate(c) && i > 0 && Character.isHighSurrogate(s.charAt(i - 1)));
                        if (c < 0x20 || lone) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
                }
            }
            b.append('"'); return;
        }
        if (v instanceof java.util.List) { b.append('['); boolean f = true; for (Object x : (java.util.List<Object>) v) { if (!f) b.append(','); f = false; json(x, b); } b.append(']'); return; }
        java.util.Map<String, Object> m = (java.util.Map<String, Object>) v; b.append('{'); boolean f = true;
        for (java.util.Map.Entry<String, Object> e : m.entrySet()) { if (!f) b.append(','); f = false; json(e.getKey(), b); b.append(':'); json(e.getValue(), b); }
        b.append('}');
    }
}
