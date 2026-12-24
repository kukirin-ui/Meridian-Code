package meridian.fixer.checks;

/**
 * One read-only check of an investigation, and what it showed. A check either runs a command (refused unless the
 * ReadOnlyGuard passes it) or is judged from facts already in the snapshot (no command). Its result is PASS, FAIL or
 * UNKNOWN; UNKNOWN is never read as proof of anything.
 */
public final class Check {
    public enum Result { PASS, FAIL, UNKNOWN }

    /** how a check's output is read: the raw output and exit code to a result, with an optional note */
    public interface Judge { Verdict judge(String out, Integer rc); }

    public static final class Verdict {
        public final Result result; public final String note;
        public Verdict(Result result, String note) { this.result = result; this.note = note == null ? "" : note; }
        public static Verdict of(Result r) { return new Verdict(r, ""); }
    }

    public static final int TIMEOUT_SECONDS = 5;

    public final String id, family, label, cmd;
    public final int timeout;
    private final Judge judge;

    public Check(String id, String family, String label, String cmd, Judge judge) {
        if (cmd != null && !cmd.isEmpty() && !ReadOnlyGuard.readOnly(cmd)) throw new IllegalArgumentException("check " + id + " is not read-only: " + cmd);
        this.id = id; this.family = family; this.label = label; this.cmd = cmd == null ? "" : cmd; this.timeout = TIMEOUT_SECONDS;
        this.judge = judge != null ? judge : (out, rc) -> Verdict.of(rc != null && rc == 0 ? Result.PASS : Result.FAIL);
    }

    /** the outcome of a check that ran */
    public Outcome ran(String out, Integer rc) {
        Verdict v;
        try { v = judge.judge(out == null ? "" : out, rc); }
        catch (RuntimeException e) { return new Outcome(this, Result.UNKNOWN, out == null ? "" : out, rc, "the check's judge broke off: " + e); }
        if (v == null || v.result == null) {
            return new Outcome(this, Result.UNKNOWN, out == null ? "" : out, rc, "check judge returned no verdict");
        }
        return new Outcome(this, v.result, out == null ? "" : out, rc, v.note);
    }
    /** the outcome of a check that did not run, and why (timed out, not collected, cut off) */
    public Outcome notRun(String why) { return new Outcome(this, Result.UNKNOWN, "", null, why); }

    public static final class Outcome {
        public final Check check; public final Result result; public final String out, note; public final Integer rc;
        Outcome(Check check, Result result, String out, Integer rc, String note) { this.check = check; this.result = result; this.out = out; this.rc = rc; this.note = note; }
        public boolean is(Result r) { return result == r; }
    }
}
