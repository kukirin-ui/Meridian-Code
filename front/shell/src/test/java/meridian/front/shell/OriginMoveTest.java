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

    @Test public void stagingPreservesUnpairedUtf16Surrogates() throws IOException {
        MoveDir d = new MoveDir(dir());
        d.clear();
        String exact = "before-" + (char) 0xD800 + "-middle-" + (char) 0xDC00 + "-after";
        Entry source = new Entry("ls", exact, exact, exact);
        d.add(source);
        Entry restored = d.get(0);
        assertEquals(exact, restored.store);
        assertEquals(exact, restored.key);
        assertEquals(exact, restored.value);
        assertEquals(source.hash(), restored.hash());
        Entry different = new Entry("ls", exact, exact, "before-" + (char) 0xD801 + "-middle-" + (char) 0xDC00 + "-after");
        assertNotEquals(source.hash(), different.hash());
    }

    @Test public void anExportUsesOneJournalForAllEntriesAndSurvivesARestart() throws IOException {
        OriginMove m = fresh();
        m.exportBegin();
        for (Entry e : SOURCE) m.exported(e);
        assertTrue(m.exportEnd(SOURCE.size()));
        String[] files = new File(dir(), "entries").list();
        assertEquals(1, files == null ? 0 : files.length);
        assertEquals("records.bin", files[0]);
        OriginMove again = fresh();
        assertEquals(SOURCE.size(), again.count());
        for (int i = 0; i < SOURCE.size(); i++) assertEquals(SOURCE.get(i).hash(), again.entry(i).hash());
    }

    @Test public void stagingStillReadsLegacyUtf8Entries() throws IOException {
        File entries = new File(dir(), "entries");
        assertTrue(entries.mkdirs());
        String[] fields = { "ls", "store", "key", "legacy value" };
        try (java.io.DataOutputStream out = new java.io.DataOutputStream(
                new java.io.FileOutputStream(new File(entries, "00000000")))) {
            for (String field : fields) {
                byte[] bytes = field.getBytes(StandardCharsets.UTF_8);
                out.writeInt(bytes.length);
                out.write(bytes);
            }
        }
        Entry restored = new MoveDir(dir()).get(0);
        assertEquals(fields[0], restored.kind);
        assertEquals(fields[1], restored.store);
        assertEquals(fields[2], restored.key);
        assertEquals(fields[3], restored.value);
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

    @Test public void aChangedValueIsNotDoneAndTheNextStartExportsAgain() throws IOException {
        OriginMove m = exported();
        List<Entry> back = new java.util.ArrayList<>(SOURCE);
        back.set(3, new Entry("idb", "[\"mchat-files\",\"f\"]", "\"id1\"", "s--- a.txt ---\nhellO"));
        Result r = readBack(m, back);
        assertFalse(r.ok);
        assertEquals(1, r.changed);
        assertEquals(Step.IMPORT, m.step());
        assertEquals(Step.EXPORT, m.abandon());
        assertEquals(Step.EXPORT, fresh().settled());
        assertEquals(0, new MoveDir(dir()).count());
    }

    /* H1: the import failed, the app ran on file:// and the user changed and added data there; the next start must
       move what the old origin holds now, never the stale staging of the failed import */
    @Test public void dataWrittenBetweenAFailedImportAndTheNextStartIsWhatMoves() throws IOException {
        OriginMove m = exported();
        assertFalse(readBack(m, SOURCE.subList(0, 2)).ok);   // the import page wrote only part, then failed
        assertEquals(Step.EXPORT, m.abandon());               // AssetOrigin falls back to file://
        Entry changed = new Entry("ls", "", "m-prefs", "{\"theme\":\"light\"}"), added = new Entry("ls", "", "new-chat", "hi");
        List<Entry> now = new java.util.ArrayList<>(SOURCE);
        now.set(0, changed);
        now.add(added);
        OriginMove next = fresh();                            // the next start of the app
        assertEquals(Step.EXPORT, next.settled());
        next.exportBegin();
        for (Entry e : now) next.exported(e);
        assertTrue(next.exportEnd(now.size()));
        assertEquals(now.size(), next.count());
        assertEquals(changed.hash(), next.entry(0).hash());
        assertEquals(added.hash(), next.entry(now.size() - 1).hash());
        assertFalse("the stale value never verifies", readBack(next, SOURCE).ok);
        next.abandon();
        OriginMove last = fresh();
        assertEquals(Step.EXPORT, last.settled());
        last.exportBegin();
        for (Entry e : now) last.exported(e);
        assertTrue(last.exportEnd(now.size()));
        assertTrue(readBack(last, now).ok);
        assertEquals(Step.DONE, fresh().settled());
    }

    @Test public void aStartAtImportAlwaysStartsOver() throws IOException {
        exported();
        OriginMove m = fresh();
        assertEquals(Step.EXPORT, m.settled());
        assertEquals(Step.EXPORT, m.step());
        assertEquals(0, new MoveDir(dir()).count());
        assertThrows(IllegalStateException.class, m::count);
    }

    @Test public void abandonNeverUndoesDone() throws IOException {
        OriginMove m = exported();
        assertTrue(readBack(m, SOURCE).ok);
        assertEquals(Step.DONE, m.abandon());
        assertEquals(Step.DONE, fresh().settled());
    }

    /* M1: DONE is saved, then removing the staging fails: the move stays DONE and the next start clears the rest */
    @Test public void aFailedCleanupAfterDoneStaysDone() throws IOException {
        exported();
        MoveDir d = new MoveDir(dir());
        OriginMove.Staging broken = new OriginMove.Staging() {
            public Step step() { return d.step(); }
            public void step(Step s) { d.step(s); }
            public void clear() { if (d.step() == Step.DONE) throw new java.io.UncheckedIOException(new IOException("busy")); d.clear(); }
            public void add(Entry e) { d.add(e); }
            public int count() { return d.count(); }
            public Entry get(int i) { return d.get(i); }
        };
        OriginMove m = new OriginMove(broken);
        assertTrue(readBack(m, SOURCE).ok);
        assertEquals(Step.DONE, m.step());
        assertEquals(SOURCE.size(), new MoveDir(dir()).count());
        assertEquals(Step.DONE, fresh().settled());
        assertEquals(0, new MoveDir(dir()).count());
    }

    @Test public void anythingExtraOnTheNewOriginIsNotDone() throws IOException {
        OriginMove m = exported();
        List<Entry> back = new java.util.ArrayList<>(SOURCE);
        back.add(new Entry("ls", "", "left-from-before", "x"));
        Result r = readBack(m, back);
        assertFalse(r.toString(), r.ok);
        assertEquals(0, r.missing);
        assertEquals(0, r.changed);
    }

    @Test public void theFolderIsSyncedAfterARename() throws IOException {
        File f = tmp.newFolder("synced");
        assertTrue(MoveDir.syncDir(f));
        assertFalse(MoveDir.syncDir(new File(f, "not-there")));
        new MoveDir(dir()).step(Step.IMPORT);
        String[] tmpLeft = dir().list((x, n) -> n.endsWith(".tmp"));
        assertEquals(0, tmpLeft == null ? 0 : tmpLeft.length);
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
        assertEquals(Step.EXPORT, m.abandon());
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
        d.step(Step.IMPORT);
        assertEquals(big.hash(), new MoveDir(dir()).get(0).hash());
    }
}
