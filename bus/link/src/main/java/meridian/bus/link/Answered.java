package meridian.bus.link;

import java.util.function.BooleanSupplier;

/**
 * Whether Core is there, for a page that asks before every reading. The page stands still while it waits for the answer, and one
 * drawing of Chat's Tweaks asked about twenty times: at 5 ms an answer that was 107 ms of a stopped screen instead of 5. So a
 * Core that answered anything in the last YES_MS is there without being asked again; one that did not answer is asked anew
 * after NO_MS. A Core that ends in between is noticed by the reading itself, as before: it comes back empty.
 */
public final class Answered {
    public static final long YES_MS = 3000, NO_MS = 1000;
    private volatile long yes = Long.MIN_VALUE, no = Long.MIN_VALUE;

    /** another call to Core came back at this time (milliseconds of one clock). With an answer Core is there; without one it is
     *  not known (an older Core has no answer to a newer question), so the next one who wants to know asks */
    public void heard(boolean answered, long now) { yes = answered ? now : Long.MIN_VALUE; if (answered) no = Long.MIN_VALUE; }
    public boolean there(long now, BooleanSupplier ask) {
        if (within(yes, now, YES_MS)) return true;
        if (within(no, now, NO_MS)) return false;
        boolean is = ask.getAsBoolean(); heard(is, now); if (!is) no = now; return is;
    }
    private static boolean within(long at, long now, long ms) { return at != Long.MIN_VALUE && now >= at && now - at < ms; }
}
