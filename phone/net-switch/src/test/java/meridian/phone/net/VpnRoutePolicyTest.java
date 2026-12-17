package meridian.phone.net;

import static org.junit.Assert.assertTrue;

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

    private static void assertRange(String address, String prefix) {
        assertTrue(address + "/" + prefix, Arrays.stream(VpnRoutePolicy.localRanges())
            .anyMatch(r -> address.equals(r[0]) && prefix.equals(r[1])));
    }
}
