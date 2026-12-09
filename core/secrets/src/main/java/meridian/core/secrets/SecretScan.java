package meridian.core.secrets;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Core's secret scan: which kinds of secret a text holds and how many, never the values. The rules are the family's one list
 * (SecretRules, generated from conf/secret-rules.json, the same the page masks with), so Core can refuse a write that carries
 * a secret even when the app that sent it did not mask it (an older pinned copy, a bug, a hostile app). The old Core Secrets.
 */
public final class SecretScan {
    private SecretScan() { }

    static final Pattern KEY = Pattern.compile(SecretRules.KEY_BEGIN);
    private static final Pattern[] COMPILED = new Pattern[SecretRules.RULES.length];
    static {
        for (int i = 0; i < COMPILED.length; i++)
            COMPILED[i] = Pattern.compile(SecretRules.RULES[i][1], "i".equals(SecretRules.RULES[i][2]) ? Pattern.CASE_INSENSITIVE : 0);
    }

    /** the kinds of secret in s as "rule xN", never the values; empty when there is none (a masked <SECRET> is none) */
    public static List<String> scan(String s) {
        List<String> out = new ArrayList<>();
        if (s == null || s.isEmpty()) return out;
        int k = count(KEY.matcher(s));
        if (k > 0) out.add("private-key x" + k);
        for (int i = 0; i < COMPILED.length; i++) {
            int n = count(COMPILED[i].matcher(s));
            if (n > 0) out.add(SecretRules.RULES[i][0] + " x" + n);
        }
        return out;
    }

    /** scan every string value of a parsed JSON value (keys left out: a field named "token" is not a secret), depth-bounded */
    public static List<String> scanValues(Object json) { return scan(strings(json, new StringBuilder(), 0).toString()); }

    static StringBuilder strings(Object v, StringBuilder b, int depth) {
        if (depth > 6 || b.length() > 40000) return b;
        if (v instanceof String) b.append((String) v).append('\n');
        else if (v instanceof Map) for (Object x : ((Map<?, ?>) v).values()) strings(x, b, depth + 1);
        else if (v instanceof List) for (Object x : (List<?>) v) strings(x, b, depth + 1);
        return b;
    }

    private static int count(Matcher m) { int n = 0; while (m.find()) n++; return n; }
}
