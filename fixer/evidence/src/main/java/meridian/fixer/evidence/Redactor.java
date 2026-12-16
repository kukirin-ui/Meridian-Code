package meridian.fixer.evidence;

import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Removes secrets from text before anything else reads it: a snapshot never keeps a key, a token or a password. */
public final class Redactor {
    private Redactor() { }

    private static final String HIDDEN = "[redacted]";
    /** an environment variable whose name says it holds a secret */
    private static final Pattern SECRET_NAME = Pattern.compile("KEY|TOKEN|SECRET|PASS|CREDENTIAL|AUTH|COOKIE|SESSION", Pattern.CASE_INSENSITIVE);
    private static final Pattern ASSIGNMENT = Pattern.compile("(?m)(^|[^A-Za-z0-9_])((?:export\\s+)?([A-Za-z_][A-Za-z0-9_]*)=)(\"[^\"]*\"|\\x27[^\\x27]*\\x27|[^\\s;&|]+)");

    private static final class Rule {
        final Pattern pattern; final String replacement;
        Rule(String re, int flags, String replacement) { this.pattern = Pattern.compile(re, flags); this.replacement = replacement; }
    }

    /** known secret shapes; a rule that keeps a prefix ($1) keeps only the label, never the value */
    private static final List<Rule> RULES = Arrays.asList(
        new Rule("\\bgsk_[A-Za-z0-9]{16,}", 0, HIDDEN),
        new Rule("\\bsk-[A-Za-z0-9_-]{16,}", 0, HIDDEN),
        new Rule("\\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}", 0, HIDDEN),
        new Rule("\\bgh[pousr]_[A-Za-z0-9]{16,}", 0, HIDDEN),
        new Rule("\\bgithub_pat_[A-Za-z0-9_]{16,}", 0, HIDDEN),
        new Rule("\\bAIza[0-9A-Za-z_-]{24,}", 0, HIDDEN),
        new Rule("\\bhf_[A-Za-z0-9]{16,}", 0, HIDDEN),
        new Rule("\\bxox[baprs]-[A-Za-z0-9-]{10,}", 0, HIDDEN),
        new Rule("(Bearer\\s+)[A-Za-z0-9._~+/-]{12,}=*", Pattern.CASE_INSENSITIVE, "$1" + HIDDEN),
        new Rule("(://[^/\\s:@]+:)[^@\\s/]+(@)", 0, "$1" + HIDDEN + "$2"),
        new Rule("((?:api[_-]?key|token|password|passwd|secret)[\"']?\\s*[:=]\\s*[\"']?)[^\\s\"'&]{6,}", Pattern.CASE_INSENSITIVE, "$1" + HIDDEN),
        new Rule("-----BEGIN [A-Z ]*PRIVATE KEY-----[\\s\\S]*?-----END [A-Z ]*PRIVATE KEY-----", 0, "[redacted private key]"));

    public static String redact(String name, String value) {
        if (name != null && SECRET_NAME.matcher(name).find()) return HIDDEN;
        return redact(value);
    }

    public static String redact(String text) {
        if (text == null) return "";
        Matcher m = ASSIGNMENT.matcher(text);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String keep = SECRET_NAME.matcher(m.group(3)).find() ? m.group(1) + m.group(2) + HIDDEN : m.group(0);
            m.appendReplacement(sb, Matcher.quoteReplacement(keep));
        }
        m.appendTail(sb);
        String t = sb.toString();
        for (Rule r : RULES) t = r.pattern.matcher(t).replaceAll(r.replacement);
        return t;
    }
}
