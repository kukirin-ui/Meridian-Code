package meridian.fixer.fingerprint;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The same failure seen twice gets the same fingerprint, so a fix that worked once is found again.
 *
 * Method: issue grouping as Sentry does it. A fingerprint is built from the most stable thing available, in order:
 * the stack (only frames from the user's own code, file and function, never line numbers), else the error's type and
 * message, else the message alone; the message is taken without its parameters (numbers, paths, addresses, quoted
 * values, versions). https://docs.sentry.io/concepts/data-management/event-grouping/
 */
public final class Fingerprint {
    private Fingerprint() { }

    /** the parts a fingerprint was made from, kept so the grouping can be explained */
    public static final class Result {
        public final String id; public final String basis; public final List<String> parts;
        Result(String id, String basis, List<String> parts) { this.id = id; this.basis = basis; this.parts = parts; }
    }

    private static final Pattern QUOTED = Pattern.compile("'[^'\\n]*'|\"[^\"\\n]*\"|`[^`\\n]*`|‘[^’\\n]*’");
    /** a compiler's "file.c:12:5:" position: which file and where are parameters of the same error */
    private static final Pattern POSITION = Pattern.compile("[\\w.+-]+\\.\\w+:\\d+(?::\\d+)?:?");
    private static final Pattern HEX = Pattern.compile("\\b0x[0-9a-fA-F]+\\b|\\b[0-9a-f]{7,40}\\b");
    private static final Pattern PATH = Pattern.compile("(?:~|\\.{1,2})?/[\\w.@+-]+(?:/[\\w.@+-]+)+");
    private static final Pattern VERSION = Pattern.compile("\\bv?\\d+(?:\\.\\d+)+\\b");
    private static final Pattern NUMBER = Pattern.compile("\\b\\d+\\b");
    private static final Pattern SPACE = Pattern.compile("\\s+");

    /** the message without its parameters: "No such file '/a/b/c.h' at line 12" and the same with other values match */
    public static String normalize(String message) {
        if (message == null) return "";
        String t = QUOTED.matcher(message).replaceAll("<v>");
        t = PATH.matcher(t).replaceAll("<path>");
        t = POSITION.matcher(t).replaceAll("<at>");
        t = HEX.matcher(t).replaceAll("<hex>");
        t = VERSION.matcher(t).replaceAll("<ver>");
        t = NUMBER.matcher(t).replaceAll("<n>");
        return SPACE.matcher(t).replaceAll(" ").trim().toLowerCase();
    }

    /**
     * @param tool        the program that failed ("" when unknown)
     * @param ownFrames   stack frames from the user's own code, "file:function", innermost last ("" lines are ignored)
     * @param errorType   the error's type ("ModuleNotFoundError"), or ""
     * @param message     the key line
     */
    public static Result of(String tool, List<String> ownFrames, String errorType, String message) {
        List<String> parts = new ArrayList<>();
        String basis;
        parts.add("tool:" + (tool == null ? "" : tool));
        List<String> frames = new ArrayList<>();
        if (ownFrames != null) for (String f : ownFrames) if (f != null && !f.trim().isEmpty()) frames.add(f.replaceAll(":\\d+", "").trim());
        if (!frames.isEmpty()) {
            basis = "stack";
            parts.add("type:" + (errorType == null ? "" : errorType));
            for (String f : frames) parts.add("frame:" + f);
        } else if (errorType != null && !errorType.isEmpty()) {
            basis = "exception";
            parts.add("type:" + errorType);
            parts.add("value:" + normalize(message));
        } else {
            basis = "message";
            parts.add("message:" + normalize(message));
        }
        return new Result(sha256(String.join("\n", parts)).substring(0, 16), basis, parts);
    }

    static String sha256(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is part of every Java runtime", e);
        }
    }
}
