package meridian.hardware.memoryguard;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Heat Guard: one rule for all heavy work. When the battery (the phone's body) has been at the owner's limit for as long as
 * he chose, the work stands still; it goes on by itself when the phone has cooled to the temperature he chose. Each kind of
 * work may have a limit of its own; without one it follows the common one.
 *
 * TOP_C stops at once, without the wait. A phone that gives no reading is never called cool or hot: what runs goes on, what
 * stands still waits at most BLIND_MS for a reading and then goes on. Pure Java, so the rule is tested on any JVM.
 */
public final class Heat {
    /** the heavy work: id, and what the owner reads */
    public enum Work {
        MODELS("models", "Models that answer"), CODER("coder", "Coder"), FIXER("fixer", "Fixer"), MEDIA("media", "Media"),
        TESTS("tests", "Benchmarks and speed tests"), JOBS("jobs", "Builds and indexing");
        public final String id, label;
        Work(String id, String label) { this.id = id; this.label = label; }
        public static Work of(String id) { for (Work w : values()) if (w.id.equals(id)) return w; return null; }
    }

    /** here nothing waits, whatever the owner chose */
    public static final double TOP_C = 60.0;
    /** without any reading for this long, work that stands still goes on */
    public static final long BLIND_MS = 15 * 60_000L;

    /** what changed: this work stands still now, or goes on */
    public static final class Change {
        public final Work work; public final boolean held; public final double at;
        Change(Work work, boolean held, double at) { this.work = work; this.held = held; this.at = at; }
    }

    private static final class One { double own; long since; boolean held; double heldAt; }

    private final Map<Work, One> all = new LinkedHashMap<>();
    private boolean on;
    private double limit = 45, cool = 38, last;
    private long wait = 5 * 60_000L, read;

    public Heat() { for (Work w : Work.values()) all.put(w, new One()); }

    /** the owner's rule. own: a work's own limit in °C, 0 or missing: as Heat Guard. Off lets everything go on (Change says so) */
    public synchronized List<Change> rule(boolean on, double limitC, double coolC, long waitMs, Map<String, Integer> own) {
        this.on = on; limit = limitC; cool = Math.min(coolC, limitC - 2); wait = Math.max(0, waitMs);
        for (Work w : Work.values()) { Integer v = own == null ? null : own.get(w.id); all.get(w).own = v == null || v <= 0 ? 0 : v; }
        List<Change> out = new ArrayList<>();
        for (Map.Entry<Work, One> e : all.entrySet()) {
            One x = e.getValue();
            if (!on) x.since = 0;
            if (x.held && (!on || last > 0 && last < limitOf(e.getKey()) && last <= coolOf(e.getKey()))) { x.held = false; x.since = 0; out.add(new Change(e.getKey(), false, last)); }
        }
        return out;
    }

    public synchronized boolean on() { return on; }
    /** the limit this work stops at */
    public synchronized double limitOf(Work w) { double o = all.get(w).own; return o > 0 ? o : limit; }
    /** where it goes on: the common one, always at least 2 °C under its own limit */
    public synchronized double coolOf(Work w) { return Math.min(cool, limitOf(w) - 2); }
    public synchronized boolean held(Work w) { return on && all.get(w).held; }

    /** a reading of the battery in °C (0 or less: none) at now: what stops and what goes on because of it */
    public synchronized List<Change> sample(double t, long now) {
        List<Change> out = new ArrayList<>();
        if (!on) { last = Math.max(0, t); return out; }
        if (!(t > 0)) {
            last = 0;
            if (read > 0 && now - read < BLIND_MS) return out;
            for (Map.Entry<Work, One> e : all.entrySet()) { One x = e.getValue(); x.since = 0; if (x.held) { x.held = false; out.add(new Change(e.getKey(), false, 0)); } }
            return out;
        }
        last = t; read = now;
        for (Map.Entry<Work, One> e : all.entrySet()) {
            Work w = e.getKey(); One x = e.getValue();
            if (x.held) { if (t <= coolOf(w)) { x.held = false; x.since = 0; out.add(new Change(w, false, t)); } continue; }
            if (t < limitOf(w)) { x.since = 0; if (t < TOP_C) continue; }
            else if (x.since == 0) x.since = now;
            if (t >= TOP_C || now - x.since >= wait) { x.held = true; x.heldAt = t; out.add(new Change(w, true, t)); }
        }
        return out;
    }

    /** the sentence for work that stands still; "" when it does not */
    public synchronized String why(Work w) {
        return !held(w) ? "" : String.format(Locale.ROOT, "Paused by Heat Guard: the phone is at %s. It goes on by itself at %.0f °C.",
            last > 0 ? String.format(Locale.ROOT, "%.0f °C", last) : "a temperature it does not report now", coolOf(w));
    }

    /** for the page: the reading (null when there is none), and each work with its limit, whether it is its own, and its state */
    public synchronized Map<String, Object> state(long now) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("on", on); m.put("now", last > 0 ? last : null); m.put("limit", limit); m.put("cool", cool); m.put("waitMin", wait / 60_000.0); m.put("top", TOP_C);
        List<Object> l = new ArrayList<>();
        for (Map.Entry<Work, One> e : all.entrySet()) {
            Work w = e.getKey(); One x = e.getValue(); Map<String, Object> o = new LinkedHashMap<>();
            o.put("id", w.id); o.put("name", w.label); o.put("limit", limitOf(w)); o.put("own", x.own > 0); o.put("held", held(w));
            if (on && !x.held && x.since > 0) o.put("stopsInSec", Math.max(0, (x.since + wait - now) / 1000));
            l.add(o);
        }
        m.put("work", l);
        return m;
    }
}
