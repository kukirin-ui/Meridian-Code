package meridian.os.supervisor;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * Restarts a station that dies, by its rule; past its limit it leaves it stopped and records why.
 *
 * Taken from Erlang/OTP's supervisor, with one change: the restart limit is counted per station, not for the whole
 * supervisor, so one station that keeps dying is stopped alone and the others go on.
 *
 *   restart rule   PERMANENT   always restarted
 *                  TRANSIENT   restarted only when it ended with an error
 *                  TEMPORARY   never restarted
 *   limit          at most `intensity` restarts within `periodMs`; one more and the station is GIVEN_UP
 *   strategy       ONE_FOR_ONE   only the station that died
 *                  REST_FOR_ONE  it and every station after it in the start order (they depend on it)
 *   wait           before a restart: 1 s, doubling with each restart still inside the period, at most 60 s
 *
 * Two steps, so the waiting is the caller's: exited() decides and records; apply() stops and starts. A start that fails
 * counts as another death. How a station is started and stopped, where the records go and where the beats go are ports
 * (Starter, Recorder, Beats): Termux or a process on the phone, a fake in tests; the Trust Ledger or a log; the pulse.
 * Every start and every end is a beat, so a station the supervisor runs can never be silent.
 */
public final class Supervisor {
    public enum Restart { PERMANENT, TRANSIENT, TEMPORARY }
    public enum Strategy { ONE_FOR_ONE, REST_FOR_ONE }
    public enum State { NEW, RUNNING, STOPPED, GIVEN_UP }
    public enum Outcome { RESTART, LEFT_STOPPED, GAVE_UP, IGNORED }

    public static final long FIRST_WAIT = 1000, MAX_WAIT = 60_000;

    /** one station under this supervisor */
    public static final class Child {
        public final String id; public final Restart restart; public final int intensity; public final long periodMs;
        public Child(String id, Restart restart, int intensity, long periodMs) {
            if (id == null || id.isEmpty()) throw new IllegalArgumentException("id");
            if (intensity < 0 || periodMs <= 0) throw new IllegalArgumentException("intensity >= 0, period > 0");
            this.id = id; this.restart = restart; this.intensity = intensity; this.periodMs = periodMs;
        }
    }
    /** starts and stops a station; start says whether it came up */
    public interface Starter { boolean start(String id); void stop(String id); }
    /** where every decision is written (the Trust Ledger's fields) */
    public interface Recorder { void record(String event, String subject, String decision, String reason); }
    /** every station's pulse: the supervisor beats for whatever it starts or sees end, so no station is silent */
    public interface Beats {
        void beat(String id, boolean ok, long ms, String note, String err);
        Beats NONE = (id, ok, ms, note, err) -> { };
    }

    /** what exited() decided: stop these (in this order), wait, start these (in this order) */
    public static final class Decision {
        public final String id; public final Outcome outcome; public final List<String> stop, start; public final long waitMs;
        Decision(String id, Outcome outcome, List<String> stop, List<String> start, long waitMs) {
            this.id = id; this.outcome = outcome; this.stop = Collections.unmodifiableList(stop); this.start = Collections.unmodifiableList(start); this.waitMs = waitMs;
        }
    }

    private final Strategy strategy; private final List<Child> order; private final Starter starter; private final Recorder recorder; private final LongSupplier clock;
    private final Beats beats; private final Map<String, Long> startedAt = new LinkedHashMap<>();
    private final Map<String, Child> byId = new LinkedHashMap<>();
    private final Map<String, State> state = new LinkedHashMap<>();
    private final Map<String, Deque<Long>> restarts = new LinkedHashMap<>();

    /** children in their start order: each one may need the ones before it */
    public Supervisor(Strategy strategy, List<Child> children, Starter starter, Recorder recorder, LongSupplier clock) {
        this(strategy, children, starter, recorder, Beats.NONE, clock);
    }

    public Supervisor(Strategy strategy, List<Child> children, Starter starter, Recorder recorder, Beats beats, LongSupplier clock) {
        this.beats = beats; this.strategy = strategy; this.order = new ArrayList<>(children); this.starter = starter; this.recorder = recorder; this.clock = clock;
        for (Child c : order) {
            if (byId.put(c.id, c) != null) throw new IllegalArgumentException("two children named " + c.id);
            state.put(c.id, State.NEW); restarts.put(c.id, new ArrayDeque<>());
        }
    }

    /** starts every child in order; a child that does not come up is handled as a death, and its decision returned */
    public synchronized List<Decision> startAll() {
        List<Decision> out = new ArrayList<>();
        for (Child c : order) {
            if (state.get(c.id) != State.NEW) continue;
            if (starter.start(c.id)) started(c.id, "started");
            else out.add(exited(c.id, false, "did not start"));
        }
        return out;
    }

    /** a child ended; normal = it ended on its own without an error */
    public synchronized Decision exited(String id, boolean normal, String why) {
        Child c = byId.get(id);
        if (c == null) throw new IllegalArgumentException("not a child: " + id);
        if (state.get(id) == State.GIVEN_UP) return new Decision(id, Outcome.IGNORED, List.of(), List.of(), 0);
        state.put(id, State.STOPPED);
        String reason = (normal ? "ended normally" : "died") + (why == null || why.isEmpty() ? "" : ": " + why);
        Long since = startedAt.remove(id); long ran = since == null ? 0 : Math.max(0, clock.getAsLong() - since);
        beats.beat(id, normal, ran, normal ? "ended" : null, normal ? null : reason);
        if (c.restart == Restart.TEMPORARY || (c.restart == Restart.TRANSIENT && normal)) {
            recorder.record("supervisor.exit", id, "left stopped", reason + " (" + c.restart + ")");
            return new Decision(id, Outcome.LEFT_STOPPED, List.of(), List.of(), 0);
        }
        long now = clock.getAsLong(); Deque<Long> h = restarts.get(id);
        while (!h.isEmpty() && h.peekFirst() <= now - c.periodMs) h.pollFirst();
        if (h.size() >= c.intensity) {
            state.put(id, State.GIVEN_UP);
            recorder.record("supervisor.give-up", id, "given up", reason + "; " + h.size() + " restarts within " + c.periodMs + " ms already");
            return new Decision(id, Outcome.GAVE_UP, List.of(), List.of(), 0);
        }
        h.addLast(now);
        long wait = Math.min(MAX_WAIT, FIRST_WAIT << Math.min(16, h.size() - 1));
        List<String> start = new ArrayList<>(), stop = new ArrayList<>();
        start.add(id);
        if (strategy == Strategy.REST_FOR_ONE) {
            for (int i = indexOf(id) + 1; i < order.size(); i++) {
                String after = order.get(i).id;
                if (state.get(after) == State.RUNNING) stop.add(0, after);          /* stopped last-started first */
                if (state.get(after) != State.GIVEN_UP && state.get(after) != State.NEW) start.add(after);
            }
        }
        recorder.record("supervisor.restart", id, "restart in " + wait + " ms", reason + "; restart " + h.size() + " of " + c.intensity + " within " + c.periodMs + " ms"
            + (stop.isEmpty() ? "" : "; with " + String.join(", ", stop)));
        return new Decision(id, Outcome.RESTART, stop, start, wait);
    }

    /** carries a RESTART decision out (after its wait); a start that fails is a death: its decision is returned, else null */
    public synchronized Decision apply(Decision d) {
        if (d.outcome != Outcome.RESTART) return null;
        for (String s : d.stop) { starter.stop(s); state.put(s, State.STOPPED); }
        for (String s : d.start) {
            if (state.get(s) == State.GIVEN_UP) continue;
            if (starter.start(s)) started(s, "restarted");
            else return exited(s, false, "did not start");
        }
        return null;
    }

    /** the child was seen at work although it stands as stopped or given up: it runs. Given up was final before, also for a child
     *  that had never ended and only answered late (S26, 28 December: port 8086, up for 81 minutes) */
    public synchronized boolean seen(String id) {
        State s = state.get(id);
        if (s != State.STOPPED && s != State.GIVEN_UP) return false;
        if (s == State.GIVEN_UP) restarts.get(id).clear();
        started(id, "answers again"); return true;
    }

    /** after a fix: forgets a child's restarts and lets it be started again (by startAll) */
    public synchronized void reset(String id) {
        if (!byId.containsKey(id)) throw new IllegalArgumentException("not a child: " + id);
        restarts.get(id).clear(); state.put(id, State.NEW);
        recorder.record("supervisor.reset", id, "reset", "restart history cleared");
    }

    private void started(String id, String how) {
        state.put(id, State.RUNNING); startedAt.put(id, clock.getAsLong());
        recorder.record("supervisor.start", id, "running", how.equals("started") ? "" : how);
        beats.beat(id, true, 0, how, null);
    }

    public synchronized State state(String id) { return state.get(id); }
    public synchronized Map<String, State> states() { return Collections.unmodifiableMap(new LinkedHashMap<>(state)); }

    private int indexOf(String id) { for (int i = 0; i < order.size(); i++) if (order.get(i).id.equals(id)) return i; return -1; }
}
