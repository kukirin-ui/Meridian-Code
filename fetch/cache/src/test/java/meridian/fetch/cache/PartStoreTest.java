package meridian.fetch.cache;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.file.Files;
import org.junit.Test;

public final class PartStoreTest {
    static PartStore store(long reserve) throws Exception { return new PartStore(Files.createTempDirectory("parts").toFile(), 4, reserve); }

    @Test public void aBodyIsWrittenAndReadBackPartByPart() throws Exception {
        PartStore s = store(0);
        s.write("page-1", 0, "abcd".toCharArray(), 4);
        s.write("page-1", 1, "ef??".toCharArray(), 2);
        assertEquals("abcd", s.part("page-1", 0));
        assertEquals("ef", s.part("page-1", 1));
        assertEquals("past the end", "", s.part("page-1", 2));
        assertEquals("čćž kept as UTF-8", "čćž", roundTrip(s, "čćž"));
    }

    static String roundTrip(PartStore s, String t) throws Exception { s.write("u", 0, t.toCharArray(), t.length()); return s.part("u", 0); }

    @Test public void anIdNamesNoPath() throws Exception {
        PartStore s = store(0);
        assertFalse(PartStore.validId("../x"));
        assertFalse(PartStore.validId(""));
        assertFalse(PartStore.validId(null));
        assertFalse(PartStore.validId("a".repeat(65)));
        assertTrue(PartStore.validId("A_z-09"));
        assertEquals("", s.part("../etc/passwd", 0));
        assertEquals("", s.part("ok", -1));
        try { s.write("a/b", 0, "x".toCharArray(), 1); fail(); } catch (java.io.IOException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
    }

    @Test public void dropTakesOneBodyClearTakesAll() throws Exception {
        PartStore s = store(0);
        s.write("a", 0, "xx".toCharArray(), 2); s.write("a", 1, "y".toCharArray(), 1); s.write("ab", 0, "zzz".toCharArray(), 3);
        s.drop("a");
        assertEquals("", s.part("a", 0));
        assertEquals("a body whose id starts the same stays", "zzz", s.part("ab", 0));
        long[] st = s.stats();
        assertEquals(1, st[0]); assertEquals(3, st[1]); assertTrue(st[2] > 0);
        assertEquals(3, s.clear());
        assertEquals(0, s.stats()[0]);
    }

    @Test public void fullWhenFreeSpaceIsBelowTheReserve() throws Exception {
        assertFalse(store(0).nearlyFull());
        assertTrue(store(Long.MAX_VALUE).nearlyFull());
        File d = store(0).dir(); assertTrue(d.isDirectory());
    }
}
