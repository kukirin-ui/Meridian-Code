package meridian.kernel.health;

import java.util.List;

public final class Health {
    private Health() { }

    /** free and total in bytes; floor: max(512 MB, 3% of total). reasons receives why the state is not ONLINE. */
    public static State state(boolean dbOk, boolean ledgerOk, boolean mirrorOk, long free, long total, List<String> reasons) {
        if (!dbOk) reasons.add("the knowledge database failed its integrity check");
        if (!ledgerOk) reasons.add("the Trust Ledger's hash chain does not verify");
        if (!dbOk || !ledgerOk) return State.RECOVERY;
        long floor = Math.max(512L * 1024 * 1024, total / 33);
        if (total > 0 && free < floor) { reasons.add("free storage " + (free >> 20) + " MB is under the floor of " + (floor >> 20) + " MB"); return State.STORAGE_CRITICAL; }
        if (!mirrorOk) { reasons.add("the mirror could not be written; apps read the last version"); return State.DEGRADED; }
        return State.ONLINE;
    }

    /** Whether a write of this size from an app is allowed in this state (Core's own upkeep is decided by the Caretaker). */
    public static boolean writeAllowed(State s, long bytes) {
        if (s == State.RECOVERY) return false;
        if (s == State.STORAGE_CRITICAL) return bytes <= 16 * 1024;
        return true;
    }
}
