package meridian.core.journal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import java.util.Map;
import meridian.library.testdb.PyDb;
import org.junit.Test;

public class JournalTest {

    @Test public void aLineIsWrittenAndFound() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222 4.0.2");
            j.write(1000, Journal.CHANGE, "voice/aurora:ears", "missing", "ok", "Aurora's ears are on the phone.", null);
            List<Journal.Entry> all = j.find(null, false, null, 10);
            assertEquals(1, all.size());
            Journal.Entry e = all.get(0);
            assertEquals("voice/aurora:ears", e.subject);
            assertEquals("missing", e.from);
            assertEquals("ok", e.to);
            assertEquals("222 4.0.2", e.build);
            assertEquals(1, e.count);
        }
    }

    @Test public void theSameThingAgainWithinMinutesIsOneLineWithACount() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222 4.0.2");
            for (int i = 0; i < 5; i++) j.write(1000 + i * 60_000L, Journal.FAILURE, "termux", null, "exit", "Termux job failed: exit " + (i + 1) + " after " + (300 + i) + " ms", "stack " + i);
            List<Journal.Entry> all = j.find(Journal.FAILURE, true, null, 10);
            assertEquals("numbers in the words do not make it a different thing", 1, all.size());
            assertEquals(5, all.get(0).count);
            assertEquals(1000, all.get(0).at);
            assertEquals(1000 + 4 * 60_000L, all.get(0).last);
            assertEquals("the newest detail is kept", "stack 4", all.get(0).detail);
        }
    }

    @Test public void aRepeatAfterTheWindowOrInAnotherBuildIsANewLine() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal a = new Journal(db, "221 4.0.2");
            a.write(1000, Journal.FAILURE, "termux", null, "exit", "failed", null);
            a.write(1000 + Journal.GROUP_MS + 1, Journal.FAILURE, "termux", null, "exit", "failed", null);
            Journal b = new Journal(db, "222 4.0.2");
            b.write(1000 + Journal.GROUP_MS + 2, Journal.FAILURE, "termux", null, "exit", "failed", null);
            assertEquals(3, b.find(Journal.FAILURE, false, null, 10).size());
            assertEquals("this build's failures apart from earlier builds'", 1, b.find(Journal.FAILURE, true, null, 10).size());
        }
    }

    @Test public void aSecretIsNeverWritten() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222");
            j.write(1, Journal.FAILURE, "fetch", null, "http", "request failed", "Authorization: Bearer ghp_" + "a".repeat(36));
            Journal.Entry e = j.find(null, false, null, 1).get(0);
            assertFalse(e.detail, e.detail.contains("ghp_"));
            assertTrue(e.detail, e.detail.startsWith("[left out: it looked like a secret"));
        }
    }

    @Test public void searchLooksInWordsSubjectAndDetail() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222");
            j.write(1, Journal.FAILURE, "ports/8081", null, "down", "The model server stopped.", "SIGSEGV in ggml_vk");
            j.write(2, Journal.CHANGE, "voice/aurora:mic", "ok", "missing", "Aurora cannot hear you.", null);
            assertEquals(1, j.find(null, false, "sigsegv", 10).size());
            assertEquals(1, j.find(null, false, "AURORA", 10).size());
            assertEquals(1, j.find(null, false, "8081", 10).size());
            assertEquals(0, j.find(null, false, "100%_", 10).size());
        }
    }

    @Test public void oldLinesAreTrimmed() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222");
            long day = 86_400_000L;
            j.write(1, Journal.NOTE, "old", null, null, "long ago", null);
            j.write(Journal.KEEP_DAYS * day + 10, Journal.NOTE, "new", null, null, "now", null);
            j.trim(Journal.KEEP_DAYS * day + 10);
            List<Journal.Entry> all = j.find(null, false, null, 10);
            assertEquals(1, all.size());
            assertEquals("new", all.get(0).subject);
        }
    }

    @Test public void countsByKindForThisBuildAndEarlier() throws Exception {
        try (PyDb db = new PyDb()) {
            new Journal(db, "221").write(1, Journal.FAILURE, "a", null, "x", "a failed", null);
            Journal j = new Journal(db, "222");
            j.write(2, Journal.FAILURE, "b", null, "x", "b failed", null);
            j.write(3, Journal.FAILURE, "b", null, "x", "b failed", null);
            Map<String, Object> c = j.counts();
            assertEquals(2L, ((Map<?, ?>) c.get("failure.thisBuild")).get("times"));
            assertEquals(1L, ((Map<?, ?>) c.get("failure.earlier")).get("lines"));
        }
    }

    @Test public void aLineNeedsAKindAndASubject() throws Exception {
        try (PyDb db = new PyDb()) {
            Journal j = new Journal(db, "222");
            try { j.write(1, "", "x", null, null, "w", null); throw new AssertionError(); } catch (IllegalArgumentException expected) { }
            Journal.Entry e = j.write(1, Journal.NOTE, "x", null, "ok", " ", null);
            assertEquals("empty words say the subject and the outcome", "x: ok", e.words);
        }
    }
}
