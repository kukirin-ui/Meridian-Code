package com.meridian.core.elevation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** What Core does with the debugging ports once its helper runs. */
public class DebugPortPolicyTest {
    private static String plan(boolean setting, boolean tcp, Boolean root) {
        DebugPortPolicy.Plan p = DebugPortPolicy.decide(setting, tcp, root);
        return (p.firewallTcp ? "F" : "-") + (p.warnTcp ? "!" : "-");
    }

    @Test public void port5555IsBlockedWithRootOnly() {
        assertEquals("F-", plan(true, true, true));
        assertEquals("-!", plan(true, true, false));
        assertEquals("-!", plan(true, true, null));
        assertEquals("--", plan(true, false, null));
    }

    @Test public void theWarningStaysWhenTheOwnerTurnedClosingOff() {
        assertEquals("-!", plan(false, true, true));
        assertEquals("--", plan(false, false, null));
    }

    @Test public void suIsAskedOnlyWhenItCanChangeSomething() {
        assertTrue(DebugPortPolicy.needsRootCheck(true, true));
        assertFalse(DebugPortPolicy.needsRootCheck(true, false));
        assertFalse(DebugPortPolicy.needsRootCheck(false, true));
    }

    @Test public void answersAreReadStrictly() {
        assertTrue(DebugPortPolicy.rootAnswer("0\n"));
        assertFalse(DebugPortPolicy.rootAnswer(""));
        assertFalse(DebugPortPolicy.rootAnswer("2000"));
        assertFalse(DebugPortPolicy.rootAnswer("01"));
        assertFalse(DebugPortPolicy.rootAnswer(null));
    }

    @Test public void theFirewallKeepsThePhonesOwnRoute() {
        assertTrue(DebugPortPolicy.FIREWALL_5555.contains("! -i lo"));
        assertTrue(DebugPortPolicy.FIREWALL_5555.contains("ip6tables"));
        assertFalse(DebugPortPolicy.FIREWALL_5555.contains("stop adbd"));
    }
}
