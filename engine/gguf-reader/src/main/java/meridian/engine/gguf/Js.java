package meridian.engine.gguf;

import java.math.BigDecimal;

/** How the old JavaScript turned values into numbers and text, so code carried over from it answers as it did. */
public final class Js {
    private Js() { }

    /** JavaScript's white space in a regular expression's \s and in Number("  7 "). */
    public static final String SPACE = "[\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]";

    public static boolean truthy(Object v) {
        if (v == null) return false;
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        if (v instanceof String) return !((String) v).isEmpty();
        return true;
    }

    /** Number(v) */
    public static double number(Object v) {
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
    public static String string(Object v) {
        if (v == null) return "undefined";
        if (v instanceof String) return (String) v;
        if (v instanceof Boolean) return v.toString();
        return numberText((Double) v);
    }

    /** Number.prototype.toString(): the shortest digits that read back as the same double, laid out as JavaScript does. */
    public static String numberText(double d) {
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
    public static double round(double x) { return Math.floor(x + 0.5); }

    /** JSON.stringify for what a page keeps (Map, List, String, Double, Boolean, null): no spaces, non-ASCII as it is */
    public static String json(Object v) { StringBuilder b = new StringBuilder(); json(v, b); return b.toString(); }
    @SuppressWarnings("unchecked")
    private static void json(Object v, StringBuilder b) {
        if (v == null) { b.append("null"); return; }
        if (v instanceof Boolean) { b.append(v); return; }
        if (v instanceof Double) { double d = (Double) v; b.append(Double.isNaN(d) || Double.isInfinite(d) ? "null" : numberText(d)); return; }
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
