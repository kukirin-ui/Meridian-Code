package com.meridian.shell;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.telephony.SignalStrength;
import android.telephony.TelephonyManager;
import java.io.BufferedReader;
import java.io.FileReader;
import java.net.InetAddress;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The phone's network as Gaming's deck shows it: the active transport and its signal bars, the network's name, and its
 * posture (VPN, links, DNS, addresses, the TCP ports listening). Moved here from Gaming's GamingRead unchanged (the old
 * MainActivity's Deck.signalBars / networkName / networkPosture). Each call reads Android afresh; nothing is cached.
 */
public final class NetRead {
    private NetRead() { }

    /** Deck.signalBars. Failure is {"kind":"none","level":0}. */
    public static String signalBars(Context ctx) {
        JSONObject o = new JSONObject();
        String kind = "none";
        int level = 0;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (cm != null && n != null) ? cm.getNetworkCapabilities(n) : null;
            if (caps != null) {
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "wifi";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                else kind = "none";
                if (Build.VERSION.SDK_INT >= 29) {
                    int sig = caps.getSignalStrength();
                    if (sig != Integer.MIN_VALUE) level = bars(sig);
                    else level = 0;
                } else level = 0;
            }
            if ("wifi".equals(kind) && level == 0) {
                try {
                    WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService("wifi");
                    if (wm != null && wm.getConnectionInfo() != null) {
                        int rssi = wm.getConnectionInfo().getRssi();
                        if (rssi >= -126 && rssi < 0) level = bars(rssi);
                        else level = 0;
                    } else level = 0;
                } catch (Exception e) { level = 0; }
            }
            if ("cell".equals(kind) && level == 0) {
                level = 0;
                if (Build.VERSION.SDK_INT >= 28) {
                    try {
                        TelephonyManager tm = (TelephonyManager) ctx.getSystemService("phone");
                        if (tm != null) {
                            SignalStrength ss = tm.getSignalStrength();
                            if (ss != null) level = Math.max(0, Math.min(4, ss.getLevel()));
                        }
                    } catch (Exception e) { level = 0; }
                }
            }
            o.put("kind", kind);
            o.put("level", level);
        } catch (Exception e) {
            try {
                o.put("kind", "none");
                o.put("level", 0);
            } catch (Exception e2) { android.util.Log.w("hardware.network", "a field was not written", e2); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return o.toString();
    }

    /**
     * Deck.networkName. Transport order: wifi (1) or wifi-aware (5), then cell (0), ethernet (3), vpn (4).
     * A cell or a named vpn uses the operator, else "Mobile". Anything else with an operator name is reported as cell.
     */
    public static String networkName(Context ctx) {
        try {
            JSONObject o = new JSONObject();
            String kind = "";
            String name = "";
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
                NetworkCapabilities caps = null;
                if (cm != null) {
                    Network n = cm.getActiveNetwork();
                    if (n != null) caps = cm.getNetworkCapabilities(n);
                }
                if (caps != null) {
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(5)) kind = "wifi";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                }
            } catch (Exception e) { kind = ""; }
            try {
                TelephonyManager tm = (TelephonyManager) ctx.getSystemService("phone");
                if (tm != null) {
                    String op = tm.getNetworkOperatorName();
                    if (op == null || op.trim().length() == 0) op = tm.getSimOperatorName();
                    if (op != null) name = op.trim();
                }
            } catch (Exception e) { android.util.Log.w("hardware.network", "the operator name was not read", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            if ("wifi".equals(kind)) { o.put("kind", "wifi"); o.put("name", "Wi-Fi"); }
            else if ("cell".equals(kind)) { o.put("kind", "cell"); o.put("name", name.length() > 0 ? name : "Mobile"); }
            else if ("ethernet".equals(kind)) { o.put("kind", "ethernet"); o.put("name", "Ethernet"); }
            else if ("vpn".equals(kind) && name.length() > 0) { o.put("kind", "vpn"); o.put("name", name); }
            else if (name.length() > 0) { o.put("kind", kind.length() > 0 ? kind : "cell"); o.put("name", name); }
            else { o.put("kind", kind); o.put("name", "\u2014"); }
            return o.toString();
        } catch (Exception e) { return "{\"kind\":\"\",\"name\":\"\u2014\"}"; }
    }

    /** Deck.networkPosture. A failure keeps whatever was already put and adds {"error":"posture"}. */
    public static String networkPosture(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (cm != null && n != null) ? cm.getNetworkCapabilities(n) : null;
            if (caps != null) {
                o.put("vpn", caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
                o.put("wifi", caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
                o.put("cell", caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
                int down = caps.getLinkDownstreamBandwidthKbps();
                int up = caps.getLinkUpstreamBandwidthKbps();
                if (down > 0) o.put("downKbps", down);
                if (up > 0) o.put("upKbps", up);
            }
            LinkProperties lp = (cm != null && n != null) ? cm.getLinkProperties(n) : null;
            if (lp != null) {
                String iface = lp.getInterfaceName();
                if (iface != null && iface.length() > 0) o.put("iface", iface);
                JSONArray dns = new JSONArray();
                for (InetAddress a : lp.getDnsServers()) {
                    String host = a.getHostAddress();
                    if (host != null && host.length() > 0) dns.put(host);
                }
                o.put("dns", dns);
                JSONArray addrs = new JSONArray();
                for (LinkAddress a : lp.getLinkAddresses()) addrs.put(String.valueOf(a));
                o.put("addrs", addrs);
            }
            JSONArray listeners = new JSONArray();
            tcpListeners("/proc/net/tcp", false, listeners);
            tcpListeners("/proc/net/tcp6", true, listeners);
            o.put("listeners", listeners);
        } catch (Exception e) {
            try { o.put("error", "posture"); } catch (Exception e2) { android.util.Log.w("hardware.network", "a field was not written", e2); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return o.toString();
    }

    /** MainActivity.J. Listening sockets, at most 24 across both files. One bad line ends that file. */
    static void tcpListeners(String path, boolean v6, JSONArray out) {
        if (out.length() >= 24) return;
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader(path));
            boolean header = true;
            String line;
            while ((line = r.readLine()) != null) {
                if (out.length() >= 24) break;
                if (header) { header = false; continue; }
                String[] p = line.trim().split("\\s+");
                if (p.length < 4) continue;
                if (!"0A".equalsIgnoreCase(p[3])) continue;
                int colon = p[1].indexOf(':');
                if (colon <= 0) continue;
                String ip = v6 ? "" : hexIp(p[1].substring(0, colon));
                if (!v6 && ip.length() == 0) continue;
                int port = Integer.parseInt(p[1].substring(colon + 1), 16);
                if (port <= 0 || port > 0xffff) continue;
                out.put(v6 ? "tcp6:" + port : ip + ":" + port);
            }
        } catch (Exception e) { /* A missing /proc node, or a line that is not a port number, ends this file; sockets already collected stay. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/io/FileReader.html https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String,int) */ } finally { try { if (r != null) r.close(); } catch (Exception e) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
    }

    /** MainActivity.s. Eight little-endian hex digits, or "". */
    static String hexIp(String h) {
        if (h == null || h.length() != 8) return "";
        try {
            long v = Long.parseLong(h, 16);
            return (v & 0xff) + "." + ((v >> 8) & 0xff) + "." + ((v >> 16) & 0xff) + "." + ((v >> 24) & 0xff);
        } catch (Exception e) { return ""; }
    }

    /** 0..4 stays a bar count. Anything else is a dBm: -55/-67/-80/-90. */
    static int bars(int sig) {
        if (sig >= 0 && sig <= 4) return sig;
        if (sig >= -55) return 4;
        if (sig >= -67) return 3;
        if (sig >= -80) return 2;
        if (sig >= -90) return 1;
        return 0;
    }
}
