package meridian.core.work;

import org.junit.Test;
import static org.junit.Assert.*;

public class TermuxJobClassTest {

    @Test public void classifiesBuildsAndBenchmarksAsNonPausableBuild() {
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.classify("cmake -B build && ninja -C build"));
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.classify("sh ~/.meridian/engine/bench-runner/script/bench.sh 8080"));
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.classify("./gradlew assembleRelease"));
        assertEquals(TermuxJobClass.Kind.BUILD, TermuxJobClass.classify("cargo build --release"));
        assertFalse("builds must never be pausable half-way", TermuxJobClass.Kind.BUILD.pausable);
        assertEquals(512, TermuxJobClass.Kind.BUILD.ramMb);
        assertEquals(2, TermuxJobClass.Kind.BUILD.bigCores);
    }

    @Test public void classifiesDownloadsAndInstallsAsPausableDownload() {
        assertEquals(TermuxJobClass.Kind.DOWNLOAD, TermuxJobClass.classify("curl -L -o model.gguf https://huggingface.co/x/y"));
        assertEquals(TermuxJobClass.Kind.DOWNLOAD, TermuxJobClass.classify("sh ~/.meridian/engine/start-port/script/fetch-model.sh 8080"));
        assertEquals(TermuxJobClass.Kind.DOWNLOAD, TermuxJobClass.classify("pkg install -y python clang"));
        assertTrue(TermuxJobClass.Kind.DOWNLOAD.pausable);
        assertTrue(TermuxJobClass.Kind.DOWNLOAD.net);
    }

    @Test public void classifiesIndexingAsPausableIndex() {
        assertEquals(TermuxJobClass.Kind.INDEX, TermuxJobClass.classify("python3 ~/.meridian/build_vectors.py --fresh"));
        assertEquals(TermuxJobClass.Kind.INDEX, TermuxJobClass.classify("sh ~/.meridian/search-up.sh"));
        assertTrue(TermuxJobClass.Kind.INDEX.pausable);
    }

    @Test public void keepsStopPortAndQuickProbesLight() {
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.classify("sh ~/.meridian/engine/stop-port/script/stop.sh 8081"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.classify("cat ~/.meridian/ports/8080/preset.env"));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.classify(""));
        assertEquals(TermuxJobClass.Kind.LIGHT, TermuxJobClass.classify(null));
    }
}
