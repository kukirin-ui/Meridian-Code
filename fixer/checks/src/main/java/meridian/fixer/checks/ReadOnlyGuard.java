package meridian.fixer.checks;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Says whether a shell script only reads. A check may run only when it does; a fix that does not is shown for review
 * before it runs. Deny by default: every command of every pipe and list must be on the allowlist with arguments it
 * allows; anything that writes (a redirection to a file, tee, sed -i, find -delete/-exec), runs something else
 * (eval, env/command/xargs/busybox with a program, a program named by a variable) or names a program by path is refused.
 *
 * The old guard (Parallel, meridian-diag.js readOnlyCommand) let "env rm …", "command rm …", "sed -i" and "> file"
 * through; each of those is a test here. A second round closed what an allowlisted program can still do with its own
 * options (GTFOBins' file-write and command capabilities; the OpenClaw safe-bins advisory GHSA-4685-c5cp-vp95, where
 * "sort -o" made a sorter a file writer): 2> file and &> file, process substitution, commands inside if/for/while/{ }
 * (those lines used to be skipped whole), an assignment before a command or to PATH/LD_*, sort -o, uniq in out,
 * git --output/--ext-diff/branch -D/remote add, logcat -f, ip … set/add/flush and ip netns exec (which launches another program), mount with options, date -s, dmesg -c,
 * awk pipes/getline/print >/-f, sed e/w (s///e, s///w, 1e, w file, -f) and vulkaninfo --json/-o.
 *
 * A third round reads the script the way the shell expands it (expand): a command substitution $( ) runs its own script,
 * also inside double quotes ("$(rm x)" went through the second round), so it is judged like a script of its own; a
 * backtick and a process substitution are refused; arithmetic $(( )) may only name variables this script sets to numbers
 * (bash evaluates a variable's text as an expression, and a[$(cmd)] in it runs cmd); ${x:=…} may not set PATH or the
 * like. A value the shell fills in (a variable, a substitution) can be any word, also an option (f=-delete; find . $f), so
 * a program whose options can write or run takes such a value only after "--", where it is an operand.
 */
public final class ReadOnlyGuard {
    private ReadOnlyGuard() { }

    private static final Pattern ALLOWED = Pattern.compile(
        "ls|cat|head|tail|pwd|id|type|find|grep|git|ip|ping|getprop|df|free|ps|uname|date|file|du|awk|sed|cut|tr|wc|which|ss|"
        + "netstat|whoami|printenv|env|strings|od|hexdump|echo|printf|mount|logcat|dmesg|node|npm|pip|gh|pkg|apt|apt-cache|dpkg|"
        + "vulkaninfo|test|true|false|command|sort|uniq|stat|readlink|basename|dirname|nproc|getconf|python|python3|"
        + "pgrep|nm|sleep|exit|\\[|:|adb|readelf|java|javac|cmake|clang|clang\\+\\+|gcc|g\\+\\+|go|rustc|cargo|llama-server|llama-cli");
    /** programs whose options can write a file or run another program: a value the shell fills in only after "--" */
    private static final Pattern OPTION_SENSITIVE = Pattern.compile(
        "sed|awk|find|sort|uniq|git|logcat|vulkaninfo|ip|mount|date|dmesg|node|npm|pip|python|python3|gh|pkg|apt|apt-cache|dpkg|"
        + "command|env|file|adb");
    /** words that open or continue a compound command: stripped off the front, the command after them is checked */
    private static final Pattern LEAD = Pattern.compile("^(?:(?:if|then|else|elif|do|while|until|!|time)(?:\\s+|$)|\\{(?:\\s+|$)|\\(\\s*)");
    /** words that only close one: nothing to run */
    private static final Pattern CLOSE = Pattern.compile("^(?:fi|done|esac|\\}|\\)|then|else|do)$");
    /** a for loop's head (its words are data) and a case head */
    private static final Pattern HEAD = Pattern.compile("^(?:for\\s+[A-Za-z_][A-Za-z0-9_]*(?:\\s+in\\b.*)?|case\\s+\\S+\\s+in)$");
    private static final Pattern NAME_EQ = Pattern.compile("^([A-Za-z_][A-Za-z0-9_]*)=");
    /** variables that change which program runs or how one behaves: never assigned by a check */
    private static final Pattern SENSITIVE = Pattern.compile("PATH|IFS|ENV|BASH_ENV|SHELL|HOME|PREFIX|TMPDIR|PAGER|EDITOR|VISUAL|PROMPT_COMMAND|LD_\\w*|GIT_\\w*|NODE_\\w*|PYTHON\\w*|PERL\\w*|TERMUX_\\w*");
    private static final Pattern SED_FLAG = Pattern.compile("s(.)(?:\\\\.|(?!\\1).)*\\1(?:\\\\.|(?!\\1).)*\\1[gpIiMm0-9]*[ewW]");
    private static final Pattern SED_CMD = Pattern.compile("(?:^|[;{\\n'\"\\s])(?:\\d+|\\$|/(?:\\\\.|[^/])*/)?(?:,(?:\\d+|\\$|/(?:\\\\.|[^/])*/))?\\s*!?\\s*[ewW](?:\\s|$|['\";}])");
    /** what a substitution becomes once it is judged: a word nobody can run, never on the allowlist */
    private static final String SUB = "__sub__";
    private static final Pattern DIRS = Pattern.compile("\\$(?:\\{(?:HOME|PREFIX|TMPDIR)\\}|(?:HOME|PREFIX|TMPDIR)\\b)");
    private static final String DIR = "/__dir__";
    private static final Pattern REDIRECT_OK = Pattern.compile("[0-9]*>&[0-9]+|(?:[0-9]*|&)>\\s*/dev/null\\b");

    public static boolean readOnly(String script) { return readOnly(script, 0); }

    private static boolean readOnly(String script, int depth) {
        if (script == null || script.trim().isEmpty()) return true;
        if (depth > 6) return false;
        String text = expand(script.replace("\r", ""), script, depth);
        if (text == null) return false;
        /* any redirection into a file writes; only 2>&1-style and > /dev/null are allowed (after a digit or & too) */
        if (REDIRECT_OK.matcher(unquoted(text)).replaceAll("").contains(">")) return false;
        for (String raw : text.split("\n")) {
            String line = raw.replaceAll("(^|\\s)#.*$", "").trim();
            if (line.isEmpty()) continue;
            for (String part : segments(line)) {
                if (!segmentAllowed(part)) return false;
            }
        }
        return true;
    }

    /** the text with every quoted string replaced by "" (what the shell reads as syntax) */
    private static String unquoted(String t) { return t.replaceAll("\"(?:\\\\.|[^\"\\\\])*\"|'[^']*'", "\"\""); }

    /**
     * The script with each expansion judged and replaced: $(…) by SUB when its own script only reads, $((…)) by 0 when
     * it is plain arithmetic on numbers, ${…} by SUB. Null when one of them can change something: a substitution that
     * does not only read, a backtick (also inside double quotes), a process substitution, arithmetic on a variable the
     * script does not set to a number, ${X:=…} on a sensitive name.
     */
    static String expand(String t, String whole, int depth) {
        StringBuilder out = new StringBuilder();
        char quote = 0;
        for (int k = 0; k < t.length(); k++) {
            char ch = t.charAt(k), next = k + 1 < t.length() ? t.charAt(k + 1) : 0;
            if (quote == '\'') { out.append(ch); if (ch == '\'') quote = 0; continue; }
            if (ch == '\\') { out.append(ch); if (next != 0) { out.append(next); k++; } continue; }
            if (ch == '`') return null;
            if (quote == 0 && ch == '\'') { quote = '\''; out.append(ch); continue; }
            if (ch == '"') { quote = quote == '"' ? 0 : '"'; out.append(ch); continue; }
            if (quote == 0 && (ch == '<' || ch == '>') && next == '(') return null;          /* <( ) >( ): runs a command */
            if (ch == '$' && next == '(') {
                if (k + 2 < t.length() && t.charAt(k + 2) == '(') {                        /* $(( arithmetic )) */
                    int end = t.indexOf("))", k + 3);
                    if (end < 0 || !arithmeticSafe(t.substring(k + 3, end), whole)) return null;
                    out.append('0'); k = end + 1; continue;
                }
                int end = closing(t, k + 2, '(', ')');
                if (end < 0 || !readOnly(t.substring(k + 2, end), depth + 1)) return null;
                out.append(SUB); k = end; continue;
            }
            if (ch == '$' && next == '{') {
                int end = closing(t, k + 2, '{', '}');
                if (end < 0) return null;
                String body = t.substring(k + 2, end);
                Matcher n = Pattern.compile("^!?([A-Za-z_][A-Za-z0-9_]*|[@*#?$!0-9-])").matcher(body);
                if (!n.find()) return null;
                String op = body.substring(n.end());
                if (op.matches(":?=.*") && SENSITIVE.matcher(n.group(1)).matches()) return null;
                if (op.length() > 0 && expand(op, whole, depth) == null) return null;       /* a default word with $( ) in it */
                out.append(SUB); k = end; continue;
            }
            out.append(ch);
        }
        return quote == 0 ? out.toString() : null;                                           /* an open quote: not a script we can read */
    }

    /** the index of the bracket closing the one opened just before from, past quotes and nested brackets; -1 if none */
    private static int closing(String t, int from, char open, char close) {
        int level = 1; char quote = 0;
        for (int k = from; k < t.length(); k++) {
            char ch = t.charAt(k);
            if (quote == '\'') { if (ch == '\'') quote = 0; continue; }
            if (ch == '\\') { k++; continue; }
            if (quote == '"') { if (ch == '"') quote = 0; continue; }
            if (ch == '\'' || ch == '"') { quote = ch; continue; }
            if (ch == open) level++;
            else if (ch == close && --level == 0) return k;
        }
        return -1;
    }

    /** $(( … )): numbers, operators and variables this script sets only to numbers (or to arithmetic of the same kind) */
    private static boolean arithmeticSafe(String expr, String whole) {
        if (!expr.matches("[A-Za-z0-9_\\s+\\-*/%<>=!&|?:(),^~]*")) return false;
        Matcher v = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*").matcher(expr);
        while (v.find()) {
            String name = v.group();
            Matcher a = Pattern.compile("(?:^|[\\s;&|(])" + name + "=(\\S*)").matcher(whole);
            boolean any = false;
            while (a.find()) {
                any = true;
                String val = a.group(1).replaceAll(";$", "");
                if (!val.matches("-?\\d+") && !val.startsWith("$((")) return false;
            }
            if (!any) return false;
        }
        return true;
    }

    /** one word of a command: as written, and as the program receives it (quotes gone); filled in when the shell fills it */
    static final class Word {
        final String raw, value; final boolean filled;
        Word(String raw, String value, boolean filled) { this.raw = raw; this.value = value; this.filled = filled; }
    }

    /** the words of one command, split at blanks outside quotes */
    static List<Word> words(String p) {
        List<Word> out = new ArrayList<>();
        StringBuilder raw = new StringBuilder(), val = new StringBuilder();
        char quote = 0; boolean filled = false;
        for (int k = 0; k <= p.length(); k++) {
            char ch = k < p.length() ? p.charAt(k) : ' ';
            if (quote == 0 && Character.isWhitespace(ch)) {
                if (raw.length() > 0) out.add(new Word(raw.toString(), val.toString(), filled || val.indexOf(SUB) >= 0));
                raw.setLength(0); val.setLength(0); filled = false;
                continue;
            }
            raw.append(ch);
            if (quote == '\'') { if (ch == '\'') quote = 0; else val.append(ch); continue; }
            if (ch == '\\' && k + 1 < p.length()) { raw.append(p.charAt(k + 1)); val.append(p.charAt(k + 1)); k++; continue; }
            if (ch == '"') { quote = quote == '"' ? 0 : '"'; continue; }
            if (quote == 0 && ch == '\'') { quote = '\''; continue; }
            if (ch == '$') {
                /* Termux's own folders ($HOME, $PREFIX, $TMPDIR, never set by a check: SENSITIVE) are absolute paths, never an option */
                Matcher dir = DIRS.matcher(p.substring(k));
                if (dir.lookingAt() && val.length() == 0) { val.append(DIR); raw.append(p, k + 1, k + dir.end()); k += dir.end() - 1; continue; }
                filled = true;
            }
            if (quote == 0 && (ch == '*' || ch == '?' || ch == '[') && raw.length() > 1) filled = true;   /* a glob: the names it matches */
            val.append(ch);
        }
        return out;
    }

    /** one command of a list: its compound-command words stripped, then assignments alone or an allowed command */
    static boolean segmentAllowed(String part) {
        String p = part.trim();
        for (boolean more = true; more; ) {
            more = false;
            Matcher m = LEAD.matcher(p);
            if (m.find() && m.end() > 0) { p = p.substring(m.end()).trim(); more = true; }
            while (p.endsWith(")") || p.endsWith("}")) { p = p.substring(0, p.length() - 1).trim(); more = true; }
        }
        if (p.isEmpty() || CLOSE.matcher(p).matches() || HEAD.matcher(p).matches()) return true;
        List<Word> w = new ArrayList<>();
        List<Word> all = words(p);
        for (int k = 0; k < all.size(); k++) {                                  /* redirections are judged above, not words */
            String r = all.get(k).raw;
            if (REDIRECT_OK.matcher(r).matches() || r.matches("[0-9]*>&[0-9]+") || r.matches("(?:[0-9]*|&)>/dev/null")) continue;
            if (r.matches("[0-9]*>|&>|>")) { k++; continue; }                       /* > /dev/null, written apart */
            if (r.equals("<")) { k++; continue; }                                    /* < file: reads it */
            if (r.startsWith("<") && !r.startsWith("<<")) continue;
            w.add(all.get(k));
        }
        if (w.isEmpty()) return true;
        if (NAME_EQ.matcher(w.get(0).raw).find()) {                              /* X=1 (alone): a shell variable */
            for (Word x : w) {
                Matcher a = NAME_EQ.matcher(x.raw);
                if (!a.find()) return false;                                         /* X=1 cmd: an assignment before a command */
                if (SENSITIVE.matcher(a.group(1)).matches()) return false;          /* PATH=…, LD_PRELOAD=…: changes what later runs */
            }
            return true;
        }
        if (w.get(0).filled) return false;                                          /* $p, "$(…)": a program nobody can name */
        String first = w.get(0).value;
        if (OPTION_SENSITIVE.matcher(first).matches()) {
            boolean ends = false;
            for (int k = 1; k < w.size(); k++) {
                if (w.get(k).value.equals("--") && !w.get(k).filled) { ends = true; continue; }
                if (w.get(k).filled && !ends) return false;                          /* f=-delete; find . $f */
            }
        }
        String[] v = new String[w.size()];
        for (int k = 0; k < v.length; k++) v[k] = w.get(k).value;
        return commandAllowed(v, p);
    }

    static boolean commandAllowed(String[] w) { return commandAllowed(w, String.join(" ", w)); }

    /** Only read-only address/route/link queries are admitted; ip netns exec runs another program. */
    private static boolean ipReadOnly(String[] w) {
        if (w.length == 1) return true;
        int k = 1;
        while (k < w.length && w[k].matches("-4|-6|-br|-brief|-o|-oneline|-s|-stats|-statistics|-d|-details|-h|-human|-j|-json|-n|-numeric|-r|-resolve")) k++;
        if (k >= w.length) return false;
        String object = w[k++];
        if (object.equals("a")) object = "addr";
        if (!object.matches("addr|address|route|link|neigh|neighbor|rule")) return false;
        if (k == w.length) return true;
        return w[k].matches("show|list|get|help");
    }

    static boolean commandAllowed(String[] w, String whole) {
        String first = w[0];
        String a1 = w.length > 1 ? w[1] : "", a2 = w.length > 2 ? w[2] : "";
        if (first.contains("/") || first.startsWith("\\")) return false;          /* /system/bin/rm, \\rm: a program by path or unaliased */
        if (!ALLOWED.matcher(first).matches()) return false;
        switch (first) {
            case "command": return "-v".equals(a1) && w.length >= 3;
            case "env": return w.length == 1;                                      /* env with a program runs that program */
            case "sed":
                for (String x : w) if (x.startsWith("-i") || x.startsWith("--in-place") || x.equals("-f") || x.startsWith("--file") || x.matches("w\\s.*")) return false;
                return !SED_FLAG.matcher(whole).find() && !SED_CMD.matcher(whole.substring(3)).find();   /* s///e, s///w, 1e cmd, w file */
            case "awk": {
                String prog = null;
                for (int k = 1; k < w.length; k++) {
                    String x = w[k];
                    if (x.equals("-f") || x.startsWith("--file") || x.equals("-E") || x.startsWith("--exec") || x.startsWith("-l") || x.startsWith("--load") || x.startsWith("-i") || x.startsWith("--include")) return false;
                    if (x.equals("-F") || x.equals("-v")) { k++; continue; }
                    if (x.startsWith("-") && prog == null) continue;
                    if (prog == null) { prog = x; break; }
                }
                if (prog == null) return false;
                String code = prog.replaceAll("\"(?:\\\\.|[^\"\\\\])*\"", "\"\"");    /* the program's own strings are data */
                if (Pattern.compile("\\bsystem\\s*\\(").matcher(code).find() || code.contains("|") || code.contains("@load") || code.contains("@include") || code.contains("getline")) return false;
                return !Pattern.compile("\\bprintf?\\b[^;}]*>").matcher(code).find();                          /* print > file */
            }
            case "find": for (String x : w) if (x.matches("-(delete|exec|execdir|ok|okdir|fprint\\w*|fls)")) return false; return true;
            case "sort": for (String x : w) if (x.startsWith("-o") || x.startsWith("--output") || x.startsWith("-T") || x.startsWith("--temporary-directory") || x.startsWith("--compress-program")) return false; return true;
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
            case "ip": return ipReadOnly(w);
            case "mount": return w.length == 1;                                    /* mount alone lists; anything more mounts */
            case "date": for (int k = 1; k < w.length; k++) if (w[k].matches("-s|--set.*") || w[k].matches("[0-9].*")) return false; return true;
            case "dmesg": for (String x : w) if (x.matches("-[cCDEn].*|--(clear|read-clear|console-\\w*).*")) return false; return true;
            case "file": for (String x : w) if (x.matches("-C|--compile|-[a-zA-Z]*C[a-zA-Z]*")) return false; return true;   /* -C writes a magic file */
            case "node": return a1.matches("--version|-v");
            case "npm": return a1.matches("--version|-v|ls");
            case "pip": return a1.matches("check|--version|list|show");
            case "python": case "python3":   /* the version, or the one fixed probe Parallel's doctor runs: where Python and its prefix are */
                return a1.matches("--version|-V") || whole.matches("python3? -c ['\"]?import sys; print\\(sys\\.executable\\); print\\(sys\\.prefix\\)['\"]?");
            case "gh": return "auth".equals(a1) && "status".equals(a2);
            case "pkg": return a1.matches("search|show|list-installed|files");
            case "apt": return a1.matches("list|show|search|policy");
            case "apt-cache": return a1.matches("show|search|policy");
            case "dpkg": return a1.matches("-s|-l|-L|-S|--audit|--search|--listfiles|--status|--list");
            case "adb": return w.length == 2 && "version".equals(a1);             /* devices starts adb's server */
            /* a toolchain's own version, and nothing else: the program runs, but only to print what it is (Diagnose's
               "Show the installed versions"); java and javac also answer the old single-dash form */
            case "java": case "javac": return w.length == 2 && a1.matches("-version|--version");
            case "cmake": case "clang": case "clang++": case "gcc": case "g++": case "go": case "rustc": case "cargo": case "llama-server": case "llama-cli":
                return w.length == 2 && a1.matches("--version|version") && ("go".equals(w[0]) == "version".equals(a1));
            case "readelf": return true;   /* a static ELF reader: it writes nothing and runs nothing */
            case "[": return "]".equals(w[w.length - 1]);
            case "exit": return w.length <= 2;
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
