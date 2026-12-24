package meridian.fixer.evidence;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A structured record of one failure: what ran, what it printed, how it ended, and facts about the phone. What could not
 * be collected is listed in missing(), never invented. Secrets are removed before the record is made. Immutable.
 */
public final class Snapshot {
    public static final int VERSION = 1;
    /** the output kept: the end of it, where the error usually is */
    public static final int OUT_KEEP = 16000;

    private final String id, at, cmd, cwd, out, keyLine, firstLine, signal;
    private final Integer exit;
    private final int cascade;
    private final Map<String, String> facts;
    private final List<String> missing;

    private Snapshot(Builder b, String out, Integer exit, ErrorReader.Reading r, String signal) {
        this.id = b.id; this.at = b.at; this.cmd = Redactor.redact(b.cmd == null ? "" : b.cmd.trim()); this.cwd = Redactor.redact(b.cwd == null ? "" : b.cwd);
        this.out = tail(out);
        this.exit = exit; this.signal = signal; this.keyLine = r.keyLine; this.firstLine = r.firstLine; this.cascade = r.cascade;
        this.facts = Collections.unmodifiableMap(new LinkedHashMap<>(b.facts));
        List<String> m = new ArrayList<>();
        for (String item : b.missing) m.add(Redactor.redact(item));
        if (exit == null) m.add("exit status: the process left none (pasted text, or Android ended the process)");
        if (this.cmd.isEmpty()) m.add("command: not given, only its output");
        if (this.cwd.isEmpty()) m.add("working folder: not known for this error");
        this.missing = Collections.unmodifiableList(m);
    }

    /** the end of a long output, from the start of a line (never from inside a sign of two units) */
    private static String tail(String t) {
        if (t.length() <= OUT_KEEP) return t;
        String end = t.substring(t.length() - OUT_KEEP); int line = end.indexOf('\n');
        if (line >= 0 && line < 2000) return end.substring(line + 1);
        return Character.isLowSurrogate(end.charAt(0)) ? end.substring(1) : end;
    }
    public String id() { return id; }
    public String at() { return at; }
    public String cmd() { return cmd; }
    public String cwd() { return cwd; }
    /** the output with the trailing "exit N" line removed */
    public String body() { return out; }
    public Integer exit() { return exit; }
    public String signal() { return signal; }
    public String keyLine() { return keyLine; }
    public String firstLine() { return firstLine; }
    public int cascade() { return cascade; }
    public Map<String, String> facts() { return facts; }
    public List<String> missing() { return missing; }
    /** the program the command ran, without sudo/time/nice/nohup/env in front and without its folder */
    public String tool() {
        String c = cmd, was;
        do { was = c; c = FRONT.matcher(c).replaceFirst(""); } while (!c.equals(was));        /* sudo env FOO=1 python: one after the other */
        String w = c.isEmpty() ? "" : c.split("\\s+")[0];
        return w.replaceFirst("^.*/", "");
    }

    private static final Pattern FRONT = Pattern.compile("^(?:(?:sudo|time|nohup|env|command|exec|nice(?:\\s+-n?\\s*-?\\d+)?|timeout(?:\\s+-\\S+)*\\s+\\d\\S*)\\s+|\\w+=\\S*\\s+)(?=\\S)");
    public static Builder builder(String id, String at) { return new Builder(id, at); }

    public static final class Builder {
        private final String id, at;
        private String cmd = "", cwd = "", out = "";
        private boolean exitKnown = true;
        private final Map<String, String> facts = new LinkedHashMap<>();
        private final List<String> missing = new ArrayList<>();

        private Builder(String id, String at) { this.id = id; this.at = at; }
        public Builder cmd(String v) { cmd = v; return this; }
        public Builder cwd(String v) { cwd = v; return this; }
        /** the raw output; a last line "exit N" is the exit status the runner appended */
        public Builder out(String v) { out = v == null ? "" : v; return this; }
        /** false when the text was pasted and no exit status exists */
        public Builder exitKnown(boolean v) { exitKnown = v; return this; }
        public Builder fact(String name, String value) { if (value != null) facts.put(name, Redactor.redact(name, value)); return this; }
        public Builder missing(String what) { missing.add(what); return this; }

        private static final Pattern EXIT = Pattern.compile("(?:^|\\n)exit (-?\\d+)[ \\t]*$");
        /** a shell numbers lines inside its own eval wrapper; those numbers mean nothing to the user */
        private static final Pattern EVAL_LINE = Pattern.compile("(?m)^((?:ba|z|da)?sh): eval: line \\d+: ");

        public Snapshot build() {
            String text = Redactor.redact(out).replace("\r", "");
            text = EVAL_LINE.matcher(text).replaceAll("$1: ");
            Integer code = null;
            Matcher m = EXIT.matcher("\n" + text);
            String body = text;
            /* only the line the runner itself put there: in pasted text "exit 1" is the owner's own, and no status is that long */
            if (m.find() && exitKnown && m.group(1).length() <= 6) { code = Integer.valueOf(m.group(1)); body = text.replaceFirst("(?:^|\\n)exit -?\\d+[ \\t]*$", ""); }
            return new Snapshot(this, body, code, ErrorReader.read(body), ErrorReader.signalOf(code, body));
        }
    }
}
