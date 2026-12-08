package meridian.phone.netswitch;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

/** The page's vpnActive, written in Java from the old Chat shell's smali (ChatNet.vpnActive): the active network is a VPN. */
public final class Vpn {
    private Vpn() { }

    public static boolean active(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService("connectivity");
            if (cm == null) return false;
            Network n = cm.getActiveNetwork();
            if (n == null) return false;
            NetworkCapabilities nc = cm.getNetworkCapabilities(n);
            return nc != null && nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
        } catch (Exception e) { return false; }
    }
}
