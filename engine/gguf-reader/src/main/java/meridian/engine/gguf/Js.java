package meridian.engine.gguf;

import java.math.BigDecimal;

/** How JavaScript turned header values into numbers and text, so the new reader answers as the old one did. */
final class Js {
    private Js() { }

    /** JavaScript's white space in a regular expression's \s and in Number("  7 "). */
    static final String SPACE = "[\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]";

    static boolean truthy(Object v) {
        if (v == null) return false;
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        if (v instanceof String) return !((String) v).isEmpty();
        return true;
    }

    /** Number(v) */
    static double number(Object v) {
        if (v == null) return Double.NaN;
        if (v instanceof Double) return (Double) v;
        if (v instanceof Boolean) return (Boolean) v ? 1 : 0;
        String s = ((String) v).replaceAll("^" + SPACE + "+|" + SPACE + "+$", "");
        if (s.isEmpty()) return 0;
        if (s.matches("0[xX][0-9a-fA-F]+")) return new java.math.BigInteger(s.substring(2), 16).doubleValue();
        if (s.matches("0[oO][0-7]+")) return new java.math.BigInteger(s.substring(2), 8).doubleValue();
        if (s.matches("0[bB][01]+")) return new java.math.BigInteger(s.substring(2), 2).doubleValue();
        if (s.matches("[+-]?Infinity")) return s.startsWith("-") ? Double.NEGATIVE_INFINITY : Double.POSITIVE_INFINITY;
        if (!s.matches("[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?")) return Double.NaN;
        return Double.parseDouble(s);
    }

    /** String(v) */
    static String string(Object v) {
        if (v == null) return "undefined";
        if (v instanceof String) return (String) v;
        if (v instanceof Boolean) return v.toString();
        return numberText((Double) v);
    }

    /** Number.prototype.toString(): the shortest digits that read back as the same double, laid out as JavaScript does. */
    static String numberText(double d) {
        if (Double.isNaN(d)) return "NaN";
        if (Double.isInfinite(d)) return d > 0 ? "Infinity" : "-Infinity";
        if (d == 0) return "0";
        if (d < 0) return "-" + numberText(-d);
        BigDecimal b = new BigDecimal(Double.toString(d)).stripTrailingZeros();
        String digits = b.unscaledValue().toString(); int k = digits.length(), n = k - b.scale();   // value = 0.digits x 10^n
        if (k <= n && n <= 21) return digits + "0".repeat(n - k);
        if (0 < n && n <= 21) return digits.substring(0, n) + "." + digits.substring(n);
        if (-6 < n && n <= 0) return "0." + "0".repeat(-n) + digits;
        String e = (n - 1 >= 0 ? "+" : "-") + Math.abs(n - 1);
        return k == 1 ? digits + "e" + e : digits.charAt(0) + "." + digits.substring(1) + "e" + e;
    }

    /** Math.round: halves go up */
    static double round(double x) { return Math.floor(x + 0.5); }
}
