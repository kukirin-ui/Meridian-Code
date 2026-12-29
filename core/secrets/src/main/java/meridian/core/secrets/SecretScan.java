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

    private static final Pattern NAME = Pattern.compile(SecretRules.NAME, Pattern.CASE_INSENSITIVE);

    /** does a variable's or a field's name say it holds a secret (the same words the page goes by) */
    public static boolean secretName(String name) { return name != null && NAME.matcher(name).matches(); }

    private static final Pattern KEY_BLOCK = Pattern.compile(SecretRules.KEY_BEGIN + "[\\s\\S]*?(" + SecretRules.KEY_END + "|$)");

    /** s with every secret the family's rules know replaced by <SECRET> (the same rules the page masks with); for text that
     *  leaves Core in a file a person can share, such as Self-Test's report (screen dumps, app logs) */
    public static String mask(String s) {
        if (s == null || s.isEmpty()) return s == null ? "" : s;
        String out = KEY_BLOCK.matcher(s).replaceAll(java.util.regex.Matcher.quoteReplacement(SecretRules.MARK));
        out = Hidden.cut(out, Hidden.glued(out, COMPILED)); out = known(Hidden.cut(out, Hidden.broken(out, COMPILED)));
        return Hidden.cut(out, Hidden.coded(out));
    }
    private static String known(String s) {
        for (int i = 0; i < COMPILED.length; i++) s = COMPILED[i].matcher(s).replaceAll(SecretRules.RULES[i][3]);
        return s;
    }

    /** the kinds of secret in s as "rule xN", never the values; empty when there is none (a masked <SECRET> is none) */
    public static List<String> scan(String s) {
        List<String> out = plain(s);
        if (s == null || s.isEmpty()) return out;
        /* broken over two lines, glued from two strings, in base64: what the rules above leave standing */
        String left = KEY_BLOCK.matcher(s).replaceAll(java.util.regex.Matcher.quoteReplacement(SecretRules.MARK)); int n = Hidden.glued(left, COMPILED).size() + Hidden.broken(left, COMPILED).size() + Hidden.coded(known(left)).size();
        if (n > 0) out.add("hidden x" + n);
        return out;
    }
    /** what stands in the open */
    static List<String> plain(String s) {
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

    /** scan every string value of a parsed JSON value (keys left out: a field named "token" is not a secret).
     * If the depth/size limit is reached, fail closed with scan-incomplete rather than silently skipping values. */
    public static List<String> scanValues(Object json) {
        StringBuilder b = new StringBuilder();
        boolean[] incomplete = { false };
        collect(json, b, 0, incomplete);
        List<String> out = scan(b.toString());
        if (incomplete[0]) out.add("scan-incomplete x1");
        return out;
    }

    private static final int MAX_SCAN_CHARS = 40000;

    private static void collect(Object v, StringBuilder b, int depth, boolean[] incomplete) {
        if (incomplete[0]) return;
        if (depth > 6 || b.length() >= MAX_SCAN_CHARS) { incomplete[0] = true; return; }
        if (v instanceof String) {
            String text = (String) v;
            int room = MAX_SCAN_CHARS - b.length();
            int take = Math.min(text.length(), room);
            b.append(text, 0, take);
            if (take < text.length() || b.length() >= MAX_SCAN_CHARS) incomplete[0] = true;
            else b.append('\n');
        } else if (v instanceof Map) {
            for (Object x : ((Map<?, ?>) v).values()) {
                collect(x, b, depth + 1, incomplete);
                if (incomplete[0]) break;
            }
        } else if (v instanceof List) {
            for (Object x : (List<?>) v) {
                collect(x, b, depth + 1, incomplete);
                if (incomplete[0]) break;
            }
        }
    }

    private static int count(Matcher m) { int n = 0; while (m.find()) n++; return n; }
}
