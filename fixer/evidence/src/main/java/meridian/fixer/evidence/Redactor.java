package meridian.fixer.evidence;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Removes secrets from text before anything else reads it: a snapshot never keeps a key, a token or a password. The shapes and the
 * names are the family's one list (SecretShapes, written from core/secrets/conf/secret-rules.json by tools/gen/gensecrets.py); here only a shell's NAME=value is read as the shell reads it, however short.
 */
public final class Redactor {
    private Redactor() { }

    /** quotes with an escaped quote inside, or a word with escaped blanks */
    private static final Pattern ASSIGNMENT = Pattern.compile(
        "(?m)(^|[^A-Za-z0-9_])((?:export\\s+)?([A-Za-z_][A-Za-z0-9_]*)=)((?:\"(?:\\\\.|[^\"\\\\])*+\"|\\x27[^\\x27]*+\\x27|\\\\.|[^\\s;&|\"\\x27\\\\])++)");

    private static final Pattern NAME = Pattern.compile(SecretShapes.NAME, Pattern.CASE_INSENSITIVE),
        KEY_BLOCK = Pattern.compile(SecretShapes.KEY_BEGIN + "[\\s\\S]*?(" + SecretShapes.KEY_END + "|$)");
    private static final Pattern[] SHAPES = new Pattern[SecretShapes.RULES.length];
    static {
        for (int i = 0; i < SHAPES.length; i++) SHAPES[i] = Pattern.compile(SecretShapes.RULES[i][1], "i".equals(SecretShapes.RULES[i][2]) ? Pattern.CASE_INSENSITIVE : 0);
    }
    private static boolean secretName(String name) { return name != null && NAME.matcher(name).matches(); }
    private static String mask(String text) {
        String out = KEY_BLOCK.matcher(text).replaceAll(Matcher.quoteReplacement(SecretShapes.MARK));
        for (int i = 0; i < SHAPES.length; i++) out = SHAPES[i].matcher(out).replaceAll(SecretShapes.RULES[i][3]);
        return out;
    }

    public static String redact(String name, String value) {
        if (value != null && !value.isEmpty() && secretName(name)) return SecretShapes.MARK;
        return redact(value);
    }

    public static String redact(String text) {
        if (text == null) return "";
        Matcher m = ASSIGNMENT.matcher(text);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String keep = secretName(m.group(3)) ? m.group(1) + m.group(2) + SecretShapes.MARK : m.group(0);
            m.appendReplacement(sb, Matcher.quoteReplacement(keep));
        }
        m.appendTail(sb);
        return mask(sb.toString());
    }
}
