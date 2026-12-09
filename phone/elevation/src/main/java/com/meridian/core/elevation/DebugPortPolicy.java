package com.meridian.core.elevation;

/**
 * What Core does with the phone's debugging ports once its helper runs (plain Java: the JVM tests run it as it is).
 *
 * Why: the helper (ElevationServer, started with setsid) keeps running on 127.0.0.1 with its own one-time token, so
 * the debugging port that was needed to start it is no longer needed and should not stay reachable from the Wi-Fi.
 *  - Wireless debugging (Android 11+, TLS, random port, pairing key): left alone. Switching it off from the helper
 *    ("settings put global adb_wifi_enabled 0") was tried in 2.5.9 and stopped the helper on a Galaxy S26, so Core
 *    lost its link. It is encrypted and needs the pairing key, so it is not the open door 5555 is.
 *  - adb in TCP mode ("adb tcpip 5555"): adbd listens on every interface, unencrypted, until the phone restarts.
 *    The shell user cannot close it. With root Core blocks port 5555 for everything but the phone itself
 *    (iptables/ip6tables INPUT DROP for tcp 5555 not on lo). It does NOT restart adbd: init kills the processes
 *    of a stopped service's process group, which may include the helper, so "stop adbd" could cut Core off.
 *    Without root Core only warns: "adb usb" from the computer closes it.
 */
public final class DebugPortPolicy {
    private DebugPortPolicy() { }

    /** "0" on its first line when su works; an empty answer when the phone has no su (asked only when 5555 is open) */
    public static final String ROOT_CHECK = "command -v su >/dev/null 2>&1 && timeout 5 su -c 'id -u' 2>/dev/null | head -n 1";
    /** port 5555 stays open on the phone itself (Core's own route), closed for every other interface; idempotent */
    public static final String FIREWALL_5555 = "su -c 'for t in iptables ip6tables; do $t -C INPUT -p tcp --dport 5555 ! -i lo -j DROP 2>/dev/null"
            + " || $t -I INPUT -p tcp --dport 5555 ! -i lo -j DROP; done; iptables -C INPUT -p tcp --dport 5555 ! -i lo -j DROP && echo BLOCKED'";

    public static final String WARN_TCP = "Port 5555 is open to your Wi-Fi until you reboot. Run adb usb from the computer now; Core keeps working."
            + " Wireless debugging (pairing) is encrypted and is the better way in.";

    /** What to do. warnTcp: port 5555 stays reachable from the network and the owner should be told. */
    public static final class Plan {
        public final boolean firewallTcp, warnTcp;
        Plan(boolean firewallTcp, boolean warnTcp) { this.firewallTcp = firewallTcp; this.warnTcp = warnTcp; }
        @Override public String toString() { return "firewallTcp=" + firewallTcp + " warnTcp=" + warnTcp; }
    }

    /** Ask su only when it can change something: the owner allows closing and port 5555 is open. */
    public static boolean needsRootCheck(boolean settingOn, boolean tcpOpen) { return settingOn && tcpOpen; }

    /**
     * @param settingOn the owner's "Close port 5555 after connecting" (default on)
     * @param tcpOpen   something answers on 127.0.0.1:5555 (adb in TCP mode)
     * @param root      su answered uid 0; null when it was not asked
     */
    public static Plan decide(boolean settingOn, boolean tcpOpen, Boolean root) {
        boolean firewall = settingOn && tcpOpen && Boolean.TRUE.equals(root);
        return new Plan(firewall, tcpOpen && !firewall);
    }
    /** The first line of a ROOT_CHECK answer means root when it is "0". */
    public static boolean rootAnswer(String answer) { return answer != null && answer.trim().split("\\s+")[0].equals("0"); }
}
