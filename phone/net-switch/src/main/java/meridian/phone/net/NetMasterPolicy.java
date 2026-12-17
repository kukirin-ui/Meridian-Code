package meridian.phone.net;

/** Core's family network policy: only an absent Core defaults the master switch to on. */
public final class NetMasterPolicy {
    private NetMasterPolicy() { }

    public static boolean value(boolean coreInstalled, Boolean configured) {
        return configured != null ? configured.booleanValue() : !coreInstalled;
    }
}
