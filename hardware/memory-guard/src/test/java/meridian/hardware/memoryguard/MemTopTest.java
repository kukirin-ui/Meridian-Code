package meridian.hardware.memoryguard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/* 3.0.30 who held the memory: Android's per-process list read right, PSS first, RSS when only that is printed */
public class MemTopTest {
    private static final String PSS = "Total PSS by process:\n"
        + "    412,345K: com.meridian.core (pid 2211 / activities)\n"
        + "  1,203,000K: com.samsung.android.app.spage (pid 4410)\n"
        + "     98,210K: com.google.android.gms.persistent (pid 1880)\n"
        + "    251,904K: com.termux (pid 7001 / activities)\n"
        + "\n"
        + "Total PSS by OOM adjustment:\n"
        + "  9,999,999K: Native\n";
    private static final String RSS_ONLY = "Total RSS by process:\n"
        + "    600,000K: system (pid 1500)\n"
        + "    300,000K: com.sec.android.app.launcher (pid 2300 / activities)\n\n";

    @Test public void theBiggestComeFirstAndOtherSectionsAreLeftOut() {
        MemTop.Top t = MemTop.parse(PSS, 3);
        assertEquals("PSS", t.kind);
        assertEquals(3, t.procs.size());
        assertEquals("com.samsung.android.app.spage", t.procs.get(0).name);
        assertEquals(1174L, t.procs.get(0).mb);
        assertEquals(4410, t.procs.get(0).pid);
        assertEquals("com.meridian.core", t.procs.get(1).name);
        assertEquals(402L, t.procs.get(1).mb);
        assertEquals("com.termux", t.procs.get(2).name);
    }
    @Test public void rssWhenThereIsNoPss() {
        MemTop.Top t = MemTop.parse(RSS_ONLY, 8);
        assertEquals("RSS", t.kind);
        assertEquals(2, t.procs.size());
        assertEquals("system", t.procs.get(0).name);
    }
    /** as other phones print it (published 2026, wave 8 A2) */
    @Test public void theOtherWayOfWritingTheListIsReadToo() {
        MemTop.Top t = MemTop.parse("Total PSS by process:\n   Total  (   PSS   SwapPss ) kB\n   768908 (  746037   22871 ) kB: com.example.one (pid 18147 / activities)\n   134975 (  116664   18311 ) kB: system (pid 2753)\n\n", 8);
        assertEquals(2, t.procs.size()); assertEquals(750, t.procs.get(0).mb); assertEquals(18147, t.procs.get(0).pid); assertEquals("system", t.procs.get(1).name);
        assertEquals(68, MemTop.parse("Total PSS by process:\n    69632 kB: com.example.two (pid 7)\n", 8).procs.get(0).mb);
    }
    @Test public void nothingReadableIsNothing() {
        assertEquals("", MemTop.parse(null, 8).kind);
        assertTrue(MemTop.parse("garbage\nmore", 8).procs.isEmpty());
        assertTrue(MemTop.parse(PSS, 0).procs.isEmpty());
    }
}
