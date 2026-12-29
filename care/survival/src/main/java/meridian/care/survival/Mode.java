package meridian.care.survival;

import java.util.List;
import meridian.kernel.health.Health;
import meridian.kernel.health.State;

/**
 * The state from readings Core already has. A size that was not read is not a full disk. The clock is not a reading:
 * a check time after now (the clock was set back) does not change the state.
 */
public final class Mode {
    private Mode() { }

    public static State from(boolean dbOk, boolean ledgerOk, boolean mirrorOk, long free, long total, List<String> reasons) {
        return from(dbOk, ledgerOk, mirrorOk, free, total, 0, 0, reasons);
    }

    public static State from(boolean dbOk, boolean ledgerOk, boolean mirrorOk, long free, long total, long checkedAt, long now, List<String> reasons) {
        if (checkedAt > now) { /* the clock went back: the state still comes from the checks */ }
        return Health.state(dbOk, ledgerOk, mirrorOk, free, total, reasons);
    }

    public static boolean writeAllowed(State state, long bytes) { return Health.writeAllowed(state, bytes); }
}
