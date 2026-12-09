package com.meridian.core.elevation.server;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The helper's one-time token: equal only when every byte is equal; an empty token never opens the helper. */
public class TokenCheckTest {
    @Test public void matchesOnlyTheSameToken() {
        assertTrue(TokenCheck.matches("a1b2c3d4", "a1b2c3d4"));
        assertFalse(TokenCheck.matches("a1b2c3d4", "a1b2c3d5"));
        assertFalse(TokenCheck.matches("a1b2c3d4", "a1b2c3d"));
        assertFalse(TokenCheck.matches("a1b2c3d4", ""));
        assertFalse(TokenCheck.matches("a1b2c3d4", null));
        assertFalse(TokenCheck.matches("", ""));
        assertFalse(TokenCheck.matches(null, "x"));
    }
}
