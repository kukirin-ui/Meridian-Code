package meridian.update.release;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.Test;

public class ConfirmGateTest {
    @Test public void confirmInBackgroundIsDeferredUntilReturnToFront() {
        ConfirmGate<String> gate = new ConfirmGate<>();
        List<String> launched = new ArrayList<>();

        gate.setFront(false);
        boolean shownNow = gate.onPending("confirm-intent-1", 1000L, true, i -> { launched.add(i); return true; });

        assertFalse("must not launch while in background", shownNow);
        assertTrue("nothing launched in background", launched.isEmpty());
        assertTrue("confirm screen must remain waiting", gate.isWaiting());

        // App returns to foreground
        assertTrue("returning to front with pending confirm should schedule reopen", gate.setFront(true));
        boolean reopened = gate.onResumeCheck(true, 2200L, i -> { launched.add(i); return true; });

        assertTrue("must launch once app is back in front", reopened);
        assertEquals(1, launched.size());
        assertEquals("confirm-intent-1", launched.get(0));
    }
}
