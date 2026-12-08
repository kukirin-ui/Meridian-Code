package meridian.phone.termuxjobs;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * Every Termux job by number.
 *
 *   submit(owner, label, script, timeoutMs, priority, quiet)   a number at once; the job waits in line if no slot is free
 *   finished(id, out, err, code, termuxError)                  Termux's answer, for that number only
 *   cancel(owner, id)                                          only the job's owner may stop it
 *   tick()                                                     time limits, then the next jobs in line
 *
 * What the old apps did wrong, and this cannot: one slot without numbers, so a caller read whatever job was in the slot,
 * waited on another caller's job and at its own limit stopped it (SIGTERM, "exit 143"); a second caller got "busy" and
 * failed instead of waiting in line. Here an answer goes only to the job whose number it carries, an answer for a job that
 * already ended is dropped, a time limit stops only its own job, and a full slot means a line, not an error.
 *
 * How a job reaches Termux (RUN_COMMAND on the phone, a shell in tests) and where its changes go (the screen's pill, the
 * pulse, the records) are ports. Pure: the clock is given.
 */
public final class TermuxJobs {
    public enum State { QUEUED, RUNNING, DONE, FAILED, TIMED_OUT, CANCELLED, REFUSED }

    /** the most output kept per job: the end of it, where the answer and the exit code are */
    public static final int CAP = 40_000;
    public static final long MIN_TIMEOUT = 1_000, MAX_TIMEOUT = 6 * 3600_000L;

    public static final class Job {
        public final long id, submittedAt, timeoutMs; public final String owner, label, script; public final int priority; public final boolean quiet;
        State state = State.QUEUED; long startedAt, endedAt; String out = "", err = "", why = ""; int code = Integer.MIN_VALUE;
        Job(long id, String owner, String label, String script, long timeoutMs, int priority, boolean quiet, long now) {
            this.id = id; this.owner = owner; this.label = label; this.script = script; this.timeoutMs = timeoutMs; this.priority = priority; this.quiet = quiet; this.submittedAt = now;
        }
        public State state() { return state; }
        public long startedAt() { return startedAt; }
        public long endedAt() { return endedAt; }
        public String out() { return out; }
        public String err() { return err; }
        /** the exit code, or Integer.MIN_VALUE when there is none (not ended, or it never ran) */
        public int code() { return code; }
        /** why it ended as it did, in plain words ("" when it ended well) */
        public String why() { return why; }
        public boolean ended() { return state != State.QUEUED && state != State.RUNNING; }
        public boolean ok() { return state == State.DONE && code == 0; }
    }

    /** the way to Termux: start returns null when Termux took the job, else why not; stop ends a running job */
    public interface Termux {
        String start(long id, String script);
        void stop(long id);
    }
    /** told every time a job changes state */
    public interface Listener { void changed(Job j); }

    private final Termux termux; private final LongSupplier clock; private final int slots, maxQueued;
    private final Map<Long, Job> jobs = new LinkedHashMap<>();
    private final List<Listener> listeners = new ArrayList<>();
    private long seq; private int keep = 200;

    /** slots: jobs at once (Android stops child processes past 32 for all apps together; keep this small) */
    public TermuxJobs(Termux termux, LongSupplier clock, int slots, int maxQueued) {
        if (slots < 1 || slots > 8) throw new IllegalArgumentException("slots: 1 to 8");
        if (maxQueued < 0) throw new IllegalArgumentException("maxQueued >= 0");
        this.termux = termux; this.clock = clock; this.slots = slots; this.maxQueued = maxQueued;
    }

    public synchronized void listen(Listener l) { listeners.add(l); }

    /** a new job; it starts now if a slot is free, else waits in line (higher priority first, then oldest first) */
    public synchronized long submit(String owner, String label, String script, long timeoutMs, int priority, boolean quiet) {
        if (owner == null || owner.isEmpty()) throw new IllegalArgumentException("owner");
        if (script == null || script.trim().isEmpty()) throw new IllegalArgumentException("script");
        long t = Math.max(MIN_TIMEOUT, Math.min(MAX_TIMEOUT, timeoutMs));
        Job j = new Job(++seq, owner, label == null ? "" : label, script, t, priority, quiet, clock.getAsLong());
        jobs.put(j.id, j);
        if (running().size() >= slots && queued().size() > maxQueued) { end(j, State.REFUSED, "", "", Integer.MIN_VALUE, "too many jobs waiting (" + maxQueued + ")"); return j.id; }
        changed(j);
        pump();
        trim();
        return j.id;
    }

    /** Termux's answer for job id; an answer for a number that is not running (ended, stopped, unknown) is dropped */
    public synchronized boolean finished(long id, String out, String err, int code, String termuxError) {
        Job j = jobs.get(id);
        if (j == null || j.state != State.RUNNING) return false;
        if (termuxError != null && !termuxError.isEmpty()) end(j, State.FAILED, out, err, code, "Termux could not run it: " + termuxError);
        else end(j, State.DONE, out, err, code, code == 0 ? "" : "it ended with exit " + code + (code == 143 ? " (stopped by SIGTERM from outside this job)" : code == 137 ? " (killed: Android or the memory guard)" : ""));
        pump();
        return true;
    }

    /** only the owner may stop a job: waiting ones leave the line, running ones are stopped */
    public synchronized boolean cancel(String owner, long id) {
        Job j = jobs.get(id);
        if (j == null || j.ended() || !j.owner.equals(owner)) return false;
        if (j.state == State.RUNNING) termux.stop(id);
        end(j, State.CANCELLED, j.out, j.err, Integer.MIN_VALUE, "stopped by " + owner);
        pump();
        return true;
    }

    /** time limits (a running job past its own limit is stopped; nothing else is), then the next jobs in line */
    public synchronized void tick() {
        long now = clock.getAsLong();
        for (Job j : new ArrayList<>(jobs.values()))
            if (j.state == State.RUNNING && now - j.startedAt > j.timeoutMs) {
                termux.stop(j.id);
                end(j, State.TIMED_OUT, j.out, j.err, Integer.MIN_VALUE, "no answer within " + (j.timeoutMs / 1000) + " s; stopped");
            }
        pump();
    }

    private void pump() {
        while (running().size() < slots) {
            Job next = null;
            for (Job j : jobs.values())
                if (j.state == State.QUEUED && (next == null || j.priority > next.priority)) next = j;   /* same priority: the first one, the oldest */
            if (next == null) return;
            next.state = State.RUNNING; next.startedAt = clock.getAsLong();
            String no;
            try { no = termux.start(next.id, next.script); } catch (RuntimeException e) { no = e.getClass().getSimpleName() + ": " + e.getMessage(); }
            if (no != null) end(next, State.FAILED, "", "", Integer.MIN_VALUE, "Termux did not take it: " + no);
            else changed(next);
        }
    }

    private void end(Job j, State s, String out, String err, int code, String why) {
        j.state = s; j.endedAt = clock.getAsLong(); j.out = tail(out); j.err = tail(err); j.code = code; j.why = why;
        changed(j);
    }

    private void changed(Job j) { for (Listener l : listeners) l.changed(j); }

    /** ended jobs are kept until there are more than `keep`, oldest dropped first */
    private void trim() {
        if (jobs.size() <= keep) return;
        List<Long> drop = new ArrayList<>();
        for (Job j : jobs.values()) { if (jobs.size() - drop.size() <= keep) break; if (j.ended()) drop.add(j.id); }
        for (Long id : drop) jobs.remove(id);
    }

    static String tail(String s) { return s == null ? "" : s.length() <= CAP ? s : s.substring(s.length() - CAP); }

    public synchronized Job get(long id) { return jobs.get(id); }
    public synchronized List<Job> running() { return list(State.RUNNING); }
    public synchronized List<Job> queued() {
        List<Job> q = list(State.QUEUED);
        q.sort(Comparator.comparingInt((Job j) -> -j.priority).thenComparingLong(j -> j.id));
        return q;
    }
    private List<Job> list(State s) { List<Job> o = new ArrayList<>(); for (Job j : jobs.values()) if (j.state == s) o.add(j); return o; }

    /** what the screen says now: the oldest running job that is not quiet, how long it runs, how many wait; "" when nothing */
    public synchronized String now() {
        long t = clock.getAsLong(); Job show = null;
        for (Job j : running()) if (!j.quiet && (show == null || j.startedAt < show.startedAt)) show = j;
        int waiting = queued().size();
        if (show == null) return waiting == 0 ? "" : waiting + (waiting == 1 ? " job waits" : " jobs wait") + " for Termux";
        return "Termux: " + (show.label.isEmpty() ? "a job" : show.label) + " · " + Math.max(0, (t - show.startedAt) / 1000) + " s"
            + (waiting == 0 ? "" : " (" + waiting + " waiting)");
    }

    /** for tests and the keeper of records: how many ended jobs are kept */
    synchronized void keep(int n) { keep = n; }
    public synchronized Map<Long, Job> all() { return Collections.unmodifiableMap(new LinkedHashMap<>(jobs)); }
}
