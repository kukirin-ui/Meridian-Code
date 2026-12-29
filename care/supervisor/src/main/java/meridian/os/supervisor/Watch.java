package meridian.os.supervisor;

import java.util.ArrayDeque;
import java.util.function.LongSupplier;

/**
 * Who watches the watcher (the owner, 28 December). One watched thing leaves a sign, one other thread asks in its own beat
 * whether the sign is still coming. It judges nothing else, so there is little it can judge wrongly: silence is the alarm.
 *
 *   sign()  the watched one did its work        tick()  the watcher's beat: FINE, SLEPT, REVIVE or SILENT
 *
 * A phone that slept or froze the app held both still: the watcher sees that by its own gap and starts counting again.
 */
public final class Watch {
    public enum Say { FINE, SLEPT, REVIVE, SILENT }
    public static final int TIMES = 3;
    public static final long WITHIN_MS = 10 * 60_000L;

    private final LongSupplier clock;
    private final long everyMs, allowMs;
    private final ArrayDeque<Long> revived = new ArrayDeque<>();
    private long last, tick;

    /** everyMs: the watcher's own beat; allowMs: how long the watched one may be silent */
    public Watch(LongSupplier clock, long everyMs, long allowMs) {
        this.clock = clock; this.everyMs = everyMs; this.allowMs = allowMs; last = tick = clock.getAsLong();
    }

    public synchronized void sign() { last = clock.getAsLong(); }
    public synchronized long silentMs() { return Math.max(0, clock.getAsLong() - last); }
    /** silent for twice what is allowed: bringing it back did not help */
    public synchronized boolean silent() { return silentMs() > 2 * allowMs; }

    public synchronized Say tick() {
        long now = clock.getAsLong(), gap = now - tick;
        tick = now;
        if (gap > 3 * everyMs) { last = now; return Say.SLEPT; }
        if (now - last <= allowMs) return Say.FINE;
        return may(revived, now) ? Say.REVIVE : Say.SILENT;
    }

    /** at most TIMES within WITHIN_MS, so two watchers never wake each other without an end */
    static boolean may(ArrayDeque<Long> past, long now) {
        while (!past.isEmpty() && now - past.peekFirst() > WITHIN_MS) past.removeFirst();
        if (past.size() >= TIMES) return false;
        past.addLast(now); return true;
    }
}
