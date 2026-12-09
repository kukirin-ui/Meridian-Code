package com.meridian.core.elevation;

import org.junit.Test;

/** JVM check for the reconnect sentence shown on Core's home card. */
public final class LinkFailureTest {
    @Test
    public void reconnectSentence() {
        eq(LinkFailure.kind("Stream closed."), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("Stream closed"), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("debugging link dropped"), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("Connection failed"), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("Not connected to ADB."), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("helper ping failed: connection refused"), LinkFailure.Kind.LINK_DROPPED);
        eq(LinkFailure.kind("Timed out while trying to find a valid host address and port"),
                LinkFailure.Kind.WIRELESS_OFF);
        eq(LinkFailure.kind("Could not find Wireless debugging"), LinkFailure.Kind.WIRELESS_OFF);
        eq(LinkFailure.kind("key rejected"), LinkFailure.Kind.OTHER);
        eq(LinkFailure.kind(null), LinkFailure.Kind.OTHER);

        if (!LinkFailure.hint("Stream closed.").contains("leave Wireless debugging on")) {
            throw new AssertionError("dropped hint");
        }
        if (!LinkFailure.hint("Could not find Wireless debugging").contains("turn Wireless debugging ON")) {
            throw new AssertionError("off hint");
        }
        if (LinkFailure.hint("key rejected").contains("Wireless debugging")) {
            throw new AssertionError("other hint");
        }
    }

    private static void eq(Object actual, Object expected) {
        if (actual == null ? expected != null : !actual.equals(expected)) {
            throw new AssertionError("expected " + expected + " but was " + actual);
        }
    }
}
