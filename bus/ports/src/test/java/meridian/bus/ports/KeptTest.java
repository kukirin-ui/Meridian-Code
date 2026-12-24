package meridian.bus.ports;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** The page has the last answer at once; whoever answers slowly is waited for in the background only. */
public class KeptTest {
    @Test public void thePageNeverWaitsAndHearsOfAChange() {
        List<Runnable> back = new ArrayList<>(); List<Integer> told = new ArrayList<>(); long[] t = { 0 }; int[] core = { 7 }, reads = { 0 };
        Kept<Integer> k = new Kept<>(1000, back::add, () -> t[0]);
        assertNull(k.now(() -> { reads[0]++; return core[0]; }, told::add));
        for (int i = 0; i < 20; i++) k.now(() -> { reads[0]++; return core[0]; }, told::add);
        assertEquals("one reading at a time", 1, back.size()); assertEquals("and none on the page's thread", 0, reads[0]);
        back.remove(0).run(); assertEquals(List.of(7), told);
        assertEquals((Integer) 7, k.now(() -> core[0], told::add)); assertEquals("fresh: not read again", 0, back.size());
        t[0] = 1000; core[0] = 8; assertEquals((Integer) 7, k.now(() -> core[0], told::add)); back.remove(0).run();
        assertEquals(List.of(7, 8), told); assertEquals((Integer) 8, k.now(() -> core[0], told::add));
        t[0] = 2000; k.now(() -> { throw new IllegalStateException(); }, told::add);
        try { back.remove(0).run(); } catch (IllegalStateException e) { /* the reader failed */ }
        assertEquals("the last answer stays, and it is tried again", (Integer) 8, k.now(() -> core[0], told::add)); assertEquals(1, back.size());
    }
}
