package meridian.fixer.checks;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Says whether a shell script only reads. A check may run only when it does; a fix that does not is shown for review
 * before it runs. Deny by default: every command of every pipe and list must be on the allowlist with arguments it
 * allows; anything that writes (a redirection to a file, tee, sed -i, find -delete/-exec), runs something else
 * (command substitution, eval, env/command/xargs/busybox with a program) or names a program by path is refused.
 *
 * The old guard (Parallel, meridian-diag.js readOnlyCommand) let "env rm …", "command rm …", "sed -i" and "> file"
 * through; each of those is a test here.
 */
public final class ReadOnlyGuard {
    private ReadOnlyGuard() { }

    private static final Pattern ALLOWED = Pattern.compile(
        "ls|cat|head|tail|pwd|id|type|find|grep|git|ip|ping|getprop|df|free|ps|uname|date|file|du|awk|sed|cut|tr|wc|which|ss|"
        + "netstat|whoami|printenv|env|strings|od|hexdump|echo|printf|mount|logcat|dmesg|node|npm|pip|gh|pkg|apt|apt-cache|dpkg|"
        + "vulkaninfo|test|true|false|command|sort|uniq|stat|readlink|basename|dirname|nproc|getconf|python|python3");
    private static final Pattern SHELL_WORDS = Pattern.compile("^(?:for|while|until|if|then|else|elif|fi|do|done|case|esac|\\{|\\})\\b.*|^[A-Za-z_][A-Za-z0-9_]*=[^$`]*$");

    public static boolean readOnly(String script) {
        if (script == null || script.trim().isEmpty()) return true;
        String text = script.replace("\r", "");
        String outsideQuotes = text.replaceAll("\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*'", "\"\"");
        if (outsideQuotes.contains("$(") || outsideQuotes.contains("`") || text.contains("`")) return false;   /* runs another command */
        if (outsideQuotes.matches("(?s).*(?<![0-9&])>(?!&|/dev/null).*") || outsideQuotes.contains(">>")) {
            /* any redirection into a file writes; 2>&1 and > /dev/null are the only ones allowed */
            String stripped = outsideQuotes.replaceAll("[0-9]?>\\s*/dev/null|[0-9]?>&[0-9]", "");
            if (stripped.contains(">")) return false;
        }
        for (String raw : text.split("\n")) {
            String line = raw.replaceAll("(^|\\s)#.*$", "").trim();
            if (line.isEmpty()) continue;
            if (SHELL_WORDS.matcher(line).matches()) continue;
            for (String part : segments(line)) {
                String p = part.replaceFirst("^!\\s*", "").replaceFirst("^\\(+", "").replaceFirst("\\)+$", "").trim();
                if (p.isEmpty()) continue;
                if (!commandAllowed(p.split("\\s+"))) return false;
            }
        }
        return true;
    }

    static boolean commandAllowed(String[] w) {
        String first = w[0].replaceAll("^[\"']|[\"']$", "");
        String a1 = w.length > 1 ? w[1] : "", a2 = w.length > 2 ? w[2] : "";
        if (first.contains("/") || first.startsWith("\\")) return false;          /* /system/bin/rm, \rm: a program by path or unaliased */
        if (!ALLOWED.matcher(first).matches()) return false;
        switch (first) {
            case "command": return "-v".equals(a1) && w.length == 3;
            case "env": return w.length == 1;                                      /* env with a program runs that program */
            case "sed": for (String x : w) if (x.startsWith("-i") || x.equals("--in-place") || x.matches("w\\s.*")) return false; return true;
            case "awk": for (String x : w) if (x.contains("system(") || x.contains("print >") || x.contains("print>")) return false; return true;
            case "find": for (String x : w) if (x.matches("-(delete|exec|execdir|ok|okdir|fprint\\w*|fls)")) return false; return true;
            case "git": return a1.matches("status|log|remote|diff|rev-parse|branch") || ("config".equals(a1) && "--get".equals(a2));
            case "node": return a1.matches("--version|-v");
            case "npm": return a1.matches("--version|-v|ls");
            case "pip": return a1.matches("check|--version|list|show");
            case "python": case "python3": return a1.matches("--version|-V");
            case "gh": return "auth".equals(a1) && "status".equals(a2);
            case "pkg": return a1.matches("search|show|list-installed|files");
            case "apt": return a1.matches("list|show|search|policy");
            case "apt-cache": return a1.matches("show|search|policy");
            case "dpkg": return a1.matches("-s|-l|-L|--audit");
            case "logcat": for (String x : w) if (x.equals("-c")) return false; return true;  /* -c clears the log */
            default: return true;
        }
    }

    /** the commands of one line, split at |, ; and && / || (outside quotes) */
    static List<String> segments(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder part = new StringBuilder();
        char quote = 0; boolean escaped = false;
        for (int k = 0; k < line.length(); k++) {
            char ch = line.charAt(k), next = k + 1 < line.length() ? line.charAt(k + 1) : 0;
            if (escaped) { part.append(ch); escaped = false; continue; }
            if (ch == '\\' && quote != '\'') { part.append(ch); escaped = true; continue; }
            if (quote != 0) { part.append(ch); if (ch == quote) quote = 0; continue; }
            if (ch == '\'' || ch == '"') { quote = ch; part.append(ch); continue; }
            if (ch == '|' || ch == ';' || (ch == '&' && next == '&')) {
                if (part.toString().trim().length() > 0) out.add(part.toString().trim());
                part.setLength(0);
                if ((ch == '&' && next == '&') || (ch == '|' && next == '|')) k++;
                continue;
            }
            if (ch == '&' && !(k > 0 && line.charAt(k - 1) == '>') && next != '>') return listOf("&");   /* a background job (not 2>&1): not a check */
            part.append(ch);
        }
        if (part.toString().trim().length() > 0) out.add(part.toString().trim());
        return out;
    }
    private static List<String> listOf(String s) { List<String> l = new ArrayList<>(); l.add(s); return l; }
}
