package meridian.core.secrets;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Secrets the plain rules cannot see because their letters do not stand together: a key broken by the end of a line, glued
 * from two strings in a program, with an invisible letter or a look-alike one inside, or written as base64. The text is
 * read as it would be put together, with the same rules; what is found is a place in the text as it stands. The page's
 * meridian-secrets.js does the same (core/secrets/test/hiddentest.js holds both to one list of cases).
 */
final class Hidden {
    private Hidden() { }

    /** a break inside a token: the end of a line (also escaped), letters nobody sees */
    private static final Pattern LINE = Pattern.compile("(?<=[A-Za-z0-9._-])(?:\\\\?\\r?\\n|\\\\r?\\\\n|[\\u200b\\u200c\\u200d\\u2060\\ufeff\\u00ad])+(?=[A-Za-z0-9._-])");
    /** two strings put together: 'a' + "b" */
    private static final Pattern GLUE = Pattern.compile("[\"']\\s{0,8}\\+\\s{0,8}[\"']");
    private static final Pattern B64 = Pattern.compile("[A-Za-z0-9+/_-]{20,20000}={0,2}");
    /** Cyrillic letters that look like Latin ones, and what they look like */
    private static final String LOOKS = "\u0430\u0435\u043e\u0440\u0441\u0445\u0443\u043a\u0456\u0455\u0458", LIKE = "aeopcxykisj";
    /** the rules that know a key by its first letters: they need no word before it */
    private static final int SHAPES;
    static { int n = 0; while (!"url-password".equals(SecretRules.RULES[n][0])) n++; SHAPES = n; }

    /** glued strings, with the shapes and "name = value" (before the plain rules, which would mask only the first half) */
    static List<int[]> glued(String s, Pattern[] rules) { return joined(s, GLUE, rules, true); }
    /** broken tokens (before the plain rules too: one of them may know the first half); a token that is whole before the break ends there */
    static List<int[]> broken(String s, Pattern[] rules) { return joined(s, LINE, rules, false); }
    /** base64 (after the plain rules) */
    static List<int[]> coded(String s) {
        List<int[]> out = new ArrayList<>();
        Matcher m = B64.matcher(s);
        while (m.find()) if (inside(m.group(), 0)) out.add(new int[] { m.start(), m.end() });
        return out;
    }

    private static List<int[]> joined(String s, Pattern br, Pattern[] rules, boolean named) {
        List<int[]> out = new ArrayList<>(); List<Integer> cuts = new ArrayList<>();
        StringBuilder b = new StringBuilder(); int[] at = null; int from = 0; boolean odd = false;
        Matcher m = br.matcher(s);
        while (m.find()) { if (at == null) at = new int[s.length() + 1]; for (int i = from; i < m.start(); i++) { at[b.length()] = i; b.append(s.charAt(i)); } cuts.add(b.length()); from = m.end(); }
        if (!named) for (int i = 0; i < s.length() && !odd; i++) odd = LOOKS.indexOf(s.charAt(i)) >= 0;
        if (at == null && !odd) return out;
        if (at == null) at = new int[s.length() + 1];
        for (int i = from; i < s.length(); i++) { at[b.length()] = i; b.append(s.charAt(i)); }
        at[b.length()] = s.length();
        if (odd) for (int i = 0; i < b.length(); i++) { int k = LOOKS.indexOf(b.charAt(i)); if (k >= 0) { b.setCharAt(i, LIKE.charAt(k)); cuts.add(-i - 1); } }
        for (int r = 0; r < rules.length; r++) {
            boolean value = "quoted".equals(SecretRules.RULES[r][0]);
            if (r >= SHAPES && !(named && value)) continue;
            Matcher x = rules[r].matcher(b);
            while (x.find()) {
                int a = value ? x.start(4) : x.start(), e = value ? x.end(4) : x.end(); boolean crosses = false, digit = false;
                for (int c : cuts) if (c >= 0 ? c > a && c < e : -c - 1 >= a && -c - 1 < e) { crosses = named || c < 0 || !rules[r].matcher(b.substring(a, c)).lookingAt(); break; }
                for (int i = a; i < e && !digit; i++) digit = b.charAt(i) >= '0' && b.charAt(i) <= '9';
                if (crosses && digit) out.add(new int[] { at[a], at[e - 1] + 1 });
            }
        }
        return out;
    }

    /** does this base64 say something, and is there a secret in what it says */
    private static boolean inside(String t, int depth) {
        String p = t.replace('-', '+').replace('_', '/').replaceAll("=+$", ""); if (p.length() % 4 == 1) return false;
        byte[] raw; try { raw = Base64.getDecoder().decode(p); } catch (IllegalArgumentException e) { return false; }
        for (byte c : raw) if (!(c >= 32 && c < 127 || c == '\n' || c == '\r' || c == '\t')) return false;
        String s = new String(raw, StandardCharsets.US_ASCII);
        return !SecretScan.plain(s).isEmpty() || depth < 2 && B64.matcher(s.trim()).matches() && inside(s.trim(), depth + 1);
    }

    /** s with these places replaced by the mark; places that overlap are one */
    static String cut(String s, List<int[]> places) {
        if (places.isEmpty()) return s;
        places.sort((a, b) -> a[0] != b[0] ? Integer.compare(a[0], b[0]) : Integer.compare(b[1], a[1]));
        StringBuilder b = new StringBuilder(); int at = 0;
        for (int[] p : places) { if (p[0] >= at) b.append(s, at, p[0]).append(SecretRules.MARK); at = Math.max(at, p[1]); }
        return b.append(s, at, s.length()).toString();
    }
}
