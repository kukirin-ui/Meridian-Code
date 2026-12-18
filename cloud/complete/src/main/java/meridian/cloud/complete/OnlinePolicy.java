package meridian.cloud.complete;

/** One owner for the product-level online-model switch shared by CloudGate and ChatClient. */
public final class OnlinePolicy {
    private OnlinePolicy() { }
    public static final boolean ONLINE_OFF = true;
    public static final String OFF_WHY = "Online models are switched off in Meridian for now (local models only).";
    public static boolean enabled() { return !ONLINE_OFF; }
}
