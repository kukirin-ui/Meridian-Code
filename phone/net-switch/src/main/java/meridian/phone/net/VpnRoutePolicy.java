package meridian.phone.net;

/** Local/private routes that the hard-offline tunnel must leave outside its default routes. */
public final class VpnRoutePolicy {
    private VpnRoutePolicy() { }

    public static String[][] localRanges() {
        return new String[][] {
            { "10.0.0.0", "8" }, { "172.16.0.0", "12" }, { "192.168.0.0", "16" },
            { "169.254.0.0", "16" }, { "224.0.0.0", "4" }, { "255.255.255.255", "32" },
            { "fc00::", "7" }, { "fe80::", "10" }, { "ff00::", "8" }, { "::1", "128" }
        };
    }
}
