package meridian.hardware.network;

/** What the readings mean, with no Android. Wi-Fi is named before a VPN that sits on it. */
public final class Judge {
    private Judge() { }

    /** 0..4 stays a bar count. Anything else is a dBm: -55/-67/-80/-90. */
    public static int bars(int sig) {
        if (sig >= 0 && sig <= 4) return sig;
        if (sig >= -55) return 4;
        if (sig >= -67) return 3;
        if (sig >= -80) return 2;
        if (sig >= -90) return 1;
        return 0;
    }

    /** No transport is no network. Wi-Fi wins over a VPN, then cell, then ethernet, then a VPN alone. */
    public static String transport(boolean wifi, boolean cell, boolean ethernet, boolean vpn) {
        if (wifi) return "wifi";
        if (cell) return "cell";
        if (ethernet) return "ethernet";
        if (vpn) return "vpn";
        return "none";
    }

    /** The name's kind. Wi-Fi aware counts as Wi-Fi, so a VPN on top of Wi-Fi is still Wi-Fi. */
    public static String nameKind(boolean wifi, boolean aware, boolean cell, boolean ethernet, boolean vpn) {
        return transport(wifi || aware, cell, ethernet, vpn).equals("none") ? "" : transport(wifi || aware, cell, ethernet, vpn);
    }

    public static boolean vpnOnWifi(boolean wifi, boolean vpn) { return wifi && vpn; }

    public static String shownName(String kind, String operator) {
        String name = operator == null ? "" : operator.trim();
        if ("wifi".equals(kind)) return "Wi-Fi";
        if ("cell".equals(kind)) return name.length() > 0 ? name : "Mobile";
        if ("ethernet".equals(kind)) return "Ethernet";
        if ("vpn".equals(kind) && name.length() > 0) return name;
        if (name.length() > 0) return name;
        return "\u2014";
    }

    /** Eight little-endian hex digits, or "". */
    public static String hexIp(String h) {
        if (h == null || h.length() != 8) return "";
        try {
            long v = Long.parseLong(h, 16);
            return (v & 0xff) + "." + ((v >> 8) & 0xff) + "." + ((v >> 16) & 0xff) + "." + ((v >> 24) & 0xff);
        } catch (NumberFormatException e) { return ""; }
    }

    /** A listening socket as the deck shows it. IPv6 is the port only. A v4 address that is not eight hex digits is skipped. */
    public static String listener(boolean v6, String localHex, int port) {
        if (port <= 0 || port > 0xffff) return null;
        if (v6) return "tcp6:" + port;
        String ip = hexIp(localHex);
        return ip.isEmpty() ? null : ip + ":" + port;
    }
}
