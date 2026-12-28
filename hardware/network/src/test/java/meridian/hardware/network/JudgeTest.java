package meridian.hardware.network;

import static org.junit.Assert.*;

import org.junit.Test;

/** No network, a VPN on top of Wi-Fi, IPv6 only, and the signal bars. */
public class JudgeTest {
    @Test public void noNetworkIsNoneAndHasNoName() {
        assertEquals("none", Judge.transport(false, false, false, false));
        assertEquals("", Judge.nameKind(false, false, false, false, false));
        assertEquals("\u2014", Judge.shownName("", ""));
    }

    @Test public void aVpnOnTopOfWifiIsStillWifi() {
        assertTrue(Judge.vpnOnWifi(true, true));
        assertEquals("wifi", Judge.transport(true, false, false, true));
        assertEquals("wifi", Judge.nameKind(true, false, false, false, true));
        assertEquals("Wi-Fi", Judge.shownName("wifi", "Operator"));
        assertEquals("vpn", Judge.transport(false, false, false, true));
        assertEquals("Tunnel", Judge.shownName("vpn", "Tunnel"));
    }

    @Test public void ipv6OnlyIsAPortAndABrokenV4IsSkipped() {
        assertEquals("tcp6:8086", Judge.listener(true, "0100007F", 8086));
        assertNull(Judge.listener(false, "0100007Fextra", 80));
        assertEquals("127.0.0.1:80", Judge.listener(false, "0100007F", 80));
        assertTrue(Judge.listener(true, "", 443).startsWith("tcp6:"));
        assertTrue(Judge.listener(false, "0100007F", 80).startsWith("127.0.0.1:"));
    }

    @Test public void barsKeepACountAndReadDbmAtTheSteps() {
        assertEquals(4, Judge.bars(4));
        assertEquals(4, Judge.bars(-55));
        assertEquals(3, Judge.bars(-56));
        assertEquals(1, Judge.bars(-90));
        assertEquals(0, Judge.bars(-91));
    }
}
