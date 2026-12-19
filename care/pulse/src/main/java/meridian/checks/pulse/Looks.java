package meridian.checks.pulse;

import java.util.ArrayList;
import java.util.List;
import java.util.function.LongSupplier;

/**
 * Makes the probes look, one after another, each only when its last look is older than its maxAge (or when asked to).
 * There is no loop of its own: a reader asks, and only what is stale is looked at again. A probe that throws becomes a
 * failed check on the Board; it never stops the others. A report that breaks the Board's rules (a fact of another
 * station, a part twice) is a failed check too: that is the probe's bug, shown where it happened.
 */
public final class Looks {
    private final Board board;
    private final List<Probe> probes;
    private final LongSupplier clock;

    public Looks(Board board, List<Probe> probes, LongSupplier clock) {
        this.board = board; this.probes = new ArrayList<>(probes); this.clock = clock;
        List<String> seen = new ArrayList<>();
        for (Probe p : probes) {
            if (seen.contains(p.owner())) throw new IllegalArgumentException("two probes speak for " + p.owner());
            seen.add(p.owner());
        }
    }

    public Board board() { return board; }
    public List<Probe> probes() { return new ArrayList<>(probes); }

    /** owner null: every probe; force: even when its last look is fresh */
    public List<Board.Change> look(String owner, boolean force) {
        List<Board.Change> out = new ArrayList<>();
        for (Probe p : probes) {
            if (owner != null && !owner.equals(p.owner())) continue;
            long now = clock.getAsLong();
            if (!force && board.lookedAt(p.owner()) > 0 && now - board.lookedAt(p.owner()) < p.maxAgeMs()) continue;
            long t0 = System.nanoTime();
            List<Fact.Draft> got;
            try { got = p.look(); }
            catch (Throwable e) { out.addAll(board.failed(p.owner(), why(e), clock.getAsLong(), ms(t0))); continue; }
            try { out.addAll(board.report(p.owner(), got == null ? List.of() : got, clock.getAsLong(), ms(t0))); }
            catch (IllegalArgumentException e) { out.addAll(board.failed(p.owner(), "its report broke the Board's rules: " + e.getMessage(), clock.getAsLong(), ms(t0))); }
        }
        return out;
    }

    private static long ms(long t0) { return (System.nanoTime() - t0) / 1_000_000L; }
    static String why(Throwable e) {
        String m = e.getMessage();
        return e.getClass().getSimpleName() + (m == null || m.isEmpty() ? "" : ": " + m);
    }
}
