package meridian.kernel.rhythm;

import static org.junit.Assert.*;

import org.junit.Test;

/** the same cases as Core's KernelTest */
public class RhythmTest {
    /** three weeks of nights quiet and charging (00-07), days busy; from Monday noon the rest window is that night */
    @Test public void theRestWindowIsTheQuietNight() {
        Rhythm rh = new Rhythm();
        for (int wk = 0; wk < 3; wk++) for (int hb = 0; hb < 168; hb++) { int h = hb % 24; rh.observe(hb, h < 7 ? 0 : 45, h < 7); }
        double[] w = rh.restWindow(12);
        assertTrue("rest window starts at night, got bin " + w[0], w[0] >= 24 && w[0] % 24 < 7);
        assertTrue("quiet enough: " + w[2], w[2] > 0.4);
    }
}
