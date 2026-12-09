package meridian.checks.pulse;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * Every station's last beat, and what it means.
 *
 *   mark(id, ok, ms, note, err)   a station ran: whether it ended well, how long, what it did, why it failed
 *   off(id, off)                  the owner switched it off (or on): then it is OFF, not late
 *   judge(runs, everyMin, beat, now, upMs)
 *                                 OK, LATE, FAILING, OFF, NEVER, IDLE or DORMANT. Only a station with a cadence (daily,
 *                                 weekly) can be LATE or NEVER, and only when the phone was on long enough to tell
 *   sentence(state, name, ...)    what Health and Aurora say about it, or null
 *
 * The rules are the old Core's (Beat.java, 3.0.32), unchanged, with the Android storage taken out: where beats live is a
 * port (Store). A beat is written again only when ok or the error changed, or the last one is 10 minutes old; a station
 * that ends well keeps its last error, so it stays known.
 */
public final class Pulse {
    /** a beat is rewritten only when ok or the error changes, or when the last one is this old */
    public static final long MIN_GAP = 10 * 60_000L;
    public static final int ERR = 240, NOTE = 160;

    public enum State { OK, LATE, FAILING, OFF, NEVER, IDLE, DORMANT }

    /** one beat: at and errAt in milliseconds; note and err may be null */
    public static final class Beat {
        public final String id, note, err; public final long at, ms, errAt; public final boolean ok, off;
        public Beat(String id, long at, boolean ok, long ms, String note, String err, long errAt, boolean off) {
            this.id = id; this.at = at; this.ok = ok; this.ms = ms; this.note = note; this.err = err; this.errAt = errAt; this.off = off;
        }
    }

    /** where the last beat of every station is kept */
    public interface Store {
        Beat get(String id);
        void put(Beat b);
        Map<String, Beat> all();
    }

    private final Store store; private final LongSupplier clock;

    public Pulse(Store store, LongSupplier clock) { this.store = store; this.clock = clock; }

    /** a station ran; returns whether a beat was written */
    public synchronized boolean mark(String id, boolean ok, long ms, String note, String err) {
        Beat b = next(store.get(id), id, ok, ms, note, err, clock.getAsLong());
        if (b == null) return false;
        store.put(b); return true;
    }

    /** the owner switched a station off, or on again */
    public synchronized void off(String id, boolean off) { store.put(new Beat(id, clock.getAsLong(), true, 0, null, null, 0, off)); }

    public Beat beat(String id) { return store.get(id); }
    public Map<String, Beat> all() { return store.all(); }

    /** the beat to write after prev, or null when nothing changed and the last one is younger than MIN_GAP */
    public static Beat next(Beat prev, String id, boolean ok, long ms, String note, String err, long now) {
        String e = ok ? null : clip(err == null || err.isEmpty() ? "failed" : err, ERR);
        if (prev != null && prev.ok == ok && !prev.off && (ok || e.equals(prev.err == null ? "" : prev.err)) && now - prev.at < MIN_GAP) return null;
        String n = note == null || note.isEmpty() ? null : clip(note, NOTE);
        if (!ok) return new Beat(id, now, false, Math.max(0, ms), n, e, now, false);
        if (prev != null && prev.err != null) return new Beat(id, now, true, Math.max(0, ms), n, prev.err, prev.errAt, false);   /* the last error stays known */
        return new Beat(id, now, true, Math.max(0, ms), n, null, 0, false);
    }

    /** what a beat means for how often the station should run; upMs: how long the phone has been on */
    public static State judge(String runs, long everyMin, Beat beat, long now, long upMs) {
        if ("dormant".equals(runs)) return State.DORMANT;
        boolean cadence = ("daily".equals(runs) || "weekly".equals(runs)) && everyMin > 0;
        long allow = everyMin * 60_000L * 3 / 2;
        if (beat == null) return cadence && upMs > allow ? State.NEVER : State.IDLE;
        if (beat.off) return State.OFF;
        if (!beat.ok) return State.FAILING;
        if (cadence && now - beat.at > allow && upMs > allow) return State.LATE;
        return State.OK;
    }

    /** "26 h" or "4 days"; up to three days in hours, because "50 h" says more than "2 days" */
    public static String span(long ms) {
        long h = Math.max(1, ms / 3_600_000L);
        return h < 72 ? h + " h" : (h / 24) + " days";
    }

    /** the sentence Health and Aurora say for a station in that state; null when there is nothing to say */
    public static String sentence(State state, String name, long everyMin, Beat beat, long now) {
        String every = everyMin >= 10080 ? "every week" : everyMin >= 1440 ? "every day" : "every " + everyMin + " min";
        switch (state) {
            case LATE: return name + " has not run for " + span(now - beat.at) + " (it should run " + every + ").";
            case NEVER: return name + " has never run on this phone (it should run " + every + ").";
            case FAILING: return name + " failed: " + (beat.err == null ? "no reason given" : beat.err) + ".";
            default: return null;
        }
    }

    /** a beat as the tlm.beat port carries it */
    public static String json(Beat b) {
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("id", b.id); o.put("at", (double) b.at); o.put("ok", b.ok); o.put("ms", (double) b.ms);
        if (b.off) o.put("off", true);
        if (b.note != null) o.put("note", b.note);
        if (b.err != null) { o.put("err", b.err); o.put("errAt", (double) b.errAt); }
        return meridian.kernel.json.Json.json(o);
    }
    /** a beat from the port's JSON, or null */
    @SuppressWarnings("unchecked")
    public static Beat parse(String json) {
        try {
            Object x = meridian.kernel.json.Json.parse(json);
            if (!(x instanceof Map)) return null;
            Map<String, Object> o = (Map<String, Object>) x;
            return new Beat(String.valueOf(o.get("id")), lng(o.get("at")), !Boolean.FALSE.equals(o.get("ok")), lng(o.get("ms")),
                o.get("note") instanceof String ? (String) o.get("note") : null, o.get("err") instanceof String ? (String) o.get("err") : null,
                lng(o.get("errAt")), Boolean.TRUE.equals(o.get("off")));
        } catch (RuntimeException e) { return null; }
    }
    private static long lng(Object o) { return o instanceof Number ? ((Number) o).longValue() : 0; }

    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    /** beats in memory (tests; on the phone they are kept with the stations' state) */
    public static final class Memory implements Store {
        private final Map<String, Beat> m = new LinkedHashMap<>();
        @Override public synchronized Beat get(String id) { return m.get(id); }
        @Override public synchronized void put(Beat b) { m.put(b.id, b); }
        @Override public synchronized Map<String, Beat> all() { return Collections.unmodifiableMap(new LinkedHashMap<>(m)); }
    }
}
