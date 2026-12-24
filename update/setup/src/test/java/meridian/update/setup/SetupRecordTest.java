package meridian.update.setup;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Before;
import org.junit.Test;

/** The setup's recorder: what happened, in order, kept in Core's files, and a report a person can read. */
public class SetupRecordTest {
    Path dir;
    @Before public void dir() throws Exception { dir = Files.createTempDirectory("setup-record"); }

    @Test public void aRunInWords() {
        SetupRecord r = new SetupRecord(dir);
        r.begin(1_000, "Samsung SM-S947B · Android 16 · arm64-v8a · 24 GB · Core 4.0.4");
        assertTrue(r.event(1_000, "aurora", "running", "voice"));
        assertTrue(r.event(31_000, "aurora", "done", null));
        r.event(32_000, "termux", "needs", "Install Termux");
        r.event(40_000, "termux", "done", null);
        r.event(41_000, "termuxsetup", "running", "packages 1/14");
        r.job(90_000, "setup-1", 1, "E: Unable to locate package vulkan-loader-android\nline", "");
        r.event(91_000, "termuxsetup", "failed", "a package did not install");
        String t = r.report();
        assertTrue(t, t.startsWith("Meridian setup report\nSamsung SM-S947B"));
        assertTrue(t, t.contains("aurora: done (ran 0:00 to 0:30, 30 s)"));
        assertTrue(t, t.contains("termuxsetup: failed (ran 0:40 to 1:30, 50 s): a package did not install"));
        assertTrue(t, t.contains("termuxsetup at 1:30: a package did not install") && t.contains("job setup-1 exit 1"));
        assertTrue("a job's output is in the report: " + t, t.contains("Unable to locate package vulkan-loader-android"));
        assertTrue(t, t.contains("Everything, in order") && t.contains("1:30 STEP termuxsetup failed a package did not install"));
    }

    @Test public void aRunningStepIsKeptAtMostEveryFiveSeconds() {
        SetupRecord r = new SetupRecord(dir);
        r.begin(0, "h");
        assertTrue(r.event(0, "termuxsetup", "running", "1%"));
        assertFalse(r.event(1_000, "termuxsetup", "running", "2%"));
        assertFalse("the same state and detail is never kept twice", r.event(1_500, "termuxsetup", "running", "1%"));
        assertTrue(r.event(6_000, "termuxsetup", "running", "9%"));
        assertTrue("a new state is kept at once", r.event(6_100, "termuxsetup", "failed", "x"));
    }

    @Test public void theReportIsTheLastRunAndLinesSurviveEscaping() throws Exception {
        SetupRecord r = new SetupRecord(dir);
        r.begin(0, "first"); r.event(0, "termux", "failed", "old");
        r.begin(100_000, "second"); r.event(100_000, "termux", "done", "tab\there\nand a line");
        String t = r.report();
        assertTrue(t, t.contains("second") && !t.contains("first") && !t.contains("old"));
        assertTrue(t, t.contains("tab\there and a line") || t.contains("tab\there"));
        assertEquals("one line per entry, whatever the text holds", 4, Files.readAllLines(r.file()).size());
    }

    @Test public void finishedMeansEveryStepEnded() {
        Map<String, String> s = new LinkedHashMap<>();
        assertFalse(SetupRecord.finished(s));
        s.put("aurora", "done"); s.put("termux", "running");
        assertFalse(SetupRecord.finished(s));
        s.put("termux", "needs"); s.put("translator", "optional"); s.put("termuxsetup", "failed");
        assertTrue(SetupRecord.finished(s));
        s.put("later", "waiting"); assertTrue("it waits for the owner: now he wants the report", SetupRecord.finished(s));
        s.put("later", "running"); assertFalse(SetupRecord.finished(s));
    }

    @Test public void aNoteIsNoProblem() throws Exception {
        SetupRecord r = new SetupRecord(Files.createTempDirectory("rec")); r.begin(0, "h"); r.note(5, "the Coder's tools: installed");
        assertTrue(r.report(), r.report().contains("Problems\n  none\n") && r.report().contains("Notes\n  at 0:00: the Coder's tools: installed"));
    }

    @Test public void aBigFileKeepsItsNewestHalfAndTheRunsStart() throws Exception {
        SetupRecord r = new SetupRecord(dir);
        r.begin(0, "the run");
        String big = "x".repeat(4000);
        for (int i = 0; i < 700; i++) r.note(i, big + i);
        assertTrue(Files.size(r.file()) <= SetupRecord.MAX + 8000);
        assertTrue("the run's start survives a cut", r.report().contains("the run"));
        assertTrue(r.report().contains("x699"));
    }
}
