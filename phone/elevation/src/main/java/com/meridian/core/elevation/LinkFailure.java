// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

import java.util.Locale;

/**
 * Turns a failed reconnect into a sentence the home screen can show.
 * A closed stream means the debugging socket dropped. Wireless debugging
 * can still be on.
 */
public final class LinkFailure {
    public enum Kind {
        WIRELESS_OFF,
        LINK_DROPPED,
        OTHER
    }

    private LinkFailure() {}

    public static Kind kind(String message) {
        if (message == null || message.isEmpty()) return Kind.OTHER;
        String text = message.toLowerCase(Locale.US);
        if (text.contains("could not find") || text.contains("timed out") || text.contains("timeout")) {
            return Kind.WIRELESS_OFF;
        }
        if (text.contains("stream closed")
                || text.contains("connection failed")
                || text.contains("debugging link dropped")
                || text.contains("broken pipe")
                || text.contains("connection reset")
                || text.contains("socket closed")
                || text.contains("not connected to adb")
                || text.contains("connection refused")
                || text.contains("actively rejected")
                || text.contains("helper did not start")
                || text.contains("helper did not answer")
                || text.contains("helper ping failed")
                || text.contains("peer closed")) {
            return Kind.LINK_DROPPED;
        }
        return Kind.OTHER;
    }

    public static String hint(String message) {
        Kind kind = kind(message);
        switch (kind) {
            case WIRELESS_OFF:
                return " — turn Wireless debugging ON, then tap Reconnect";
            case LINK_DROPPED:
                return " — leave Wireless debugging on, then tap Reconnect";
            case OTHER:
                return " — tap Reconnect";
            default:
                throw new IllegalStateException("unhandled " + kind);
        }
    }
}
