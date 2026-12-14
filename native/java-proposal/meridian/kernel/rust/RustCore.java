package meridian.kernel.rust;

/**
 * Meridian's Rust core (native/meridian_jni, libmeridian_jni.so): the Learning Kernel (voice/aurora Learning, kernel/bandit,
 * mind.rank) and the Retrieval Engine (card-search, the Mind's hit ranking, trust labels). JSON in, JSON out. A bad input
 * throws IllegalArgumentException with the message the Java threw; a failure of the bridge throws IllegalStateException.
 * Results are the Java's bit for bit (native/parity).
 */
public final class RustCore {
    private RustCore() { }

    static { System.loadLibrary("meridian_jni"); }

    /** a learner with these thresholds ({} for the defaults), restored from AuralisStore's state.json unless state is empty */
    public static native long learnerOpen(String configJson, String stateJson);
    /** observe, finishSession, proposals, approve, rollback, reset, state, profile, pendingTurns */
    public static native String learnerCall(long handle, String op, String argsJson);
    public static native void learnerClose(long handle);
    /** tokens, terms, match, ftsQuery, cardScore, queryPlan, rankHits, fixHitScore, shownTrust, summarise, mindRank, armUpdate */
    public static native String call(String op, String argsJson);

    /** one learner, closed with the try-with-resources that owns it */
    public static final class Learner implements AutoCloseable {
        private final long handle;
        public Learner(String configJson, String stateJson) { handle = learnerOpen(configJson, stateJson); }
        public String call(String op, String argsJson) { return learnerCall(handle, op, argsJson); }
        @Override public void close() { learnerClose(handle); }
    }
}
