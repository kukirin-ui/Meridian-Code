package com.meridian.core.elevation.server;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** The helper's one-time token, compared in constant time (no early exit that a timing probe could read). */
final class TokenCheck {
    private TokenCheck() { }

    static boolean matches(String expected, String got) {
        if (expected == null || expected.isEmpty() || got == null) return false;
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), got.getBytes(StandardCharsets.UTF_8));
    }
}
