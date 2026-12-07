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

    /** a JavaScript regular expression: \b and \s written out (write \S as [^...SPACE_CHARS] yourself) */
    public static Pattern re(String re, int flags) { return Pattern.compile(re.replace("\\b", WB).replace("\\s", SPACE), flags); }
    public static Pattern re(String re) { return re(re, 0); }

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
}
