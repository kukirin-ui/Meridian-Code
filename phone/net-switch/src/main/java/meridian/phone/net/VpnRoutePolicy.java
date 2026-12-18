package meridian.phone.net;

/** Local/private routes that the hard-offline tunnel must leave outside its default routes. */
public final class VpnRoutePolicy {
    private VpnRoutePolicy() { }

    /** Hostnames and literal addresses that remain local when the family internet gate is off. */
    public static boolean localHost(String host) {
        if (host == null) return false;
        String h = host.trim().toLowerCase(java.util.Locale.ROOT);
        if (h.startsWith("[") && h.endsWith("]")) h = h.substring(1, h.length() - 1);
        int zone = h.indexOf('%');
        if (zone >= 0) h = h.substring(0, zone);
        if (h.equals("localhost") || h.endsWith(".localhost") || h.endsWith(".local") || h.equals("appassets.androidplatform.net")) return true;
        if (h.equals("255.255.255.255")) return true;
        String[] p = h.split("\\.", -1);
        if (p.length == 4) {
            int[] n = new int[4];
            boolean ipv4 = true;
            for (int i = 0; i < 4; i++) {
                try { n[i] = Integer.parseInt(p[i]); if (n[i] < 0 || n[i] > 255 || !p[i].matches("[0-9]{1,3}")) ipv4 = false; }
                catch (NumberFormatException e) { ipv4 = false; }
            }
            if (ipv4) {
                int a = n[0], b = n[1];
                return a == 10 || a == 127 || (a == 169 && b == 254) ||
                    (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168) || (a >= 224 && a <= 239);
            }
        }
        if (h.startsWith("::ffff:")) return localHost(h.substring(7));
        return h.equals("::1") || h.matches("^f[cd][0-9a-f]{2}:.*") ||
            h.matches("^fe[89ab][0-9a-f]:.*") || h.matches("^ff[0-9a-f]{2}:.*");
    }

    public static String[][] localRanges() {
        return new String[][] {
            { "10.0.0.0", "8" }, { "172.16.0.0", "12" }, { "192.168.0.0", "16" },
            { "169.254.0.0", "16" }, { "224.0.0.0", "4" }, { "255.255.255.255", "32" },
            { "fc00::", "7" }, { "fe80::", "10" }, { "ff00::", "8" }, { "::1", "128" }
        };
    }
}
