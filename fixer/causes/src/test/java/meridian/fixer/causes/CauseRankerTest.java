package meridian.fixer.causes;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;
import meridian.fixer.checks.Check;

public class CauseRankerTest {
    private static Check.Outcome out(String id, Check.Result r) {
        Check c = new Check(id, "f", id, "", (o, rc) -> Check.Verdict.of(r));
        return c.ran("", 0);
    }
    @Test public void aHighCauseNeedsItsChecks() {
        Cause c = new Cause("no-zlib", "missing-header", "zlib headers are not installed", Cause.Confidence.HIGH, false, null,
            Collections.singletonList(Cause.Requirement.pass("c.zlib-missing")), null);
        List<Cause> r = CauseRanker.rank(Collections.singletonList(c), Collections.singletonList(out("c.zlib-missing", Check.Result.UNKNOWN)), "build", "x", 0);
        assertEquals(Cause.Confidence.MEDIUM, r.get(0).confidence());
        assertFalse(r.get(0).confirmed());
        assertTrue(r.get(0).evidence().get(0).startsWith("Confidence reduced"));
    }
    @Test public void aContradictedCauseIsDropped() {
        Cause c = new Cause("no-space", "no-space", "storage is full", Cause.Confidence.MEDIUM, false, null, null, Collections.singletonList("f.storage"));
        Cause d = new Cause("perm", "perm", "permission", Cause.Confidence.LOW, false, null, null, null);
        List<Cause> r = CauseRanker.rank(Arrays.asList(c, d), Collections.singletonList(out("f.storage", Check.Result.PASS)), "build", "x", 0);
        assertEquals(1, r.size());
        assertEquals("perm", r.get(0).id);
    }
    @Test public void nothingLeftIsSaidAsIt() {
        List<Cause> r = CauseRanker.rank(Collections.emptyList(), Collections.emptyList(), "unknown", "boom", 2);
        assertEquals("unrecognised", r.get(0).id);
        assertEquals(Cause.Confidence.LOW, r.get(0).confidence());
        assertTrue(r.get(0).text.startsWith("No diagnostic method"));
        assertEquals(Arrays.asList("error line: boom", "2 further error lines followed the first one"), r.get(0).evidence());
    }
    @Test public void strongestFirstAtMostThree() {
        List<Cause> in = Arrays.asList(new Cause("a", "f", "a", Cause.Confidence.LOW, false, null, null, null), new Cause("b", "f", "b", Cause.Confidence.HIGH, true, null, null, null),
            new Cause("c", "f", "c", Cause.Confidence.MEDIUM, false, null, null, null), new Cause("d", "f", "d", Cause.Confidence.LOW, false, null, null, null), new Cause("b", "f", "b2", Cause.Confidence.LOW, false, null, null, null));
        List<Cause> r = CauseRanker.rank(in, Collections.emptyList(), "f", "", 0);
        assertEquals("b", r.get(0).id); assertEquals("c", r.get(1).id); assertEquals("a", r.get(2).id); assertEquals(3, r.size());
        assertFalse(r.get(0).confirmed());                /* stated by the program, not proved by a check */
    }
}
