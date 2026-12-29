package meridian.core.ledger;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class MorningTest {
    private final List<Journal.Entry> all = new ArrayList<>();
    private void line(long at, long count, String kind, String subject, String from, String to, String words) { all.add(0, new Journal.Entry(all.size() + 1, at, at, count, kind, subject, from, to, words, null, "b")); }

    @Test public void onceADayAndOnlyInTheMorning() {
        assertTrue(Morning.due(6, "d2", "d1")); assertTrue(Morning.due(11, "d2", ""));
        assertFalse(Morning.due(5, "d2", "d1")); assertFalse(Morning.due(12, "d2", "d1")); assertFalse(Morning.due(8, "d2", "d2"));
    }
    @Test public void aQuietNightSaysNothing() {
        assertNull(Morning.of(all, 0));
        line(50, 1, Journal.FAILURE, "supervisor chat", null, "started again", "Chat was started again.");
        assertNull("what was before the night is not told", Morning.of(all, 100));
        line(150, 1, Journal.NOTE, "governor heat", null, "shift", "The phone has cooled down.");
        line(160, 1, "selftest", "summary", "", "", "fine");
        assertNull("notes and tests are not news", Morning.of(all, 100));
    }
    @Test public void whatCameBackByItselfIsLeftOutAndWhatDidNotComesFirst() {
        line(110, 1, Journal.CHANGE, "a:x", "ok", "failed", "X does not answer."); line(120, 1, Journal.CHANGE, "a:x", "failed", "ok", "X answers.");
        assertNull(Morning.of(all, 100));
        line(130, 3, Journal.FAILURE, "supervisor chat", null, "started again", "Chat stood still and was started again.");
        line(140, 1, Journal.CHANGE, "b:y", "ok", "missing", "Y is gone.");
        line(150, 1, Journal.CHANGE, "c:z", "missing", "failed", "Z was not well in the evening either.");
        Morning.Report r = Morning.of(all, 100);
        assertEquals("Good morning. One thing needs a look", r.title); assertEquals("Y is gone.\nChat stood still and was started again. (3 times)", r.text);
        assertEquals(2, r.things); assertEquals(1, r.open);
    }
    @Test public void heatGuardsPauseIsToldAndThatItWentOn() {
        line(110, 1, Journal.NOTE, "heat guard LOOPS", null, "paused", "Loops: 56 degrees."); line(120, 1, Journal.NOTE, "heat guard LOOPS", null, "goes on", "Loops goes on: the phone has cooled.");
        Morning.Report r = Morning.of(all, 100); assertEquals("Good morning. All is well; this happened in the night", r.title); assertEquals("Loops goes on: the phone has cooled.", r.text);
    }
    @Test public void moreThanThreeAreCounted() {
        for (int i = 0; i < 5; i++) line(110 + i, 1, Journal.FAILURE, "supervisor p" + i, null, "started again", "P" + i + " was started again.");
        assertTrue(Morning.of(all, 100).text.endsWith("\nand 2 more"));
    }
}
