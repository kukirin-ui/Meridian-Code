package meridian.kernel.bandit;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.Test;

/** the same cases as Core's KernelTest */
public class BanditTest {
    /** Ranker: arm b pays 80%, arm a 20%; Thompson sampling settles on b */
    @Test public void thompsonSettlesOnTheBetterArm() {
        Random rnd = new Random(7);
        Ranker r = new Ranker(0.99);
        List<String> acts = Arrays.asList("a", "b");
        int b = 0;
        for (int i = 0; i < 400; i++) {
            String pick = r.choose(acts, "ctx", rnd);
            double p = "b".equals(pick) ? 0.8 : 0.2;
            r.update(pick, "ctx", rnd.nextDouble() < p ? 1 : 0);
            if (i >= 300 && "b".equals(pick)) b++;
        }
        assertTrue("b chosen " + b + "/100 in the last 100", b >= 85);
        assertEquals("b", r.rank(acts, "ctx").get(0));
    }
}
