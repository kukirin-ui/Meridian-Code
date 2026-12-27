package meridian.bus.ports;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import org.junit.Test;

/** The doors of Core's desk: nobody is sent away while there is a place in the line, no app shuts the others out, and an ask
 *  that an answer needs does not wait for the door its own answer holds. */
public class DoorsTest {
    private static final BooleanSupplier NO = () -> false;
    private final AskDesk.Doors d = new AskDesk.Doors();

    private Thread come(String app, List<String> in) {
        Thread t = new Thread(() -> { try { if (d.enter(app, "", NO, NO) == AskDesk.Doors.IN) in.add(app); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } });
        t.setDaemon(true); t.start(); return t;
    }
    private static void until(BooleanSupplier b) throws InterruptedException { for (int i = 0; i < 100 && !b.getAsBoolean(); i++) Thread.sleep(20); assertTrue(b.getAsBoolean()); }

    @Test public void oneMoreWaitsForItsTurnInsteadOfBeingSentAway() throws Exception {
        for (int i = 0; i < AskDesk.AT_ONCE; i++) assertEquals(AskDesk.Doors.IN, d.enter("chat", "r" + i, NO, NO));
        List<String> in = Collections.synchronizedList(new ArrayList<>());
        come("parallel", in); Thread.sleep(80); assertTrue(in.isEmpty());
        d.leave("chat", "r0"); until(() -> in.size() == 1);
        assertEquals(AskDesk.Doors.LATE, d.enter("chat", "", () -> true, NO));
        assertEquals(AskDesk.Doors.STOPPED, d.enter("chat", "", NO, () -> true));
    }

    @Test public void aBusyAppDoesNotShutTheOthersOut() throws Exception {
        for (int i = 0; i < AskDesk.AT_ONCE; i++) assertEquals(AskDesk.Doors.IN, d.enter("parallel", "", NO, NO));
        List<String> in = Collections.synchronizedList(new ArrayList<>());
        for (int i = 0; i < 4; i++) come("parallel", in);
        Thread.sleep(80); come("chat", in); Thread.sleep(80);
        d.leave("parallel", ""); until(() -> in.size() == 1);
        assertEquals("the app that came last goes in first: the other one has more than its share", "chat", in.get(0));
        for (int i = 0; i < 4; i++) d.leave("parallel", "");
        until(() -> in.size() == 5);
    }

    @Test public void anAskThatAnAnswerNeedsGoesInWithIt() throws Exception {
        for (int i = 0; i < AskDesk.AT_ONCE; i++) assertEquals(AskDesk.Doors.IN, d.enter("chat", "r" + i, NO, NO));
        assertEquals(AskDesk.Doors.GUEST, d.enter("parallel", "r3", () -> true, NO));
        assertEquals("the same app with the same run is one more ask, not an answer's", AskDesk.Doors.LATE, d.enter("chat", "r3", () -> true, NO));
    }

    @Test public void aFullLineSaysSo() throws Exception {
        for (int i = 0; i < AskDesk.AT_ONCE; i++) d.enter("chat", "", NO, NO);
        List<String> in = Collections.synchronizedList(new ArrayList<>());
        List<Thread> t = new ArrayList<>(); for (int i = 0; i < AskDesk.WAITING; i++) t.add(come("chat", in));
        until(() -> { for (Thread x : t) if (x.getState() != Thread.State.TIMED_WAITING) return false; return true; });
        assertEquals(AskDesk.Doors.FULL, d.enter("gaming", "", NO, NO));
        for (int i = 0; i < AskDesk.AT_ONCE; i++) d.leave("chat", "");
        until(() -> in.size() == AskDesk.WAITING);
    }
}
