package meridian.fixer.modelrepair;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.codeslice.CodeSlice;
import meridian.kernel.jscompat.Js;

/**
 * What a line is asked, built from the case: the language and the run, what the run really printed, Diagnose's reading,
 * the code (whole, or the parts that matter, numbered with the real line numbers), the library's cards, every attempt that
 * already failed (the newest three in full, older ones and Core's lessons one line each), the debugger's values, the task,
 * and last the reply form, so the last thing a model reads is the form. The reply form holds no code: an example with the
 * current lines in it was copied back unchanged.
 */
public final class Prompt {
    private Prompt() { }

    /** a system part and a user part */
    public static final class Text {
        public final String system, user; public final boolean isReason; public final String preset;
        Text(String system, String user, boolean isReason, String preset) { this.system = system; this.user = user; this.isReason = isReason; this.preset = preset; }
    }

    static final int ERR_CHARS = 4000;
    private static final Map<String, String> LABEL = new HashMap<>();
    static {
        LABEL.put("python", "Python"); LABEL.put("c", "C"); LABEL.put("cpp", "C++"); LABEL.put("javascript", "JavaScript"); LABEL.put("typescript", "TypeScript");
        LABEL.put("bash", "Bash"); LABEL.put("go", "Go"); LABEL.put("rust", "Rust"); LABEL.put("lua", "Lua"); LABEL.put("ruby", "Ruby");
    }

    /** what the run printed; a long one keeps its start and, mostly, its end */
    static String errorPart(Repair.Case c) {
        String t = c.errorText.replace("\r", "");
        if (t.length() > ERR_CHARS) t = t.substring(0, ERR_CHARS / 4) + "\n[...]\n" + t.substring(t.length() - ERR_CHARS * 3 / 4);
        return t;
    }

    /** self-debug: what an earlier attempt changed (common lines cut from both ends) and what its run printed */
    static String attemptPart(List<CodeSlice.Source> files, Repair.Attempt fb) {
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, String> g : fb.files.entrySet()) {
            CodeSlice.Source f = CodeSlice.fileOf(files, g.getKey()); if (f == null) continue;
            List<String> a = f.lines; String[] b = (g.getValue() == null ? "" : g.getValue()).split("\n", -1);
            int s = 0, ea = a.size(), eb = b.length;
            while (s < ea && s < eb && a.get(s).equals(b[s])) s++;
            while (ea > s && eb > s && a.get(ea - 1).equals(b[eb - 1])) { ea--; eb--; }
            if (s == ea && s == eb) continue;
            List<String> nl = new ArrayList<>(); for (int i = s; i < eb; i++) nl.add(b[i]);
            if (nl.size() > 60) { nl = new ArrayList<>(nl.subList(0, 60)); nl.add("[... " + (eb - s - 60) + " more lines]"); }
            String joined = String.join("\n", nl);
            out.add(g.getKey() + (ea > s ? " lines " + (s + 1) + "-" + ea + " were replaced with:\n" : " got these lines after line " + s + ":\n") + (joined.isEmpty() ? "(nothing: the lines were deleted)" : joined));
        }
        String err = fb.error.replace("\r", ""); if (err.length() > 1500) err = err.substring(0, 300) + "\n[...]\n" + err.substring(err.length() - 1200);
        String tr = Js.trim(fb.trace); if (tr.length() > 2500) tr = tr.substring(0, 600) + "\n[...]\n" + tr.substring(tr.length() - 1900);
        return "An earlier attempt was tested and failed. " + (out.isEmpty() ? "It changed nothing." : "It changed:\n" + String.join("\n\n", out)) +
            "\nThe test run then printed:\n" + (err.isEmpty() ? "(no output)" : err) +
            (tr.isEmpty() ? "" : "\nA trace of that attempt while it ran (line number, then the variables that changed there; read it to see what the program really did):\n" + tr) +
            "\nDo not repeat that attempt; fix the real cause.";
    }

    private static final Pattern RUNS = Js.re("\\s+");
    static String oneLine(String t) { t = Js.trim(Js.replace(RUNS, t == null ? "" : t, " ", true)); return t.length() > 120 ? t.substring(0, 117) + "..." : t; }

    /** what failed before, so no line of the ladder tries it again */
    @SuppressWarnings("unchecked")
    static List<String> triedPart(List<CodeSlice.Source> files, List<Repair.Attempt> history, List<Object> lessons) {
        List<String> out = new ArrayList<>(); int from = Math.max(0, history.size() - 3);
        for (int i = from; i < history.size(); i++) { Repair.Attempt h = history.get(i); out.add("Attempt " + (i + 1) + (h.by.isEmpty() ? "" : ", by " + h.by) + ", failed in the Sandbox" + ":\n" + attemptPart(files, h)); }
        List<String[]> rest = new ArrayList<>();
        for (int i = 0; i < history.size() - 3; i++) { Map<String, Object> ch = history.get(i).change; if (ch != null) rest.add(new String[] { str(ch.get("wrong")), str(ch.get("fixed")), null }); }
        if (lessons != null) for (Object o : lessons) if (o instanceof Map) { Map<String, Object> l = (Map<String, Object>) o; if (l.get("tried") != null) rest.add(new String[] { str(l.get("wrong")), str(l.get("tried")), l.get("outcome") == null ? null : str(l.get("outcome")) }); }
        List<String> lines = new ArrayList<>();
        for (int i = 0; i < rest.size() && i < 8; i++) { String[] x = rest.get(i); lines.add("- `" + oneLine(x[0]) + "` -> `" + oneLine(x[1]) + "`" + (x[2] != null && !x[2].isEmpty() ? " (" + x[2] + ")" : "")); }
        if (!lines.isEmpty()) out.add("Changes already tried for this error that failed in the Sandbox (do not make them again):\n" + String.join("\n", lines));
        return out;
    }
    private static String str(Object o) { return o == null ? "" : Js.string(o); }

    /** the reply form: whole files for a short program, numbered regions otherwise */
    static String replyPart(String lang, boolean whole, List<String> may, List<CodeSlice.Region> regs) {
        String fence = "```" + Reply.tagOf(lang);
        if (whole) return "Reply in this form and nothing else:\nCAUSE: <what is wrong, in one sentence>\nFILE <file name>\n" + fence +
            "\n<the whole corrected file: every line, with its indentation, without the line numbers>\n```\nOne FILE block for each file you change (" + String.join(", ", may) + "); a file you do not change is left out.";
        List<String> list = new ArrayList<>();
        for (int i = 0; i < regs.size(); i++) { CodeSlice.Region r = regs.get(i); list.add((i + 1) + ". " + r.file + " lines " + r.a + "-" + r.b + (r.name == null || r.name.isEmpty() ? "" : " (" + r.name + ")")); }
        return "The regions you may rewrite:\n" + String.join("\n", list) +
            "\nReply in this form and nothing else:\nCAUSE: <what is wrong, in one sentence>\nREGION <its number>\n" + fence +
            "\n<ALL the new lines of that region, with their indentation, without the line numbers>\n```\nOne REGION block for each region you change" + (regs.size() > 1 ? " (1 to " + regs.size() + ")" : "") + ".";
    }

    /** the whole question for one line */
    static Text build(Repair.Case c, Repair.Context ctx, String reading, String knowledge, Repair.Options o, String goal) {
        List<String> parts = new ArrayList<>(); String lang = LABEL.containsKey(c.lang) ? LABEL.get(c.lang) : c.lang;
        parts.add("Language: " + lang + ". Build: " + (c.build.isEmpty() ? "(none)" : c.build) + ". Run: " + c.cmd + ".");
        parts.add("The program fails. What the real run printed (exit " + (c.exit == null ? "?" : String.valueOf(c.exit)) + ", from " + (c.tool.isEmpty() ? "the run" : c.tool) + "):\n" + errorPart(c));
        if (!reading.isEmpty()) parts.add("Diagnose's reading of the error: " + reading);
        /* it ran to the end but printed the wrong thing: the expected output is the test it failed */
        if (c.exit != null && c.exit == 0 && !c.expect.isEmpty()) { String[] w = c.expect.split("\n", -1); List<String> top = new ArrayList<>(); for (int i = 0; i < w.length && i < 15; i++) top.add(w[i]); parts.add("It runs, but its output is wrong. The expected output starts:\n" + String.join("\n", top)); }
        List<String> code = new ArrayList<>();
        for (CodeSlice.Seg s : ctx.slice.segs) { CodeSlice.Source f = ctx.file(s.file); code.add("=== " + s.file + " lines " + s.a + "-" + s.b + " of " + f.lines.size() + " ===\n" + CodeSlice.numbered(f, s)); }
        parts.add((ctx.slice.whole ? "The whole program" : "The parts of the program that matter (" + ctx.slice.total + " lines in all; lines not shown are correct and stay as they are)") +
            ". Each line starts with its line number and \"| \", which are not part of the code:\n" + String.join("\n\n", code));
        /* the router's cards go before the reply rules, so the last thing the model reads is still the reply form */
        if (!knowledge.isEmpty()) parts.add("Knowledge for this error (picked by the ICM router; it is guidance, not part of the program):\n" + knowledge);
        parts.addAll(triedPart(ctx.files, ctx.history, o.lessons));
        if (!o.debug.isEmpty()) parts.add("What the debugger saw when it ran the program (real values, not guesses):\n" + (o.debug.length() > 3000 ? o.debug.substring(0, 3000) : o.debug));
        List<String> may = ctx.mayChange();
        parts.add((goal.isEmpty() ? "Fix the cause of the failure." : goal) + (may.size() < ctx.files.size() ? " Only " + String.join(", ", may) + " may change; the other files are shown for reference and stay as they are." : ""));
        parts.add(replyPart(c.lang, ctx.whole, may, ctx.regions));   /* last, so the last thing the model reads is the form */
        Profile prof = Profile.of(o.model);
        String user = String.join("\n\n", parts), sys = prof.isReason ? "" : ctx.role.system;
        if (prof.isReason) user = "Start your reply with <think>\\n. Reason about the bug. Close with </think>. Then put the corrected code in one ``` block and stop.\n\n" + user;
        return new Text(sys, user, prof.isReason, prof.preset);
    }

    /** what a model's name says about it: one that reasons, one made for code, its size in billions */
    public static final class Profile {
        public final boolean isReason, isCoder; public final double size; public final String preset;
        Profile(boolean isReason, boolean isCoder, double size, String preset) { this.isReason = isReason; this.isCoder = isCoder; this.size = size; this.preset = preset; }
        private static final Pattern REASON = Pattern.compile("deepcoder|r1|reason|think|o1|qwq"), CODER = Pattern.compile("coder|code"), SIZE = Pattern.compile("([0-9.]+)b");
        public static Profile of(String name) {
            String n = (name == null ? "" : name).toLowerCase(Locale.ROOT);
            boolean reason = REASON.matcher(n).find(), coder = CODER.matcher(n).find() && !reason;
            Matcher m = SIZE.matcher(n); double size = m.find() ? parseFloat(m.group(1)) : 0;
            boolean sized = size != 0 && !Double.isNaN(size);
            String preset = reason && sized && size <= 2 ? "reason-small" : reason ? "reason" : coder ? "coder" : "default";
            return new Profile(reason, coder, size, preset);
        }
        /** JavaScript's parseFloat of digits and dots: the longest number at the start, else NaN */
        static double parseFloat(String s) { Matcher m = Pattern.compile("^(\\d+\\.?\\d*|\\.\\d+)").matcher(s); return m.find() ? Double.parseDouble(m.group(1)) : Double.NaN; }
    }

    /** what fits a line's context (its port's own setting): the request, or why it does not fit */
    public static final class Fit {
        public final boolean ok; public final String user, why; public final int maxTokens, context, inputTokens, maxInput;
        Fit(boolean ok, String user, String why, int maxTokens, int context, int inputTokens, int maxInput) { this.ok = ok; this.user = user; this.why = why; this.maxTokens = maxTokens; this.context = context; this.inputTokens = inputTokens; this.maxInput = maxInput; }
    }
    private static final Pattern DEBUGGER = Js.re("What the debugger saw when it ran the program \\(real values, not guesses\\):\\n([\\s\\S]*?)(?=\\n\\n|$)");

    /**
     * A request against a line's declared context (0 = unknown: 8192), never pretending a small one is larger: about 3
     * characters a token; only the debugger's detail may shrink; else it does not fit, and says why. Nothing else is cut.
     */
    public static Fit fit(String system, String user, int maxTokens, double declaredCtx, String name) {
        int ctx = declaredCtx > 0 && !Double.isInfinite(declaredCtx) ? Math.max(256, (int) Math.floor(declaredCtx)) : 8192;
        int reserve = Math.min(4096, Math.max(128, (int) Math.floor(ctx * 0.22))), maxInput = ctx - reserve;
        int tokens = (int) Math.ceil((user.length() + system.length()) / 3.0) + 32;
        if (tokens > maxInput) {
            user = Js.replace(DEBUGGER, user, m -> "What the debugger saw (compact):\n" + (m.group(1).length() > 900 ? m.group(1).substring(0, 900) : m.group(1)) + (m.group(1).length() > 900 ? "\n[debugger detail compacted to fit model context]" : ""), false);
            tokens = (int) Math.ceil((user.length() + system.length()) / 3.0) + 32;
        }
        if (tokens > maxInput) return new Fit(false, user, "Context budget exceeded for " + name + ": prompt needs about " + tokens + " tokens, available input budget is " + maxInput + ". No Core cards or code were silently dropped; reduce the selected code/context or choose a larger-context model.", 0, ctx, tokens, maxInput);
        int out = Math.max(128, Math.min(maxTokens > 0 ? maxTokens : 2048, ctx - tokens - 128));
        return new Fit(true, user, "", out, ctx, tokens, maxInput);
    }
}
