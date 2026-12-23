package meridian.engine.memory;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** the one way up the contexts: the largest that fits, never below the one set, never past what the Fit can tell */
public final class RoomTest {
    static Fit.Result at(long needMb, long freeMb) {
        Fit.Status s = Fit.status(needMb, 1024, 0, freeMb);
        return new Fit.Result(s, "", "", needMb * Fit.MIB, 0, 0, 0, 0, 0, freeMb, freeMb, new Fit.Policy(), 0);
    }
    /** a model of 3 GB whose context costs 1 MB for every 4 tokens of thousand */
    static long need(int ctx) { return 3000 + ctx / 4; }

    @Test public void theLargestContextThatFitsIsTaken() {
        assertEquals(65536, Room.largest(4096, Room.MAX, c -> at(need(c), 40000)).ctx);
        assertEquals(32768, Room.largest(4096, 32768, c -> at(need(c), 40000)).ctx);
        Room.Pick p = Room.largest(4096, Room.MAX, c -> at(need(c), 8200));
        assertEquals("the margin is kept free", 16384, p.ctx); assertEquals(Fit.Status.FIT, p.fit.status);
    }
    @Test public void theContextSetNowIsAStepOfItsOwn() {
        List<Integer> tried = new ArrayList<>();
        assertEquals(6000, Room.largest(6000, Room.MAX, c -> { tried.add(c); return at(need(c), 5600); }).ctx);
        assertFalse("nothing below it is tried", tried.contains(4096));
        assertEquals("none fits: nothing is said to", 0, Room.largest(6000, Room.MAX, c -> at(need(c), 3000)).ctx);
    }
    @Test public void whatTheFitCannotTellIsNotTaken() {
        Room.Pick p = Room.largest(4096, Room.MAX, c -> at(-1, 8000));
        assertEquals(0, p.ctx); assertEquals(Fit.Status.UNKNOWN, p.fit.status);
    }
}
