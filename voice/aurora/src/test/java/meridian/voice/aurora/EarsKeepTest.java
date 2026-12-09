package meridian.voice.aurora;

import static org.junit.Assert.*;

import org.junit.Test;

/** 3.0.15 EarsKeep: Aurora's ears come back after an update or a restart only when you wanted them, the way Android allows. */
public class EarsKeepTest {
    @Test public void notWantedStaysOff() {
        assertEquals(EarsKeep.Act.NONE, EarsKeep.decide(false, false, true, true));
        assertEquals(EarsKeep.Act.NONE, EarsKeep.decide(false, false, true, false));
    }
    @Test public void alreadyOnDoesNothing() {
        assertEquals(EarsKeep.Act.NONE, EarsKeep.decide(true, true, true, true));
    }
    @Test public void noPermissionIsNeverStartedOrOffered() {
        assertEquals(EarsKeep.Act.NONE, EarsKeep.decide(true, false, false, true));
        assertEquals(EarsKeep.Act.NONE, EarsKeep.decide(true, false, false, false));
    }
    @Test public void visibleStartsBackgroundOnlyNotifies() {
        /* Android 14+: a microphone foreground service never starts from the background (update, boot) */
        assertEquals(EarsKeep.Act.START, EarsKeep.decide(true, false, true, true));
        assertEquals(EarsKeep.Act.NOTIFY, EarsKeep.decide(true, false, true, false));
    }
    @Test public void whySaysWhatIsMissing() {
        assertNull(EarsKeep.why(false, false, true, false, false));
        assertNull(EarsKeep.why(true, true, true, true, true));
        assertTrue(EarsKeep.why(true, false, false, false, false).contains("not allowed"));
        assertTrue(EarsKeep.why(true, false, true, false, false).contains("Android stopped"));
        assertTrue(EarsKeep.why(true, true, true, true, false).contains("speech to text"));
        assertTrue(EarsKeep.why(true, true, true, false, true).contains("wake word"));
    }
}
