package meridian.kernel.json;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** JSON for every station: a small strict reader (RFC 8259) and the writer that reads back the same. From Core's PortRules.parse and LibCards.json. */
public final class Json {
    private Json() { }

    /** Prevent attacker-controlled nesting from exhausting the Java stack. */
    private static final int MAX_DEPTH = 128;

    /* ---------- a small strict JSON reader (RFC 8259): Map, List, String, Double, Boolean, null ---------- */
    public static Object parse(String s) {
        if (s == null) throw new IllegalArgumentException("null");
        int[] i = { 0 };
        Object v = value(s, i, 0);
        ws(s, i);
        if (i[0] != s.length()) throw new IllegalArgumentException("text after the value at " + i[0]);
        return v;
    }
    private static void ws(String s, int[] i) { while (i[0] < s.length() && " \t\r\n".indexOf(s.charAt(i[0])) >= 0) i[0]++; }
    private static Object value(String s, int[] i, int depth) {
        if (depth > MAX_DEPTH) throw new IllegalArgumentException("maximum JSON nesting depth exceeded");
        ws(s, i);
        if (i[0] >= s.length()) throw new IllegalArgumentException("end of text");
        char c = s.charAt(i[0]);
        if (c == '{') {
            Map<String, Object> o = new LinkedHashMap<String, Object>(); i[0]++; ws(s, i);
            if (i[0] < s.length() && s.charAt(i[0]) == '}') { i[0]++; return o; }
            while (true) {
                ws(s, i); if (i[0] >= s.length() || s.charAt(i[0]) != '"') throw new IllegalArgumentException("key expected at " + i[0]);
                String k = str(s, i); ws(s, i);
                if (i[0] >= s.length() || s.charAt(i[0]) != ':') throw new IllegalArgumentException(": expected at " + i[0]);
                i[0]++; o.put(k, value(s, i, depth + 1)); ws(s, i);
                if (i[0] < s.length() && s.charAt(i[0]) == ',') { i[0]++; continue; }
                if (i[0] < s.length() && s.charAt(i[0]) == '}') { i[0]++; return o; }
                throw new IllegalArgumentException(", or } expected at " + i[0]);
            }
        }
        if (c == '[') {
            List<Object> l = new ArrayList<Object>(); i[0]++; ws(s, i);
            if (i[0] < s.length() && s.charAt(i[0]) == ']') { i[0]++; return l; }
            while (true) {
                l.add(value(s, i, depth + 1)); ws(s, i);
                if (i[0] < s.length() && s.charAt(i[0]) == ',') { i[0]++; continue; }
                if (i[0] < s.length() && s.charAt(i[0]) == ']') { i[0]++; return l; }
                throw new IllegalArgumentException(", or ] expected at " + i[0]);
            }
        }
        if (c == '"') return str(s, i);
        if (s.startsWith("true", i[0])) { i[0] += 4; return Boolean.TRUE; }
        if (s.startsWith("false", i[0])) { i[0] += 5; return Boolean.FALSE; }
        if (s.startsWith("null", i[0])) { i[0] += 4; return null; }
        if (c == '-' || (c >= '0' && c <= '9')) return number(s, i);
        throw new IllegalArgumentException("unexpected " + c + " at " + i[0]);
    }
    private static Double number(String s, int[] i) {
        int start = i[0];
        if (s.charAt(i[0]) == '-') i[0]++;
        if (i[0] >= s.length()) throw new IllegalArgumentException("bad number at " + start);
        char first = s.charAt(i[0]);
        if (first == '0') {
            i[0]++;
            if (i[0] < s.length() && s.charAt(i[0]) >= '0' && s.charAt(i[0]) <= '9')
                throw new IllegalArgumentException("leading zero at " + start);
        } else if (first >= '1' && first <= '9') {
            while (i[0] < s.length() && s.charAt(i[0]) >= '0' && s.charAt(i[0]) <= '9') i[0]++;
        } else throw new IllegalArgumentException("bad number at " + start);
        if (i[0] < s.length() && s.charAt(i[0]) == '.') {
            i[0]++;
            int fraction = i[0];
            while (i[0] < s.length() && s.charAt(i[0]) >= '0' && s.charAt(i[0]) <= '9') i[0]++;
            if (fraction == i[0]) throw new IllegalArgumentException("fraction digit expected at " + start);
        }
        if (i[0] < s.length() && (s.charAt(i[0]) == 'e' || s.charAt(i[0]) == 'E')) {
            i[0]++;
            if (i[0] < s.length() && (s.charAt(i[0]) == '+' || s.charAt(i[0]) == '-')) i[0]++;
            int exponent = i[0];
            while (i[0] < s.length() && s.charAt(i[0]) >= '0' && s.charAt(i[0]) <= '9') i[0]++;
            if (exponent == i[0]) throw new IllegalArgumentException("exponent digit expected at " + start);
        }
        try {
            String token = s.substring(start, i[0]);
            double value = Double.parseDouble(token);
            if (Double.isInfinite(value)) throw new IllegalArgumentException("number out of range at " + start);
            if (value == 0.0) {
                int end = token.length();
                int exponent = Math.max(token.indexOf('e'), token.indexOf('E'));
                if (exponent >= 0) end = exponent;
                for (int j = 0; j < end; j++) if (token.charAt(j) >= '1' && token.charAt(j) <= '9')
                    throw new IllegalArgumentException("number underflow at " + start);
            }
            return value;
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("bad number at " + start);
        }
    }

    private static String str(String s, int[] i) {
        StringBuilder o = new StringBuilder(); i[0]++;
        while (i[0] < s.length()) {
            char c = s.charAt(i[0]++);
            if (c == '"') return o.toString();
            if (c < 0x20) throw new IllegalArgumentException("control character in a string");
            if (c != '\\') { o.append(c); continue; }
            if (i[0] >= s.length()) break;
            char e = s.charAt(i[0]++);
            switch (e) {
                case '"': o.append('"'); break; case '\\': o.append('\\'); break; case '/': o.append('/'); break;
                case 'b': o.append('\b'); break; case 'f': o.append('\f'); break; case 'n': o.append('\n'); break;
                case 'r': o.append('\r'); break; case 't': o.append('\t'); break;
                case 'u':
                    if (i[0] + 4 > s.length()) throw new IllegalArgumentException("bad \\u escape");
                    try { o.append((char) Integer.parseInt(s.substring(i[0], i[0] + 4), 16)); } catch (NumberFormatException x) { throw new IllegalArgumentException("bad \\u escape"); }
                    i[0] += 4; break;
                default: throw new IllegalArgumentException("bad escape \\" + e);
            }
        }
        throw new IllegalArgumentException("unterminated string");
    }

    /* ---------- JSON out (PortRules.parse reads it back) ---------- */

    @SuppressWarnings("unchecked")
    public static String json(Object v) {
        StringBuilder b = new StringBuilder(); write(b, v); return b.toString();
    }
    @SuppressWarnings("unchecked")
    private static void write(StringBuilder b, Object v) {
        if (v == null) { b.append("null"); return; }
        if (v instanceof String) { quote(b, (String) v); return; }
        if (v instanceof Boolean) { b.append(v.toString()); return; }
        if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) b.append("null");
            else if (d == 0.0 && Double.doubleToRawLongBits(d) == Long.MIN_VALUE) b.append("-0");
            else if (d == Math.rint(d) && Math.abs(d) < 9e15) b.append((long) d);   /* counts, lines and times stay whole numbers */
            else b.append(d);
            return;
        }
        if (v instanceof Map) {
            b.append('{'); boolean first = true;
            for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) {
                if (!first) b.append(','); first = false; quote(b, e.getKey()); b.append(':'); write(b, e.getValue());
            }
            b.append('}'); return;
        }
        if (v instanceof List) {
            b.append('['); boolean first = true;
            for (Object x : (List<Object>) v) { if (!first) b.append(','); first = false; write(b, x); }
            b.append(']'); return;
        }
        quote(b, v.toString());
    }
    private static void quote(StringBuilder b, String s) {
        b.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': b.append("\\\""); break; case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break; case '\r': b.append("\\r"); break; case '\t': b.append("\\t"); break;
                default:
                    if (c < 0x20 || c == 0x2028 || c == 0x2029) b.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    else if (Character.isHighSurrogate(c)) {
                        if (i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1))) b.append(c).append(s.charAt(++i));
                        else b.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    } else if (Character.isLowSurrogate(c)) b.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    else b.append(c);
            }
        }
        b.append('"');
    }
}
