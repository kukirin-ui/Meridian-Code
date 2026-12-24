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
 *
 * A fourth round (an outside audit, 24.12.2026) stopped naming what a tool may not do and names what it may: sed, awk, sort, date,
 * logcat, dmesg and ss are read option by option, joined letters too (sort -uo, sed -ni, dmesg -Tc), and a sed or awk program is read
 * by its own grammar. Quotes, comments and joined lines are now one scan (clean, segments), so a quote or a line end cannot hide a
 * command from one step that another step believes it saw. $'…', {a,b}, ${!x}, ${x@P} and a subscript or an offset that is not a number are refused:
 * each of them is a word, or a command, only the shell sees.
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
    /** what a substitution becomes once it is judged: a word nobody can run, never on the allowlist */
    private static final String SUB = "__sub__";
    private static final Pattern DIRS = Pattern.compile("\\$(?:\\{(?:HOME|PREFIX|TMPDIR)\\}|(?:HOME|PREFIX|TMPDIR)\\b)");
    private static final String DIR = "/__dir__";
    private static final Pattern REDIRECT_OK = Pattern.compile("(?:[0-9]*>&[0-9]+|(?:[0-9]*|&)>\\s*/dev/null)(?=$|[\\s;|&)])");

    public static boolean readOnly(String script) { return readOnly(script, 0); }

    private static boolean readOnly(String script, int depth) {
        if (script == null || script.trim().isEmpty()) return true;
        if (depth > 6) return false;
        String plain = clean(script);
        if (plain == null) return false;
        String text = expand(plain, plain, depth);
        if (text == null) return false;
        /* any redirection into a file writes; only 2>&1-style and > /dev/null are allowed (after a digit or & too) */
        if (REDIRECT_OK.matcher(unquoted(text)).replaceAll("").contains(">")) return false;
        for (String part : segments(text)) if (!segmentAllowed(part)) return false;
        return true;
    }

    /** the script without its comments and with its joined lines (\\ at the end) joined; null for $'…' and $"…", whose text only the shell knows */
    private static String clean(String script) {
        String t = script.replace("\r", "");
        StringBuilder out = new StringBuilder();
        char quote = 0;
        for (int k = 0; k < t.length(); k++) {
            char ch = t.charAt(k), next = k + 1 < t.length() ? t.charAt(k + 1) : 0;
            if (quote == '\'') { out.append(ch); if (ch == '\'') quote = 0; continue; }
            if (ch == '\\') { if (next == '\n') { k++; continue; } out.append(ch); if (next != 0) out.append(next); k++; continue; }
            if (quote == 0 && ch == '$' && (next == '\'' || next == '"')) return null;
            if (quote == 0 && ch == '#' && (out.length() == 0 || " \t\n;|&(".indexOf(out.charAt(out.length() - 1)) >= 0)) {
                while (k + 1 < t.length() && t.charAt(k + 1) != '\n') k++;
                continue;
            }
            if (ch == '"') quote = quote == '"' ? 0 : '"'; else if (ch == '\'' && quote == 0) quote = '\'';
            out.append(ch);
        }
        return out.toString();
    }

    /** the text with every quoted string replaced by "" (what the shell reads as syntax) */
    private static String unquoted(String t) {
        StringBuilder out = new StringBuilder();
        char quote = 0;
        for (int k = 0; k < t.length(); k++) {
            char ch = t.charAt(k);
            if (quote == 0 && ch == '\\') { out.append("\\_"); k++; continue; }
            if (quote == '"' && ch == '\\') { k++; continue; }
            if (quote != 0) { if (ch == quote) quote = 0; continue; }
            if (ch == '\'' || ch == '"') { quote = ch; out.append("\"\""); continue; }
            out.append(ch);
        }
        return out.toString();
    }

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
                    if (end < 0 || !arithmeticSafe(t.substring(k + 3, end), whole, t.equals(whole) ? k : 0)) return null;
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
                Matcher n = Pattern.compile("^#?([A-Za-z_][A-Za-z0-9_]*|[@*#?$!0-9-])").matcher(body);
                if (!n.find()) return null;
                String op = body.substring(n.end());
                if (op.matches(":?=.*") && SENSITIVE.matcher(n.group(1)).matches()) return null;
                if (op.length() > 0 && ":=?+-#%/^,@[".indexOf(op.charAt(0)) < 0) return null;         /* ${!x}: the text in x becomes the name */
                if (op.startsWith("@")) return null;                                         /* ${x@P}: the value is expanded like a script */
                if (op.startsWith("[") && !op.matches("(?s)\\[(?:[0-9]+|[@*])\\].*")) return null;   /* a subscript is arithmetic: it runs a[$(…)] */
                if (op.matches("(?s):[^-=?+].*") && !op.matches(":\\s*(?:[0-9]+|\\(?-[0-9]+\\)?)(?::\\s*-?[0-9]+)?")) return null;   /* so is an offset */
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

    /**
     * $(( … )): numbers, operators and variables this script itself sets to a number before this place, always and only to numbers (or to
     * arithmetic of the same kind). A name the script only prints, or sets on one branch, may still come from outside, with any text in it.
     */
    private static boolean arithmeticSafe(String expr, String whole, int at) {
        if (!expr.matches("[A-Za-z0-9_\\s+\\-*/%<>=!&|?:(),^~]*")) return false;
        String seen = blanked(whole);
        Matcher v = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*").matcher(expr);
        while (v.find()) {
            String name = v.group();
            Matcher a = Pattern.compile("(?:^|[\\s;&|(])" + name + "=").matcher(seen);
            boolean surely = false;
            while (a.find()) {
                int from = a.end(), to = from;
                if (whole.startsWith("$((", from)) { to = whole.indexOf("))", from); if (to < 0) return false; to += 2; }
                else while (to < whole.length() && (Character.isDigit(whole.charAt(to)) || to == from && whole.charAt(to) == '-')) to++;
                if (to == from || to < whole.length() && " \t\n;&|)".indexOf(whole.charAt(to)) < 0) return false;
                String before = seen.substring(0, a.end() - name.length() - 1);
                if (from < at && before.matches("(?s)(?:.*[\\n;])?[ \\t]*") && blocks(before) == 0) surely = true;
            }
            if (!surely) return false;
        }
        return true;
    }

    /** the same length, with a blank for each sign inside quotes */
    private static String blanked(String t) {
        StringBuilder out = new StringBuilder(t);
        char quote = 0;
        for (int k = 0; k < t.length(); k++) {
            char ch = t.charAt(k);
            if (ch == '\\' && quote != '\'') { if (quote != 0) out.setCharAt(k, '_'); if (++k < t.length()) out.setCharAt(k, '_'); continue; }
            if (quote == 0) { if (ch == '\'' || ch == '"') { quote = ch; out.setCharAt(k, '_'); } }
            else { out.setCharAt(k, '_'); if (ch == quote) quote = 0; }
        }
        return out.toString();
    }

    /** how many if, loops, cases, groups and subshells are open at the end of the text */
    private static int blocks(String t) {
        int n = 0;
        Matcher m = Pattern.compile("(?<![\\w$-])(?:(if|for|while|until|case)|(fi|done|esac))(?![\\w=-])|([({])|([)}])").matcher(t);
        while (m.find()) n += m.group(1) != null || m.group(3) != null ? 1 : -1;
        return n;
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
            if (quote == 0 && (ch == '*' || ch == '?' || ch == '[' && raw.length() > 1)) filled = true;   /* a glob: the names it matches */
            if (quote == 0 && ch == '{' && k + 1 < p.length() && !Character.isWhitespace(p.charAt(k + 1))) filled = true;                /* {-delete,x}: two words */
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
        if (p.isEmpty() || CLOSE.matcher(p).matches()) return true;
        if (HEAD.matcher(p).matches()) return !p.matches("(?s)for\\s+(?:" + SENSITIVE.pattern() + ")(?:\\s.*)?");   /* for PATH in … sets it */
        List<Word> w = new ArrayList<>();
        List<Word> all = words(p);
        for (int k = 0; k < all.size(); k++) {                                  /* redirections are judged above, not words */
            String r = all.get(k).raw;
            if (REDIRECT_OK.matcher(r).matches() || r.matches("[0-9]*>&[0-9]+") || r.matches("(?:[0-9]*|&)>/dev/null")) continue;
            if (r.matches("[0-9]*>|&>")) {                                          /* > /dev/null, written apart */
                if (k + 1 >= all.size() || !all.get(++k).raw.equals("/dev/null")) return false;
                continue;
            }
            if (r.equals("<")) { k++; continue; }                                    /* < file: reads it */
            if (r.startsWith("<") && !r.startsWith("<<")) continue;
            if (r.matches("(?:[0-9]*|&)?>.*")) return false;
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
        for (int k = 0; k < v.length; k++) v[k] = w.get(k).filled ? SUB + w.get(k).value : w.get(k).value;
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
            case "sed": {
                List<String> programs = new ArrayList<>();
                List<String> rest = options(w, "nErsuz", "l", "e", programs, "--(?:quiet|silent|regexp-extended|separate|unbuffered|null-data|posix)");
                if (rest == null) return false;
                if (programs.isEmpty()) { if (rest.isEmpty()) return false; programs.add(rest.get(0)); }
                for (String x : programs) if (!sedReads(x)) return false;
                return true;
            }
            case "awk": {
                List<String> programs = new ArrayList<>();
                List<String> rest = options(w, "", "Fv", "e", programs, "--version");
                if (rest == null) return false;
                if (programs.isEmpty()) { if (rest.isEmpty()) return false; programs.add(rest.get(0)); }
                for (String x : programs) if (!awkReads(x)) return false;
                return true;
            }
            case "ss": return options(w, "naltupxw046emorisbHOQZz", "fA", "", null, "--(?:numeric|all|listening|tcp|udp|unix|processes|summary|no-header|extended|info)") != null;   /* -K closes sockets, -D writes a file */
            case "test": case "[":
                for (String x : w) if (x.equals("-v")) return false;                      /* -v 'a[$(…)]' runs it */
                return first.equals("test") || "]".equals(w[w.length - 1]);
            case "printf": return !a1.startsWith("-v");                                   /* -v PATH: sets a variable */
            case "nm": for (String x : w) if (x.startsWith("--pl")) return false; return true;    /* --plugin loads code */
            case "find": for (String x : w) if (x.matches("-(delete|exec|execdir|ok|okdir|fprint\\w*|fls)")) return false; return true;
            case "sort": return options(w, "bdfgiMhnRrVcCmsuz", "ktS", "", null,
                "--(?:numeric-sort|reverse|unique|human-numeric-sort|version-sort|general-numeric-sort|month-sort|ignore-case|ignore-leading-blanks|dictionary-order|stable|zero-terminated|check|merge|(?:key|field-separator|buffer-size|parallel)=.*)") != null;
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
                for (String x : w) if (x.matches("--(?:ou|ext|exe|textc).*") || x.startsWith(SUB)) return false;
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
            case "logcat": return options(w, "dDLsS", "bemtTv", "", null, "--(?:dump|last|dividers|statistics|(?:pid|uid|buffer|format|regex|max-count)=.*)") != null;
            case "vulkaninfo": for (int k = 1; k < w.length; k++) if (!w[k].matches("--summary|-s")) return false; return true;
            case "ip": return ipReadOnly(w);
            case "mount": return w.length == 1;                                    /* mount alone lists; anything more mounts */
            case "date": {
                List<String> rest = options(w, "uR", "dr", "I", new ArrayList<>(), "--(?:utc|universal|rfc-email|iso-8601(?:=.*)?|rfc-3339=.*|date=.*|reference=.*)");
                if (rest == null || rest.size() > 1) return false;
                return rest.isEmpty() || rest.get(0).startsWith("+");                       /* a bare number sets the clock */
            }
            case "dmesg": { List<String> rest = options(w, "TtxrkudePSLH", "lf", "", null, "--(?:ctime|notime|decode|raw|kernel|userspace|show-delta|reltime|nopager|(?:level|facility|time-format|color)=.*)"); return rest != null && rest.isEmpty(); }
            case "file": for (String x : w) if (x.matches("--co.*|-[a-zA-Z]*C[a-zA-Z]*")) return false; return true;   /* -C writes a magic file */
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
            case "exit": return w.length <= 2;
            default: return true;
        }
    }

    /**
     * A command's words read option by option, joined letters too: flags stand alone, takes needs a word (joined or the next one), program needs
     * one that is a program itself (collected in programs), long is what may follow "--". The operands, or null when a word is not one of these.
     */
    private static List<String> options(String[] w, String flags, String takes, String program, List<String> programs, String longs) {
        List<String> rest = new ArrayList<>();
        boolean end = false;
        for (int k = 1; k < w.length; k++) {
            String x = w[k];
            if (end || !x.startsWith("-") || x.equals("-")) { rest.add(x); continue; }
            if (x.equals("--")) { end = true; continue; }
            if (x.startsWith("--")) { if (!x.matches("(?s)" + longs)) return null; continue; }
            for (int c = 1; c < x.length(); c++) {
                char o = x.charAt(c);
                if (flags.indexOf(o) >= 0) continue;
                boolean code = program.indexOf(o) >= 0;
                if (!code && takes.indexOf(o) < 0) return null;
                String value = x.substring(c + 1);
                if (o == 'I') { programs.add(value); break; }                                /* date -I[FMT]: never the next word */
                if (value.isEmpty()) { if (k + 1 >= w.length) return null; value = w[++k]; }
                if (code) programs.add(value);
                break;
            }
        }
        return rest;
    }

    /** a sed program read command by command: what edits or prints the stream passes; e, w, W, s///e, s///w and what is not read here do not */
    static boolean sedReads(String program) {
        String p = program;
        if (p.contains(SUB)) return false;
        int k = 0, n = p.length();
        while (k < n) {
            char ch = p.charAt(k);
            if (Character.isWhitespace(ch) || ch == ';' || ch == '{' || ch == '}') { k++; continue; }
            if (ch == '#') { while (k < n && p.charAt(k) != '\n') k++; continue; }
            for (int side = 0; side < 2; side++) {                                            /* an address, or two */
                if (side == 1) { while (k < n && p.charAt(k) == ' ') k++; if (k >= n || p.charAt(k) != ',') break; k++; while (k < n && p.charAt(k) == ' ') k++; }
                if (k < n && (p.charAt(k) == '/' || p.charAt(k) == '\\')) {
                    char d = p.charAt(k); if (d == '\\') { if (++k >= n) return false; d = p.charAt(k); }
                    k = past(p, k + 1, d); if (k < 0) return false;
                    while (k < n && (p.charAt(k) == 'I' || p.charAt(k) == 'M')) k++;
                } else while (k < n && "0123456789$+~".indexOf(p.charAt(k)) >= 0) k++;
            }
            while (k < n && (p.charAt(k) == ' ' || p.charAt(k) == '!')) k++;
            if (k >= n) return false;
            char c = p.charAt(k++);
            if (c == '{') continue;
            if (c == 's' || c == 'y') {
                if (k >= n) return false;
                char d = p.charAt(k); if (Character.isWhitespace(d) || d == '\\') return false;
                k = past(p, k + 1, d); if (k < 0) return false;
                k = past(p, k, d); if (k < 0) return false;
                while (k < n && (c == 's' ? "gpIiMm0123456789" : "").indexOf(p.charAt(k)) >= 0) k++;
            } else if (c == 'a' || c == 'i' || c == 'c' || c == ':' || c == 'b' || c == 't' || c == 'T' || c == 'r' || c == 'R') {
                while (k < n && p.charAt(k) != '\n') { if (p.charAt(k) == '\\') k++; k++; }       /* its text, label or file goes to the line's end */
                continue;
            } else if ("dDgGhHlnNpPxz=".indexOf(c) < 0) {
                if (c != 'q' && c != 'Q') return false;
                while (k < n && (Character.isDigit(p.charAt(k)) || p.charAt(k) == ' ')) k++;
            }
            while (k < n && (p.charAt(k) == ' ' || p.charAt(k) == '\t')) k++;
            if (k < n && ";}\n#".indexOf(p.charAt(k)) < 0) return false;
        }
        return true;
    }
    /** just past the next d that is not escaped and not in a [set]; -1 if there is none */
    private static int past(String p, int k, char d) {
        for (; k < p.length(); k++) {
            char ch = p.charAt(k);
            if (ch == '\\') { k++; continue; }
            if (ch == d) return k + 1;                                                      /* sed itself ends here inside a [set] too for s; the stricter reading */
            if (ch == '\n' && d != '\n') return -1;
        }
        return -1;
    }

    /** an awk program read past its strings and patterns: nothing runs, nothing is written, nothing is read from a command */
    static boolean awkReads(String p) {
        if (p.contains(SUB)) return false;
        StringBuilder code = new StringBuilder();
        for (int k = 0; k < p.length(); k++) {
            char ch = p.charAt(k);
            if (ch == '#') { while (k < p.length() && p.charAt(k) != '\n') k++; code.append('\n'); continue; }
            boolean pattern = ch == '/' && !code.toString().matches("(?s).*[\\w)\\]$\"][ \\t]*");
            if (ch == '"' || pattern) {
                int e = past(p, k + 1, ch); if (e < 0) return false;
                code.append("\"\""); k = e - 1; continue;
            }
            code.append(ch);
        }
        String c = code.toString();
        if (c.indexOf('|') >= 0 && Pattern.compile("(?<!\\|)\\|(?!\\|)").matcher(c).find()) return false;
        if (c.contains("@") || Pattern.compile("\\b(?:system|getline|close|fflush)\\b").matcher(c).find()) return false;
        return !Pattern.compile("\\bprintf?\\b[^;}\\n]*>").matcher(c).find();
    }

    /** the commands of the text, split at |, ;, a line's end and && / || (outside quotes) */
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
            if (ch == '|' || ch == ';' || ch == '\n' || (ch == '&' && next == '&')) {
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
