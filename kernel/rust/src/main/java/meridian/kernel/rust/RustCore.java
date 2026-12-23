package meridian.kernel.rust;

/**
 * Meridian's Rust core (native/meridian_jni, libmeridian_jni.so): the Learning Kernel and the Retrieval Engine. JSON in,
 * JSON out (native/meridian_jni/src/api.rs lists the ops). A bad input throws IllegalArgumentException with the message the
 * replaced Java threw; a failure of the bridge throws IllegalStateException. Results are the replaced Java's bit for bit
 * (native/parity). No fallback: every app that names kernel/rust carries the library (tools/build/android_deps.py).
 */
public final class RustCore {
    private RustCore() { }

    static { System.loadLibrary("meridian_jni"); }

    /** a learner with these thresholds ("{}" for the defaults), restored from AuralisStore's state.json unless state is empty */
    public static native long learnerOpen(String configJson, String stateJson);
    /** observe, finishSession, proposals, approve, rollback, reset, status, profile, ledger, state */
    public static native String learnerCall(long handle, String op, String argsJson);
    public static native void learnerClose(long handle);
    /** summarise, cardQuery, cardRank, queryPlan, rankHits, mindRank, armUpdate, weigh (new here, no Java before it) */
    public static native String call(String op, String argsJson);

    /** one learner; closed by its owner (try-with-resources, or the service that holds it when it ends) */
    public static final class Learner implements AutoCloseable {
        private final long handle;
        public Learner(String configJson, String stateJson) { handle = learnerOpen(configJson, stateJson); }
        public String call(String op, String argsJson) { return learnerCall(handle, op, argsJson); }
        @Override public void close() { learnerClose(handle); }
    }
}
