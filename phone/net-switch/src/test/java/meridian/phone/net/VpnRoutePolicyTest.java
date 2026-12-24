package meridian.phone.net;

import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertFalse;

import java.util.Arrays;

import org.junit.Test;

public final class VpnRoutePolicyTest {
    @Test public void excludesIpv4PrivateLinkLocalAndMulticastRanges() {
        assertRange("10.0.0.0", "8");
        assertRange("172.16.0.0", "12");
        assertRange("192.168.0.0", "16");
        assertRange("169.254.0.0", "16");
        assertRange("224.0.0.0", "4");
        assertRange("255.255.255.255", "32");
    }

    @Test public void excludesIpv6UlaLinkLocalMulticastAndLoopback() {
        assertRange("fc00::", "7");
        assertRange("fe80::", "10");
        assertRange("ff00::", "8");
        assertRange("::1", "128");
    }

    /** the address part ends at / ? # and \\; what stands behind it never makes a site this phone */
    @Test public void anAddressBehindTheHostIsNotTheHost() {
        for (String u : new String[] { "https://example.com?@127.0.0.1", "https://example.com#@127.0.0.1", "https://example.com:443?x=@localhost", "https://example.com\\@127.0.0.1", "https://localhost@example.com/" })
            assertFalse(u, VpnRoutePolicy.localHost(VpnRoutePolicy.hostOf(u)));
        for (String u : new String[] { "http://127.0.0.1:8080/health?x=@y", "http://me:pw@localhost:1/", "http://[::1]:8080/", "127.0.0.1:8080" })
            assertTrue(u, VpnRoutePolicy.localHost(VpnRoutePolicy.hostOf(u)));
    }

    @Test public void localHostMatchesTheVpnExclusionAndPageGatePolicy() {
        for (String host : new String[] { "localhost", "appassets.androidplatform.net", "printer.local",
                "10.1.2.3", "172.20.1.2", "192.168.1.2", "169.254.1.2", "127.0.0.1",
                "224.0.0.1", "255.255.255.255", "[fc00::1]", "[fd12::1]", "[fe80::1%wlan0]",
                "[ff02::1]", "::ffff:192.168.1.2" }) {
            assertTrue(host, VpnRoutePolicy.localHost(host));
        }
        for (String host : new String[] { "8.8.8.8", "example.com", "172.15.0.1", "172.32.0.1", "100.64.0.1", "[2001:4860:4860::8888]" }) {
            assertFalse(host, VpnRoutePolicy.localHost(host));
        }
    }

    private static void assertRange(String address, String prefix) {
        assertTrue(address + "/" + prefix, Arrays.stream(VpnRoutePolicy.localRanges())
            .anyMatch(r -> address.equals(r[0]) && prefix.equals(r[1])));
    }
}
