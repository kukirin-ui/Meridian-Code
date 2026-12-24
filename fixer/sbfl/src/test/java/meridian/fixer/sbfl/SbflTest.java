package meridian.fixer.sbfl;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class SbflTest {
    @Test public void aLineOnlyFailingRunsReachLeads() {
        Map<String, Integer> failed = new HashMap<>(), passed = new HashMap<>();
        failed.put("a.py:3", 4); passed.put("a.py:3", 6);       /* run everywhere */
        failed.put("a.py:9", 4);                                 /* only in failing runs */
        List<Sbfl.Location> r = Sbfl.rerank(Arrays.asList(new Sbfl.Location("a.py", 3, 1), new Sbfl.Location("a.py", 9, 1)), failed, passed, 4);
        assertEquals(9, r.get(0).line);
        assertEquals(2.0, r.get(0).w, 0);                         /* Ochiai 1 */
        assertEquals(1 + 0.6325, r.get(1).w, 1e-12);              /* 4 / sqrt(4 * 10) */
        assertSame(r.get(0).getClass(), Sbfl.Location.class);
        List<Sbfl.Location> same = Arrays.asList(new Sbfl.Location("a.py", 3, 1));
        assertSame(same, Sbfl.rerank(same, failed, passed, 0));
    }

    @Test public void countsThatCannotBe() {
        assertEquals(0, Sbfl.ochiai(-1, 2, 3), 0); assertEquals(0, Sbfl.ochiai(1, 2, -3), 0);
        assertTrue(Sbfl.ochiai(9, 0, 3) <= 1); assertTrue(Sbfl.ochiai(1, -5, 3) > 0);
    }
}
