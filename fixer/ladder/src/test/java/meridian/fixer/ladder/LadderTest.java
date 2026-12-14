package meridian.fixer.ladder;

import static org.junit.Assert.*;
import java.util.Arrays;
import org.junit.Test;

public class LadderTest {
    private static Fix f(Fix.Level l, String title, String cmd) { return new Fix(l, "c", title, "", "", "none", "none", cmd, "", ""); }
    @Test public void smallestFirstDuplicatesOnce() {
        Ladder l = new Ladder(Arrays.asList(f(Fix.Level.REPAIR, "install zlib", "pkg install -y zlib"), f(Fix.Level.INSPECT, "look", "ls $PREFIX/include"),
            f(Fix.Level.REPAIR, "install zlib and pkg-config", "pkg install -y zlib\npkg install -y pkg-config"), f(Fix.Level.ADVANCED, "reinstall", "pkg reinstall clang")));
        assertEquals(3, l.rungs().size());
        assertEquals("look", l.rungs().get(0).title);
        assertEquals("install zlib and pkg-config", l.rungs().get(1).title);   /* the rung that contains the other is kept */
        assertEquals(Fix.Level.ADVANCED, l.rungs().get(2).level);
    }
    @Test public void anInspectThatWritesIsReviewed() {
        Fix x = f(Fix.Level.INSPECT, "clean", "rm -rf build");
        assertEquals(Fix.Level.REPAIR, x.level);
        assertEquals("low", x.risk);
    }
    @Test public void aFailedVerificationGoesBackToDiagnosis() {
        Ladder l = new Ladder(Arrays.asList(f(Fix.Level.INSPECT, "a", "ls"), f(Fix.Level.REPAIR, "b", "pkg install -y b")));
        assertEquals("a", l.current().title);
        assertEquals(Ladder.State.OFFERED, l.skip());
        assertEquals("b", l.current().title);
        assertEquals(Ladder.State.BACK_TO_DIAGNOSIS, l.verified(false));
        assertNull(l.current());
        try { l.skip(); fail(); } catch (IllegalStateException e) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        Ladder ok = new Ladder(Arrays.asList(f(Fix.Level.REPAIR, "b", "pkg install -y b")));
        assertEquals(Ladder.State.VERIFIED, ok.verified(true));
        assertEquals(Ladder.State.EXHAUSTED, new Ladder(Arrays.asList()).state());
    }
}
