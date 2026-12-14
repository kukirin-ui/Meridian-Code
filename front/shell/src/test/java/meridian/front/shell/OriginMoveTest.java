package meridian.front.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import meridian.front.shell.OriginMove.Entry;
import meridian.front.shell.OriginMove.Result;
import meridian.front.shell.OriginMove.Step;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** The move of the pages' stored data off file:// (OriginMove on a real MoveDir): steps, resume, verification. */
public class OriginMoveTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    static final List<Entry> SOURCE = Arrays.asList(
        new Entry("ls", "", "m-prefs", "{\"theme\":\"oled\"}"),
        new Entry("ls", "", "quote\"key", "line\nbreak \u2028 \u00fcn\u00ef \u20ac"),
        new Entry("idb-schema", "mchat-files", "", "{\"version\":1,\"stores\":[{\"name\":\"f\",\"keyPath\":null,\"autoIncrement\":false,\"indexes\":[]}]}"),
        new Entry("idb", "[\"mchat-files\",\"f\"]", "\"id1\"", "s--- a.txt ---\nhello"),
        new Entry("idb", "[\"mchat-files\",\"f\"]", "\"__library__\"", "J{\"items\":[1,2]}"));

    File dir() throws IOException { return new File(tmp.getRoot(), "origin-move"); }
    OriginMove fresh() throws IOException { return new OriginMove(new MoveDir(dir())); }

    OriginMove exported() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        for (Entry e : SOURCE) m.exported(e);
        assertTrue(m.exportEnd(SOURCE.size()));
        return m;
    }

    static Result readBack(OriginMove m, List<Entry> back) {
        m.checkBegin();
        for (Entry e : back) m.readBack(e);
        return m.verify(back.size());
    }

    @Test public void aNewInstallStartsAtExport() throws IOException {
        assertEquals(Step.EXPORT, fresh().step());
    }

    @Test public void exportStagesEveryEntryAndSurvivesARestart() throws IOException {
        exported();
        OriginMove again = fresh();   // the app was killed after the export
        assertEquals(Step.IMPORT, again.step());
        assertEquals(SOURCE.size(), again.count());
        for (int i = 0; i < SOURCE.size(); i++) assertEquals(SOURCE.get(i).hash(), again.entry(i).hash());
    }

    @Test public void aShortExportIsDroppedAndStaysAtExport() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        m.exported(SOURCE.get(0));
        assertFalse(m.exportEnd(2));
        assertEquals(Step.EXPORT, m.step());
        assertEquals(Step.EXPORT, fresh().step());
    }

    @Test public void anEntryTwiceFailsTheExport() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        m.exported(SOURCE.get(0));
        m.exported(SOURCE.get(0));
        assertFalse(m.exportEnd(2));
        assertEquals(Step.EXPORT, m.step());
    }

    @Test public void anExportCutOffByACrashStartsOverClean() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        m.exported(SOURCE.get(0));
        m.exported(SOURCE.get(1));
        OriginMove again = fresh();   // killed before exportEnd
        assertEquals(Step.EXPORT, again.step());
        assertThrows(IllegalStateException.class, () -> again.exported(SOURCE.get(2)));
        again.exportBegin();
        again.exported(SOURCE.get(2));
        assertTrue(again.exportEnd(1));
        assertEquals(1, again.count());
    }

    @Test public void anExactReadBackIsDoneAndRemovesTheStaging() throws IOException {
        OriginMove m = exported();
        Result r = readBack(m, SOURCE);
        assertTrue(r.toString(), r.ok);
        assertEquals(Step.DONE, m.step());
        assertEquals(Step.DONE, fresh().step());
        String[] left = new File(dir(), "entries").list();
        assertEquals(0, left == null ? 0 : left.length);
    }

    @Test public void aChangedValueIsNotDoneAndCanBeTriedAgain() throws IOException {
        OriginMove m = exported();
        List<Entry> back = new java.util.ArrayList<>(SOURCE);
        back.set(3, new Entry("idb", "[\"mchat-files\",\"f\"]", "\"id1\"", "s--- a.txt ---\nhellO"));
        Result r = readBack(m, back);
        assertFalse(r.ok);
        assertEquals(1, r.changed);
        assertEquals(Step.IMPORT, m.step());
        assertEquals(SOURCE.size(), fresh().count());   // the staging is kept for the next try
        assertTrue(readBack(fresh(), SOURCE).ok);
    }

    @Test public void aMissingEntryIsNotDone() throws IOException {
        OriginMove m = exported();
        Result r = readBack(m, SOURCE.subList(0, SOURCE.size() - 1));
        assertFalse(r.ok);
        assertEquals(1, r.missing);
        assertEquals(Step.IMPORT, m.step());
    }

    @Test public void aWrongCountOrADoubleReadIsNotDone() throws IOException {
        OriginMove m = exported();
        m.checkBegin();
        for (Entry e : SOURCE) m.readBack(e);
        assertFalse(m.verify(SOURCE.size() + 1).ok);
        m.checkBegin();
        for (Entry e : SOURCE) m.readBack(e);
        m.readBack(SOURCE.get(0));
        assertFalse(m.verify(SOURCE.size() + 1).ok);
        assertEquals(Step.IMPORT, m.step());
    }

    @Test public void extraEntriesOnTheNewOriginDoNotHideALoss() throws IOException {
        OriginMove m = exported();
        List<Entry> back = new java.util.ArrayList<>(SOURCE.subList(1, SOURCE.size()));
        back.add(new Entry("ls", "", "other", "x"));
        Result r = readBack(m, back);
        assertFalse(r.ok);
        assertEquals(1, r.missing);
    }

    @Test public void nothingStoredMovesToDone() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        assertTrue(m.exportEnd(0));
        assertTrue(readBack(m, List.of()).ok);
        assertEquals(Step.DONE, m.step());
    }

    @Test public void callsOutOfStepAreRefused() throws IOException {
        OriginMove m = fresh();
        assertThrows(IllegalStateException.class, () -> m.count());
        assertThrows(IllegalStateException.class, () -> m.checkBegin());
        assertThrows(IllegalStateException.class, () -> m.exported(SOURCE.get(0)));
        assertThrows(IllegalStateException.class, () -> m.exportEnd(0));
        OriginMove i = exported();
        assertThrows(IllegalStateException.class, () -> i.exportBegin());
        assertThrows(IllegalStateException.class, () -> i.readBack(SOURCE.get(0)));
        assertThrows(IllegalStateException.class, () -> i.verify(0));
        assertThrows(IndexOutOfBoundsException.class, () -> i.entry(SOURCE.size()));
        assertTrue(readBack(i, SOURCE).ok);
        assertThrows(IllegalStateException.class, () -> i.entry(0));
        assertThrows(IllegalStateException.class, () -> i.exportBegin());
    }

    @Test public void aFailedExportDropsItsPart() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        m.exported(SOURCE.get(0));
        m.exportFailed();
        assertEquals(Step.EXPORT, m.step());
        assertThrows(IllegalStateException.class, () -> m.exported(SOURCE.get(1)));
    }

    @Test public void anUnreadableStepStartsOver() throws IOException {
        exported();
        Files.write(new File(dir(), "step").toPath(), "garbage".getBytes(StandardCharsets.UTF_8));
        assertEquals(Step.EXPORT, fresh().step());
    }

    @Test public void settledClearsWhatACrashLeftAfterDone() throws IOException {
        MoveDir d = new MoveDir(dir());
        d.add(SOURCE.get(0));
        d.step(Step.DONE);
        OriginMove m = new OriginMove(new MoveDir(dir()));
        assertEquals(Step.DONE, m.settled());
        assertEquals(0, new MoveDir(dir()).count());
    }

    @Test public void entriesRefuseUnknownKindsAndNulls() {
        assertThrows(IllegalArgumentException.class, () -> new Entry("cookie", "", "k", "v"));
        assertThrows(IllegalArgumentException.class, () -> new Entry(null, "", "k", "v"));
        assertThrows(IllegalArgumentException.class, () -> new Entry("ls", "", null, "v"));
        assertThrows(IllegalArgumentException.class, () -> new Entry("ls", "", "k", null));
    }

    @Test public void theHashKeepsFieldsApart() {
        assertNotEquals(new Entry("ls", "", "a", "bc").hash(), new Entry("ls", "", "ab", "c").hash());
        assertNotEquals(new Entry("idb", "a", "", "x").hash(), new Entry("idb", "", "a", "x").hash());
        assertEquals(64, SOURCE.get(0).hash().length());
    }

    @Test public void jsonEscapesWhatJavascriptNeeds() {
        assertEquals("[\"ls\",\"\",\"q\\\"\\\\\",\"a\\u000ab\\u2028c\\ud83d\\ude00\"]", new Entry("ls", "", "q\"\\", "a\nb\u2028c\ud83d\ude00").json());
    }

    @Test public void stagedEntriesComeBackByteForByte() throws IOException {
        MoveDir d = new MoveDir(dir());
        Entry big = new Entry("idb", "[\"mchat-files\",\"f\"]", "\"big\"", "s" + "\u00e9".repeat(200_000));
        d.add(big);
        assertEquals(big.hash(), new MoveDir(dir()).get(0).hash());
    }
}
