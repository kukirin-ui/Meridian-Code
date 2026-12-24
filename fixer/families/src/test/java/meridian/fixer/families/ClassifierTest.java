package meridian.fixer.families;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;
import meridian.fixer.evidence.Snapshot;

public class ClassifierTest {
    private static Classifier families() {
        return new Classifier()
            .register(new Family("build", Family.Layer.SURFACE, Arrays.asList(new Family.Sign("make: \\*\\*\\*", 2, "make"), new Family.Sign("^\\s*(?:make|cmake)\\b", 1, "cmd", true))))
            .register(new Family("missing-header", Family.Layer.ROOT, Collections.singletonList(new Family.Sign("fatal error: '([^']+)' file not found", 3, "header"))))
            .register(new Family("llama", Family.Layer.SURFACE, Collections.singletonList(new Family.Sign("\\bllama-server\\b", 1, "cmd", true))))
            .register(new Family("no-space", Family.Layer.ROOT, Collections.singletonList(new Family.Sign("No space left on device", 3, "space"))));
    }
    @Test public void familyOwnsAnImmutableCopyOfSigns() {
        java.util.List<Family.Sign> signs = new java.util.ArrayList<>();
        signs.add(new Family.Sign("first", 1, "first"));
        Family family = new Family("sample", Family.Layer.ROOT, signs);
        signs.clear();
        assertEquals(1, family.signs.size());
        assertEquals("first", family.signs.get(0).kind);
        try {
            family.signs.add(new Family.Sign("later", 1, "later"));
            fail("family signs must be immutable");
        } catch (UnsupportedOperationException expected) { }
    }

    @Test public void theSurfaceLeadsAndTheRootContributes() {
        Snapshot s = Snapshot.builder("PH-1", "t").cmd("make").out("foo.c:3: fatal error: 'zlib.h' file not found\nmake: *** [all] Error 1\nexit 2").build();
        Classifier.Result r = families().classify(s);
        assertEquals("build", r.primary);
        assertEquals(Collections.singletonList("missing-header"), r.contributing);
        assertEquals("zlib.h", r.hits.stream().filter(h -> h.family.id.equals("missing-header")).findFirst().get().found.get(0).groups.get(0));
    }
    @Test public void aSurfaceKnownOnlyFromTheCommandDoesNotHideTheRoot() {
        Snapshot s = Snapshot.builder("PH-2", "t").cmd("llama-server -m x").out("write: No space left on device\nexit 1").build();
        assertEquals("no-space", families().classify(s).primary);
    }
    @Test public void nothingKnownIsUnknown() {
        assertEquals(Classifier.UNKNOWN, families().classify(Snapshot.builder("PH-3", "t").cmd("foo").out("weird\nexit 1").build()).primary);
    }

    /** a root family known only from the command line does not push the surface aside (the audit of 24.12.) */
    @Test public void aRootKnownOnlyFromTheCommandDoesNotCount() {
        Classifier c = new Classifier().register(new Family("run", Family.Layer.SURFACE, java.util.Arrays.asList(new Family.Sign("llama", 1, "context", true))))
            .register(new Family("space", Family.Layer.ROOT, java.util.Arrays.asList(new Family.Sign("llama", 5, "context", true))));
        assertEquals("run", c.classify(meridian.fixer.evidence.Snapshot.builder("a", "t").cmd("llama-cli x").out("nothing").build()).primary);
        try { new Family("abc", null, null); fail(); } catch (IllegalArgumentException e) { }
    }
}
