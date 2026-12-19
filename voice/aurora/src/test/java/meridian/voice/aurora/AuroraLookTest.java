package meridian.voice.aurora;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import meridian.checks.pulse.Board;
import meridian.checks.pulse.Fact;
import org.junit.Test;

public class AuroraLookTest {

    static Fact put(Fact.Draft d) {
        Board b = new Board();
        b.report("voice/aurora", List.of(d), 1, 0);
        return b.all().get(0);
    }

    @Test public void filesOfTheRightSizeAreOk() {
        Fact f = put(AuroraLook.pack("ears", "Aurora's ears", new long[] { 10, 20 }, new long[] { 10, 20 }, false, 0));
        assertEquals(Fact.State.OK, f.state);
        assertEquals("2 of 2 files the right size", f.evidence);
    }

    @Test public void noFilesIsMissingAndSetupRepairsIt() {
        Fact f = put(AuroraLook.pack("ears", "Aurora's ears", new long[] { 10, 20 }, new long[] { -1, -1 }, false, 0));
        assertEquals(Fact.State.MISSING, f.state);
        assertEquals("setup", f.repair);
        assertFalse(f.needsYou);
    }

    @Test public void aWrongSizeIsDamagedNotOk() {
        Fact f = put(AuroraLook.pack("voice", "Aurora's voice", new long[] { 10, 20 }, new long[] { 10, 19 }, false, 0));
        assertEquals(Fact.State.FAILED, f.state);
        assertTrue(f.words.contains("1 of 2"));
    }

    @Test public void aDownloadRunningIsWorkingWithItsProgress() {
        Fact f = put(AuroraLook.pack("wake", "The wake word", new long[] { 10 }, new long[] { 3 }, true, 0.42f));
        assertEquals(Fact.State.WORKING, f.state);
        assertTrue(f.words.contains("42 %"));
        assertFalse(f.state.problem());
    }

    @Test public void theMicrophoneNeedsTheOwnerOnlyWhileAuroraIsOn() {
        Fact off = put(AuroraLook.mic(false, false));
        assertEquals(Fact.State.OFF, off.state);
        assertFalse(off.needsYou);
        Fact no = put(AuroraLook.mic(true, false));
        assertEquals(Fact.State.MISSING, no.state);
        assertTrue(no.needsYou);
        assertEquals(Fact.State.OK, put(AuroraLook.mic(true, true)).state);
    }

    @Test public void thePowerSwitchOffIsNotAProblem() {
        assertFalse(put(AuroraLook.power(false)).state.problem());
        assertEquals(Fact.State.OK, put(AuroraLook.power(true)).state);
    }
}
