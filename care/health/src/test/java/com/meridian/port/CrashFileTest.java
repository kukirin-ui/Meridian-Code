package com.meridian.port;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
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

    @Test public void androidsOwnNoteOfACrashDoesNotHideTheFileWithTheStack() {
        assertTrue("18 ms later, as on the phone", CrashFile.told(1798066548523L, 1798066548541L));
        assertFalse("another end", CrashFile.told(1798066548523L, 1798066553900L));
        assertFalse("no file with a stack", CrashFile.told(0, 1798066548541L));
    }

    @Test public void androidsTidyingIsNoCrash() {
        assertTrue("as the S26 said it", CrashFile.tidied("[ISOLATED NOT NEEDED] isolated not needed"));
        assertFalse(CrashFile.tidied("crash")); assertFalse(CrashFile.tidied(null));
    }
}
