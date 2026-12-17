package meridian.phone.net;

/** Core's family network policy: only an absent Core defaults the master switch to on. */
public final class NetMasterPolicy {
    private NetMasterPolicy() { }

    public static boolean value(boolean coreInstalled, Boolean configured) {
        return configured != null ? configured.booleanValue() : !coreInstalled;
    }

    /** The effective internet state includes the service-level VPN, not only the two preference switches. */
    public static boolean online(boolean app, boolean master, boolean hardOffline) {
        return app && master && !hardOffline;
    }

    /** Stable owner-facing reason, with the strongest active gate first. */
    public static String offlineReason(boolean app, boolean master, boolean hardOffline) {
        if (hardOffline) return "Offline: Meridian Core hard offline is active; family apps and Termux internet traffic are blocked.";
        if (!app) return "Offline: the internet is switched off for this app.";
        if (!master) return "Offline: the internet is switched off for the whole family in Meridian Core.";
        return "";
    }
}
