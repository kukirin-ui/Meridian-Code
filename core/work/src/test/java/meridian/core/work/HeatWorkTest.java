package meridian.core.work;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

public class HeatWorkTest {
    @Test public void theLongTaskSaysWhatTheHeatIsFor() {
        assertEquals("coder", HeatWork.of("Coder: a snake game", "models"));
        assertEquals("coder", HeatWork.of("Coder: a snake game", "jobs"));
        assertEquals("fixer", HeatWork.of("Auto feed: case 4", "models"));
        assertEquals("media", HeatWork.of("Media: a video", ""));
        assertEquals("tests", HeatWork.of("Speed test", "models"));
    }
    @Test public void withoutATaskItIsTheJobItself() {
        assertEquals("models", HeatWork.of("", "models")); assertEquals("models", HeatWork.of("Chat: hello", "models"));
        assertEquals("tests", HeatWork.of(null, "tests")); assertEquals("jobs", HeatWork.of("", "jobs"));
    }
    @Test public void aSmallCommandNeverWaits() { assertEquals("", HeatWork.of("Coder: x", "")); assertEquals("", HeatWork.of("", null)); }
}
