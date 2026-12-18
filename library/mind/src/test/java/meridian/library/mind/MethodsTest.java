package meridian.library.mind;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Survival Mode gates mutations, not reads: callers must still be able to inspect Core while writes are refused.
 *  The rules live in Methods (MindApi keeps one table of them), so they are tested here on the JVM. */
public final class MethodsTest {
    @Test public void storageGateCountsUtf8BytesNotUtf16Characters() {
        assertEquals(2, Methods.utf8Length("\u00e9"));
        assertEquals(4, Methods.utf8Length("\ud83d\ude00"));
        assertEquals(1, Methods.utf8Length("a"));
        assertEquals(0, Methods.utf8Length(null));
    }

    @Test public void readMethodsAreNotWriteGated() {
        Methods<String> t = new Methods<>();
        t.read("mind.test.read", "read");
        assertFalse(t.writeRequired("mind.test.read"));
        assertFalse(t.writeRequired("mind.query"));
        assertNull(t.get("mind.test.read").db);
    }

    @Test public void databaseAndPreferenceWritesAreWriteGated() {
        Methods<String> t = new Methods<>();
        t.write("mind.test.database-write", Split.KNOWLEDGE, "db");
        t.write("mind.test.preference-write", "pref");
        assertTrue(t.writeRequired("mind.test.database-write"));
        assertEquals(Split.KNOWLEDGE, t.get("mind.test.database-write").db);
        assertTrue(t.writeRequired("mind.test.preference-write"));
        assertNull(t.get("mind.test.preference-write").db);
    }

    @Test public void replacingAWriteWithAReadClearsTheWriteClassification() {
        Methods<String> t = new Methods<>();
        t.write("mind.test.replace", Split.KNOWLEDGE, "w");
        assertTrue(t.writeRequired("mind.test.replace"));
        t.read("mind.test.replace", "r");
        assertFalse(t.writeRequired("mind.test.replace"));
        assertNull(t.get("mind.test.replace").db);
        assertEquals("r", t.get("mind.test.replace").code);
    }

    @Test(expected = IllegalArgumentException.class) public void aWriteNamesARealDatabase() {
        new Methods<String>().write("mind.test.bad", "no-such-db", "w");
    }
}
