package meridian.fixer.ddmin;

import static org.junit.Assert.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class DeltaDebuggingTest {
    @Test public void findsTheTwoLinesThatTogetherFail() {
        List<Integer> in = new ArrayList<>(); for (int i = 1; i <= 40; i++) in.add(i);
        DeltaDebugging.Result<Integer> r = DeltaDebugging.minimize(in, x -> x.contains(7) && x.contains(31) ? DeltaDebugging.Outcome.FAIL : DeltaDebugging.Outcome.PASS, 500);
        assertEquals(Arrays.asList(7, 31), r.minimal);
        assertTrue(r.complete);
        assertTrue("tests: " + r.tests, r.tests < 120);
    }
    @Test public void oneEntityInLogarithmicTime() {
        List<Integer> in = new ArrayList<>(); for (int i = 0; i < 1024; i++) in.add(i);
        DeltaDebugging.Result<Integer> r = DeltaDebugging.minimize(in, x -> x.contains(613) ? DeltaDebugging.Outcome.FAIL : DeltaDebugging.Outcome.PASS, 500);
        assertEquals(Arrays.asList(613), r.minimal);
        assertTrue("tests: " + r.tests, r.tests <= 25);
    }
    @Test public void stopsAtTheLimit() {
        List<Integer> in = new ArrayList<>(); for (int i = 0; i < 64; i++) in.add(i);
        DeltaDebugging.Result<Integer> r = DeltaDebugging.minimize(in, x -> x.size() > 3 ? DeltaDebugging.Outcome.FAIL : DeltaDebugging.Outcome.UNRESOLVED, 5);
        assertFalse(r.complete);
        assertEquals(5, r.tests);
    }
}
