package meridian.phone.elevation;

/** The raw privileged Binder methods are reserved for Core's own UID. Family apps use runOp or runConfirmed. */
public final class ElevationPolicy {
    private ElevationPolicy() { }

    public static boolean coreOnly(int callerUid, int coreUid) {
        return callerUid >= 0 && coreUid >= 0 && callerUid == coreUid;
    }
}
