package meridian.fixer.evidence;

import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.core.secrets.SecretRules;
import meridian.core.secrets.SecretScan;

/**
 * Removes secrets from text before anything else reads it: a snapshot never keeps a key, a token or a password. The shapes and the
 * names are the family's one list (core/secrets); here only a shell's NAME=value is read as the shell reads it, however short.
 */
public final class Redactor {
    private Redactor() { }

    /** quotes with an escaped quote inside, or a word with escaped blanks */
    private static final Pattern ASSIGNMENT = Pattern.compile(
        "(?m)(^|[^A-Za-z0-9_])((?:export\\s+)?([A-Za-z_][A-Za-z0-9_]*)=)((?:\"(?:\\\\.|[^\"\\\\])*+\"|\\x27[^\\x27]*+\\x27|\\\\.|[^\\s;&|\"\\x27\\\\])++)");

    public static String redact(String name, String value) {
        if (value != null && !value.isEmpty() && SecretScan.secretName(name)) return SecretRules.MARK;
        return redact(value);
    }

    public static String redact(String text) {
        if (text == null) return "";
        Matcher m = ASSIGNMENT.matcher(text);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String keep = SecretScan.secretName(m.group(3)) ? m.group(1) + m.group(2) + SecretRules.MARK : m.group(0);
            m.appendReplacement(sb, Matcher.quoteReplacement(keep));
        }
        m.appendTail(sb);
        return SecretScan.mask(sb.toString());
    }
}
