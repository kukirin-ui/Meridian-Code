package meridian.engine.memory;

import java.util.function.Function;

/**
 * How much context the memory has room for: one ladder of contexts and one way up it, for Auto-tweak (the page asks
 * engine.room) and Turbo alike. Each step is judged by the one Fit; a step the Fit cannot tell is never taken.
 */
public final class Room {
    private Room() { }

    /** the contexts a model is given, smallest first */
    static final int[] STEPS = { 4096, 8192, 12288, 16384, 24576, 32768, 49152, 65536 };
    public static final int MAX = STEPS[STEPS.length - 1];

    /** The largest context found and the Fit's answer for it; ctx 0: none may start, and fit is the last answer. */
    public static final class Pick {
        public final int ctx; public final Fit.Result fit;
        Pick(int ctx, Fit.Result fit) { this.ctx = ctx; this.fit = fit; }
    }

    /** the largest context from now up to max that may start; now itself counts as a step, and nothing below it is tried */
    public static Pick largest(int now, int max, Function<Integer, Fit.Result> fit) {
        Fit.Result last = null;
        for (int i = STEPS.length - 1; i >= 0; i--) {
            if (STEPS[i] <= now || STEPS[i] > max) continue;
            last = fit.apply(STEPS[i]);
            if (last == null || last.status == Fit.Status.UNKNOWN) return new Pick(0, last);
            if (last.canStart) return new Pick(STEPS[i], last);
        }
        last = fit.apply(now);
        return new Pick(last != null && last.canStart ? now : 0, last);
    }
}
