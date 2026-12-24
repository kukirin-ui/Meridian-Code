package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 3.0.00: how Core opens a family app for its work, and when it may close it again. */
public class WakeCmdTest {

    @Test public void opensOnlyFamilyAppsWithSafeValues() {
        String c = WakeCmd.open("com.meridian.parallel", "codegen", "chat");
        assertEquals("am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p com.meridian.parallel -f 0x10000000"
            + " --es meridian.wake codegen --es meridian.from chat", c);
        /* nothing from a message reaches the shell as written */
        assertEquals("no space, ; or / survives", "codegenrm-rf", WakeCmd.safe("codegen; rm -rf /"));
        assertTrue(WakeCmd.open("com.meridian.chat", "x$(reboot)", "a b").endsWith("--es meridian.wake xreboot --es meridian.from ab"));
        assertTrue(WakeCmd.open("com.meridian.chat", "", null).endsWith("--es meridian.wake none --es meridian.from none"));
        assertNull("not a family package", WakeCmd.open("com.evil.app", "k", "f"));
        assertNull(WakeCmd.open("com.meridian.chat; reboot", "k", "f"));
        assertEquals("am force-stop com.meridian.parallel", WakeCmd.close("com.meridian.parallel"));
        assertNull("Core never closes itself", WakeCmd.close("com.meridian.core"));
    }

    @Test public void closesOnlyWhatCoreOpened() {
        assertTrue(WakeCmd.mayClose("parallel", true, false));
        assertFalse("the owner is using it", WakeCmd.mayClose("parallel", true, true));
        assertFalse("the owner opened it", WakeCmd.mayClose("parallel", false, false));
        assertFalse(WakeCmd.mayClose("core", true, false));
        assertTrue(WakeCmd.started(0, "Starting: Intent { act=android.intent.action.MAIN pkg=com.meridian.parallel }", ""));
        assertFalse(WakeCmd.started(0, "Error: Activity not started, unable to resolve Intent", ""));
        assertFalse(WakeCmd.started(255, "", "Security exception"));
    }

    @Test public void anAppIsNotClosedOnAGuess() {
        assertTrue("Android said nothing", WakeCmd.mayBeInFront("com.meridian.chat", null)); assertTrue(WakeCmd.mayBeInFront("com.meridian.chat", "com.meridian.chat"));
        assertFalse(WakeCmd.mayBeInFront("com.meridian.chat", "com.meridian.parallel"));
    }
}
