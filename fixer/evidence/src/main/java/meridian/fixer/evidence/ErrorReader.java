package meridian.fixer.evidence;

import java.util.regex.Pattern;

/**
 * Finds the line that says what went wrong: the earliest relevant failure, not the last line printed, and counts what
 * cascaded from it. A Python traceback is read at its closing exception line; a Node.js crash at its "XxxError:" line.
 */
public final class ErrorReader {
    private ErrorReader() { }

    public static final class Reading {
        public final String firstLine; public final String keyLine; public final int cascade;
        Reading(String firstLine, String keyLine, int cascade) { this.firstLine = firstLine; this.keyLine = keyLine; this.cascade = cascade; }
    }

    private static final Pattern ERR_LINE = Pattern.compile(
        "\\b(?:error|fatal|failed|failure|cannot|can't|couldn't|denied|not found|no such|undefined reference|exception|killed|"
        + "segmentation fault|aborted|unable to|refused|timed out|not permitted|unresolved|invalid|unknown|panic)\\b|^E: |Traceback \\(most",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern NOT_ERROR = Pattern.compile("^\\s*(?:warning|note|info)\\b|^\\s*\\[(?:info|debug|warn(?:ing)?|trace)\\]|^\\s*debug:|^\\W*(?:\\w+\\W+){0,4}(?:0|no) (?:errors?|failed|failures?)\\b(?!.*\\b[1-9]\\d* (?:errors?|failed|failures?)\\b)", Pattern.CASE_INSENSITIVE);
    private static final Pattern TRACEBACK = Pattern.compile("^Traceback \\(most recent call last\\)");
    private static final Pattern TRACEBACK_NOISE = Pattern.compile("^Traceback|^During handling|^The above exception");
    private static final Pattern NODE_VERSION = Pattern.compile("^Node\\.js v\\d");
    private static final Pattern NODE_ERROR = Pattern.compile("^(?:Uncaught\\s+)?(?:[A-Z]\\w*)?(?:Error|Exception)(?:\\s\\[[\\w-]+\\])?:");
    private static final int KEY_MAX = 400;

    public static Reading read(String body) {
        String[] lines = body == null ? new String[0] : body.replace("\r", "").split("\n", -1);
        int first = -1, later = 0;
        for (int i = 0; i < lines.length; i++) {
            if (ERR_LINE.matcher(lines[i]).find() && !NOT_ERROR.matcher(lines[i]).find()) { if (first < 0) first = i; else later++; }
        }
        String key = "";
        int tb = -1;
        for (int i = 0; i < lines.length; i++) if (TRACEBACK.matcher(lines[i]).find()) { tb = i; break; }
        if (tb >= 0) {
            for (int i = tb + 1; i < lines.length; i++) {
                String l = lines[i];
                if (!l.trim().isEmpty() && !Character.isWhitespace(l.charAt(0)) && !TRACEBACK_NOISE.matcher(l).find()) { key = l.trim(); break; }
            }
        }
        boolean node = false;
        for (int i = lines.length - 1; i >= 0; i--) if (NODE_VERSION.matcher(lines[i].trim()).find()) { node = true; break; }
        if (key.isEmpty() && node) {
            for (String l : lines) if (NODE_ERROR.matcher(l.trim()).find()) { key = l.trim(); break; }
        }
        if (key.isEmpty() && first >= 0) key = lines[first].trim();
        if (key.isEmpty()) {
            for (int i = lines.length - 1; i >= 0; i--) {
                String t = lines[i].trim();
                if (!t.isEmpty() && !NODE_VERSION.matcher(t).find()) { key = t; break; }
            }
        }
        if (key.length() > KEY_MAX) key = key.substring(0, KEY_MAX);
        return new Reading(first >= 0 ? lines[first].trim() : "", key, later);
    }

    /** a shell's own word for it: alone at a line's start, or after "bash: line 3: 1234 " and the like; not inside a sentence */
    private static boolean says(String body, String what) { return Pattern.compile("(?m)^(?:[^\\n]{0,200}?(?::|\\d)\\s+)?" + what + "\\b(?:\\s*(?:\\(|$)|\\s{2,})").matcher(body).find(); }
    /** the signal that ended a process: from its exit status (128 + n) or from what the shell printed */
    public static String signalOf(Integer exit, String body) {
        if (exit != null && exit > 128) {
            switch (exit - 128) {
                case 2: return "SIGINT"; case 3: return "SIGQUIT"; case 4: return "SIGILL"; case 5: return "SIGTRAP"; case 6: return "SIGABRT"; case 7: return "SIGBUS"; case 8: return "SIGFPE";
                case 9: return "SIGKILL"; case 11: return "SIGSEGV"; case 13: return "SIGPIPE"; case 14: return "SIGALRM"; case 15: return "SIGTERM"; case 31: return "SIGSYS";
                default: break;
            }
        }
        if (exit != null && exit == 0) return null;                    /* it ended well: the words are its own output */
        String b = body == null ? "" : body;
        if (Pattern.compile("(^|\\n)Killed\\s*$").matcher(b).find()) return "SIGKILL";
        if (says(b, "Segmentation fault")) return "SIGSEGV";
        if (Pattern.compile("(^|\\n)Aborted").matcher(b).find()) return "SIGABRT";
        if (says(b, "Illegal instruction")) return "SIGILL";
        if (says(b, "Bus error")) return "SIGBUS";
        return null;
    }
}
