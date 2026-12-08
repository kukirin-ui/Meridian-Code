package meridian.phone.termuxjobs;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * What Core sends Termux for a job, and what Termux's answer means. Android's Intent and Bundle stay out: the extras are a
 * map here, and the Android adapter copies them one to one (setClassName TERMUX, RUN_SERVICE; putExtra for each entry; the
 * job's number rides on the result PendingIntent, so the answer comes back to that number only).
 *
 * The same extras and the same reading of the result as the old Core (WorkService.termuxStart, TermuxDone): bash -c in
 * Termux's home, in the background; Termux's own error code -1 means the command ran.
 */
public final class RunCommand {
    private RunCommand() { }

    public static final String PACKAGE = "com.termux", SERVICE = "com.termux.app.RunCommandService", ACTION = "com.termux.RUN_COMMAND";
    public static final String BASH = "/data/data/com.termux/files/usr/bin/bash", HOME = "/data/data/com.termux/files/home";
    public static final String PATH = "com.termux.RUN_COMMAND_PATH", ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS",
        WORKDIR = "com.termux.RUN_COMMAND_WORKDIR", BACKGROUND = "com.termux.RUN_COMMAND_BACKGROUND", PENDING_INTENT = "com.termux.RUN_COMMAND_PENDING_INTENT";
    /** where the job's number rides on the result intent */
    public static final String JOB = "meridian.job";
    /** Termux's result bundle: under "result", or under its long name on older Termux */
    public static final String RESULT = "result", RESULT_LONG = "com.termux.RUN_COMMAND_RESULT_BUNDLE";
    /** Termux's error code for "the command ran" (Activity.RESULT_OK) */
    public static final int RAN = -1;

    /** the extras of the RUN_COMMAND intent for one script (the pending intent is the adapter's: it carries JOB) */
    public static Map<String, Object> extras(String script) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put(PATH, BASH);
        m.put(ARGUMENTS, new String[] { "-c", script });
        m.put(WORKDIR, HOME);
        m.put(BACKGROUND, Boolean.TRUE);
        return Collections.unmodifiableMap(m);
    }

    /** Termux's answer: out, err, the exit code (-1 when none) and Termux's own error ("" when the command ran) */
    public static final class Answer {
        public final String out, err, termuxError; public final int code;
        Answer(String out, String err, int code, String termuxError) { this.out = out; this.err = err; this.code = code; this.termuxError = termuxError; }
    }

    /** the result bundle as a map (null when Termux sent none), read as the old TermuxDone did */
    public static Answer read(Map<String, Object> result) {
        if (result == null) return new Answer("", "", -1, "Termux sent no result");
        String out = str(result.get("stdout")), err = str(result.get("stderr")), msg = str(result.get("errmsg"));
        int code = num(result.get("exitCode"), -1), terr = num(result.get("err"), -1);
        if (terr == RAN) return new Answer(out, err, code, "");
        return new Answer(out, err, code, msg.isEmpty() ? (err.isEmpty() ? "Termux error " + terr : err) : msg);
    }

    /** feeds Termux's answer to the job it belongs to */
    public static boolean deliver(TermuxJobs jobs, long job, Map<String, Object> result) {
        Answer a = read(result);
        return jobs.finished(job, a.out, a.err, a.code, a.termuxError);
    }

    static String str(Object o) { return o == null ? "" : String.valueOf(o); }
    static int num(Object o, int d) { return o instanceof Number ? ((Number) o).intValue() : d; }
}
