package com.meridian.port;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** A thrown exception becomes the Download file: the name, Android's reason, and the stack. */
public final class CrashFileTest {
    @Test public void aThrownExceptionIsTheCrashFile() {
        IllegalStateException e = new IllegalStateException("Meridian Core closed because this app has a bug");
        assertEquals("meridian-core-crash-42.txt", CrashFile.name("core", 42));
        String text = CrashFile.text(e, "crashed in its Java code");
        assertTrue(text, text.startsWith("Android: crashed in its Java code\n\n"));
        assertTrue(text, text.contains("IllegalStateException: Meridian Core closed because this app has a bug"));
        assertTrue(text, text.contains("CrashFileTest.aThrownExceptionIsTheCrashFile"));
    }
}
