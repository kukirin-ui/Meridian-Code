package meridian.core.work;

import org.junit.Test;
import static org.junit.Assert.*;

public class TermuxJobClassTest {

    @Test public void mapsExplicitCallerKinds() {
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.fromExtra("build"));
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.fromExtra(" BUILD "));
        assertEquals(TermuxJobClass.Kind.DOWNLOAD, TermuxJobClass.fromExtra("download"));
        assertEquals(TermuxJobClass.Kind.DOWNLOAD, TermuxJobClass.fromExtra("Download"));
        assertEquals(TermuxJobClass.Kind.INDEX, TermuxJobClass.fromExtra("index"));
        assertEquals(TermuxJobClass.Kind.UPKEEP, TermuxJobClass.fromExtra("upkeep"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("light"));
        assertEquals(TermuxJobClass.Kind.TEST, TermuxJobClass.fromExtra("test"));
        assertTrue(TermuxJobClass.Kind.TEST.needsGovernor() && !TermuxJobClass.Kind.TEST.pausable);
    }

    @Test public void defaultsMissingBlankOrUnknownExtraToLight() {
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra(null));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra(""));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("   "));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("unknown"));
    }

    @Test public void neverGuessesKindFromScriptTextOrFilenames() {
        /* Passing script text, comments, or filenames instead of an explicit kind token must never hijack classification. */
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("cat gcc_notes.txt # gcc -O2"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("echo 'make -j8' > notes.txt"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("cmake -B build && ninja -C build # stop.sh"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("curl -L https://example.com/model.gguf"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.fromExtra("python3 ~/.meridian/build_vectors.py"));
    }

    @Test public void resourceSharesMatchGovernorContract() {
        assertTrue(TermuxJobClass.Kind.BUILD.needsGovernor());
        assertFalse("builds must never be pausable half-way", TermuxJobClass.Kind.BUILD.pausable);
        assertEquals(512, TermuxJobClass.Kind.BUILD.ramMb);
        assertEquals(2, TermuxJobClass.Kind.BUILD.bigCores);

        assertTrue(TermuxJobClass.Kind.DOWNLOAD.needsGovernor());
        assertTrue(TermuxJobClass.Kind.DOWNLOAD.pausable);
        assertTrue(TermuxJobClass.Kind.DOWNLOAD.net);
        assertEquals(128, TermuxJobClass.Kind.DOWNLOAD.ramMb);

        assertTrue(TermuxJobClass.Kind.INDEX.needsGovernor());
        assertTrue(TermuxJobClass.Kind.INDEX.pausable);
        assertEquals(256, TermuxJobClass.Kind.INDEX.ramMb);
        assertEquals(1, TermuxJobClass.Kind.INDEX.bigCores);

        assertTrue(TermuxJobClass.Kind.UPKEEP.needsGovernor());
        assertTrue(TermuxJobClass.Kind.UPKEEP.pausable);
        assertEquals(64, TermuxJobClass.Kind.UPKEEP.ramMb);

        assertFalse(TermuxJobClass.Kind.LIGHT.needsGovernor());
        assertEquals(0, TermuxJobClass.Kind.LIGHT.ramMb);
        assertEquals(0, TermuxJobClass.Kind.LIGHT.bigCores);
    }
}
