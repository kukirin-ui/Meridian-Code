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
 * through; each of those is a test here. A second round closed what an allowlisted program can still do with its own
 * options (GTFOBins' file-write and command capabilities; the OpenClaw safe-bins advisory GHSA-4685-c5cp-vp95, where
 * "sort -o" made a sorter a file writer): 2> file and &> file, process substitution, commands inside if/for/while/{ }
 * (those lines used to be skipped whole), an assignment before a command or to PATH/LD_*, sort -o, uniq in out,
 * git --output/--ext-diff/branch -D/remote add, logcat -f, ip … set/add/flush, mount with options, date -s, dmesg -c,
 * awk pipes/getline/print >/-f, sed e/w (s///e, s///w, 1e, w file, -f) and vulkaninfo --json/-o.
 */
public final class ReadOnlyGuard {
    private ReadOnlyGuard() { }

    private static final Pattern ALLOWED = Pattern.compile(
        "ls|cat|head|tail|pwd|id|type|find|grep|git|ip|ping|getprop|df|free|ps|uname|date|file|du|awk|sed|cut|tr|wc|which|ss|"
        + "netstat|whoami|printenv|env|strings|od|hexdump|echo|printf|mount|logcat|dmesg|node|npm|pip|gh|pkg|apt|apt-cache|dpkg|"
        + "vulkaninfo|test|true|false|command|sort|uniq|stat|readlink|basename|dirname|nproc|getconf|python|python3");
    /** words that open or continue a compound command: stripped off the front, the command after them is checked */
    private static final Pattern LEAD = Pattern.compile("^(?:if|then|else|elif|do|while|until|!|\\{|\\(|time)(?:\\s+|$)");
    /** words that only close one: nothing to run */
    private static final Pattern CLOSE = Pattern.compile("^(?:fi|done|esac|\\}|\\)|then|else|do)$");
    /** a for loop's head (its words are data) and a case head */
    private static final Pattern HEAD = Pattern.compile("^(?:for\\s+[A-Za-z_][A-Za-z0-9_]*(?:\\s+in\\b.*)?|case\\s+\\S+\\s+in)$");
    private static final Pattern ASSIGN = Pattern.compile("^([A-Za-z_][A-Za-z0-9_]*)=(\"(?:\\\\.|[^\"\\\\])*\"|'[^']*'|[^\\s'\"]*)");
    /** variables that change which program runs or how one behaves: never assigned by a check */
    private static final Pattern SENSITIVE = Pattern.compile("PATH|IFS|ENV|BASH_ENV|SHELL|HOME|PAGER|EDITOR|VISUAL|PROMPT_COMMAND|LD_\\w*|GIT_\\w*|NODE_\\w*|PYTHON\\w*|PERL\\w*|TERMUX_\\w*");
    private static final Pattern SED_FLAG = Pattern.compile("s(.)(?:\\\\.|(?!\\1).)*\\1(?:\\\\.|(?!\\1).)*\\1[gpIiMm0-9]*[ewW]");
    private static final Pattern SED_CMD = Pattern.compile("(?:^|[;{\\n'\"\\s])(?:\\d+|\\$|/(?:\\\\.|[^/])*/)?(?:,(?:\\d+|\\$|/(?:\\\\.|[^/])*/))?\\s*!?\\s*[ewW](?:\\s|$|['\";}])");

    public static boolean readOnly(String script) {
        if (script == null || script.trim().isEmpty()) return true;
        String text = script.replace("\r", "");
        String outsideQuotes = text.replaceAll("\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*'", "\"\"");
        if (outsideQuotes.contains("$(") || outsideQuotes.contains("`") || text.contains("`")) return false;   /* runs another command */
        if (outsideQuotes.contains("<(") || outsideQuotes.contains(">(")) return false;                       /* process substitution runs one */
        /* any redirection into a file writes; only 2>&1-style and > /dev/null are allowed (after a digit or & too) */
        String stripped = outsideQuotes.replaceAll("[0-9]*>&[0-9]+|(?:[0-9]*|&)>\\s*/dev/null\\b", "");
        if (stripped.contains(">")) return false;
        for (String raw : text.split("\n")) {
            String line = raw.replaceAll("(^|\\s)#.*$", "").trim();
            if (line.isEmpty()) continue;
            for (String part : segments(line)) {
                if (!segmentAllowed(part)) return false;
            }
        }
        return true;
    }

    /** one command of a list: its compound-command words stripped, then an assignment alone or an allowed command */
    static boolean segmentAllowed(String part) {
        String p = part.trim();
        for (boolean more = true; more; ) {
            more = false;
            java.util.regex.Matcher m = LEAD.matcher(p);
            if (m.find() && m.end() > 0) { p = p.substring(m.end()).trim(); more = true; }
            while (p.endsWith(")") || p.endsWith("}")) { p = p.substring(0, p.length() - 1).trim(); more = true; }
        }
        if (p.isEmpty() || CLOSE.matcher(p).matches() || HEAD.matcher(p).matches()) return true;
        java.util.regex.Matcher a = ASSIGN.matcher(p);
        if (a.find()) {
            if (SENSITIVE.matcher(a.group(1)).matches()) return false;          /* PATH=…, LD_PRELOAD=…: changes what later runs */
            return p.substring(a.end()).trim().isEmpty();                        /* X=1 cmd: an assignment before a command is refused */
        }
        return commandAllowed(p.split("\\s+"), p);
    }

    static boolean commandAllowed(String[] w) { return commandAllowed(w, String.join(" ", w)); }

    static boolean commandAllowed(String[] w, String whole) {
        String first = w[0].replaceAll("^[\"']|[\"']$", "");
        String a1 = w.length > 1 ? w[1] : "", a2 = w.length > 2 ? w[2] : "";
        if (first.contains("/") || first.startsWith("\\")) return false;          /* /system/bin/rm, \\rm: a program by path or unaliased */
        if (!ALLOWED.matcher(first).matches()) return false;
        switch (first) {
            case "command": return "-v".equals(a1) && w.length == 3;
            case "env": return w.length == 1;                                      /* env with a program runs that program */
            case "sed":
                for (String x : w) if (x.startsWith("-i") || x.startsWith("--in-place") || x.equals("-f") || x.startsWith("--file") || x.matches("w\\s.*")) return false;
                return !SED_FLAG.matcher(whole).find() && !SED_CMD.matcher(whole.substring(3)).find();   /* s///e, s///w, 1e cmd, w file */
            case "awk":
                for (String x : w) if (x.equals("-f") || x.startsWith("--file") || x.equals("-E") || x.startsWith("--exec") || x.startsWith("-l") || x.startsWith("--load")) return false;
                if (whole.contains("system(") || whole.contains("|") || whole.contains("@load")) return false;   /* runs a program, pipes to one */
                return !Pattern.compile("\\bprintf?\\b[^;}]*>").matcher(whole).find();                       /* print > file */
            case "find": for (String x : w) if (x.matches("-(delete|exec|execdir|ok|okdir|fprint\\w*|fls)")) return false; return true;
            case "sort": for (String x : w) if (x.startsWith("-o") || x.startsWith("--output")) return false; return true;
            case "uniq": {                                                          /* uniq IN OUT writes OUT */
                int operands = 0;
                for (int k = 1; k < w.length; k++) {
                    if (w[k].matches("-[fsw]")) { k++; continue; }
                    if (!w[k].startsWith("-")) operands++;
                }
                return operands <= 1;
            }
            case "git": {
                if (!a1.matches("status|log|remote|diff|rev-parse|branch|config")) return false;   /* -c, -C, --exec-path … before it: refused */
                for (String x : w) if (x.startsWith("--output") || x.equals("--ext-diff") || x.startsWith("--exec") || x.equals("--textconv")) return false;
                if ("config".equals(a1)) return "--get".equals(a2);
                if ("remote".equals(a1)) return w.length == 2 || a2.matches("-v|--verbose|get-url|show");
                if ("branch".equals(a1)) {
                    boolean list = false;
                    for (int k = 2; k < w.length; k++) {
                        if (w[k].matches("-l|--list")) { list = true; continue; }
                        if (w[k].matches("-a|-r|-v|-vv|--all|--remotes|--verbose|--show-current|--merged|--no-merged|--contains|--no-color|--color")) continue;
                        if (w[k].startsWith("-") || !list) return false;          /* -D, -m, -u …, or a name: creates or changes a branch */
                    }
                }
                return true;
            }
            case "logcat": for (String x : w) if (x.matches("-[cfGPrn].*|--(clear|file|buffer-size|prune|rotate-kbytes|rotate-count).*")) return false; return true;
            case "vulkaninfo": for (int k = 1; k < w.length; k++) if (!w[k].matches("--summary|-s")) return false; return true;
            case "ip": for (String x : w) if (x.matches("add|del|delete|set|flush|change|replace|append|prepend|save|restore|exec|-b|-batch|-force|up|down")) return false; return true;
            case "mount": return w.length == 1;                                    /* mount alone lists; anything more mounts */
            case "date": for (int k = 1; k < w.length; k++) if (w[k].matches("-s|--set.*") || w[k].matches("[0-9].*")) return false; return true;
            case "dmesg": for (String x : w) if (x.matches("-[cCDEn].*|--(clear|read-clear|console-\\w*).*")) return false; return true;
            case "node": return a1.matches("--version|-v");
            case "npm": return a1.matches("--version|-v|ls");
            case "pip": return a1.matches("check|--version|list|show");
            case "python": case "python3":   /* the version, or the one fixed probe Parallel's doctor runs: where Python and its prefix are */
                return a1.matches("--version|-V") || whole.matches("python3? -c ['\"]?import sys; print\\(sys\\.executable\\); print\\(sys\\.prefix\\)['\"]?");
            case "gh": return "auth".equals(a1) && "status".equals(a2);
            case "pkg": return a1.matches("search|show|list-installed|files");
            case "apt": return a1.matches("list|show|search|policy");
            case "apt-cache": return a1.matches("show|search|policy");
            case "dpkg": return a1.matches("-s|-l|-L|--audit");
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
