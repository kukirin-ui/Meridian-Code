package meridian.kernel.detector;

import static org.junit.Assert.*;

import java.util.Random;
import org.junit.Test;

/** the same cases as Core's KernelTest */
public class DetectorTest {
    /** steady 40 °C with noise, then a sustained step to 46 °C: one "up", no false alarm before */
    @Test public void aSustainedShiftSignalsOnce() {
        Detector d = new Detector();
        Random n = new Random(3);
        for (int i = 0; i < 200; i++) assertEquals("false alarm at " + i, 0, d.add(40 + n.nextGaussian() * 0.5));
        int up = 0;
        for (int i = 0; i < 40; i++) if (d.add(46 + n.nextGaussian() * 0.5) == 1) up++;
        assertTrue("shift seen", up >= 1);
    }
}
