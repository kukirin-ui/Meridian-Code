package meridian.hardware.memoryguard;

import static org.junit.Assert.*;
import org.junit.Test;
import meridian.hardware.memoryguard.MemRules.State;

/** 3.0.16 Memory Governor rules (from the owner's v3.2.2): hysteresis, trim mapping, parsing, renderer policy. */
public class MemRulesTest {
    @Test public void systemHysteresisDoesNotFlap() {
        assertEquals(State.NORMAL, MemRules.system(20, State.NORMAL));
        assertEquals(State.LOW, MemRules.system(14.9, State.NORMAL));
        assertEquals(State.LOW, MemRules.system(16, State.LOW));          /* between 15 and 18 stays LOW */
        assertEquals(State.NORMAL, MemRules.system(18, State.LOW));
        assertEquals(State.CRITICAL, MemRules.system(7.9, State.NORMAL));
        assertEquals(State.CRITICAL, MemRules.system(9, State.CRITICAL)); /* under 10 stays CRITICAL */
        assertEquals(State.LOW, MemRules.system(10, State.CRITICAL));
        assertEquals(State.NORMAL, MemRules.system(18.5, State.CRITICAL));
    }
    @Test public void processHysteresis() {
        assertEquals(State.LOW, MemRules.process(380, State.NORMAL));
        assertEquals(State.LOW, MemRules.process(350, State.LOW));
        assertEquals(State.NORMAL, MemRules.process(320, State.LOW));
        assertEquals(State.CRITICAL, MemRules.process(550, State.LOW));
        assertEquals(State.CRITICAL, MemRules.process(500, State.CRITICAL));
        assertEquals(State.LOW, MemRules.process(480, State.CRITICAL));   /* never straight back to NORMAL */
    }
    @Test public void trimLevels() {
        assertEquals(State.CRITICAL, MemRules.trimSignal(15));
        assertEquals(State.CRITICAL, MemRules.trimSignal(80));
        assertEquals(State.LOW, MemRules.trimSignal(10));
        assertEquals(State.LOW, MemRules.trimSignal(60));
        assertNull(MemRules.trimSignal(20));   /* UI hidden says nothing about pressure */
        assertNull(MemRules.trimSignal(40));
        assertNull(MemRules.trimSignal(5));
    }
    @Test public void worstWins() {
        assertEquals(State.CRITICAL, MemRules.worst(State.NORMAL, State.CRITICAL, State.LOW));
        assertEquals(State.NORMAL, MemRules.worst(State.NORMAL, State.NORMAL, State.NORMAL));
    }
    @Test public void meminfoParsing() {
        assertEquals(11678232L, MemRules.parseKb("MemTotal:       11678232 kB"));
        assertEquals(-1L, MemRules.parseKb("MemAvailable:   -5 kB"));
        assertEquals(-1L, MemRules.parseKb("garbage"));
        assertEquals(-1L, MemRules.parseKb("MemFree:"));
    }
    @Test public void percentIsChecked() {
        assertEquals(25.0, MemRules.percent(25, 100), 1e-9);
        assertEquals(-1.0, MemRules.percent(120, 100), 0);
        assertEquals(-1.0, MemRules.percent(-1, 100), 0);
        assertEquals(-1.0, MemRules.percent(10, 0), 0);
        assertEquals(75.0, MemRules.percent(750, 1000), 1e-9); // swap-free share is reported independently
        assertEquals(-1.0, MemRules.percent(1200, 1000), 0);
    }
    @Test public void virtualMemoryIsIncludedOnlyWhenEnabledAndValid() {
        assertEquals(10.0, MemRules.percentWithVirtual(100, 1000, 900, 1000, false), 1e-9);
        assertEquals(50.0, MemRules.percentWithVirtual(100, 1000, 900, 1000, true), 1e-9);
        assertEquals(-1.0, MemRules.percentWithVirtual(100, 1000, 0, 0, true), 0);
        assertEquals(-1.0, MemRules.percentWithVirtual(100, 1000, 1200, 1000, true), 0);
        assertEquals(-1.0, MemRules.percentWithVirtual(-1, 1000, 900, 1000, true), 0);
    }
    @Test public void rendererFollowsTheState() {
        /* 3.0.30: Meridian is never offered first: important and not waived at every state */
        assertArrayEquals(new int[] { 2, 0 }, MemRules.rendererPolicy(State.NORMAL));
        assertArrayEquals(new int[] { 2, 0 }, MemRules.rendererPolicy(State.LOW));
        assertArrayEquals(new int[] { 2, 0 }, MemRules.rendererPolicy(State.CRITICAL));
        assertEquals(0L, MemRules.recreateDelayMs(State.NORMAL));
        assertEquals(3000L, MemRules.recreateDelayMs(State.CRITICAL));
    }

    @Test public void invalidReadingsDoNotWedgeEffectiveState() {
        assertEquals(State.CRITICAL, MemRules.effective(true, State.CRITICAL, State.NORMAL, State.NORMAL));
        assertEquals(State.NORMAL, MemRules.effective(false, State.CRITICAL, State.LOW, State.NORMAL));
        assertEquals(State.LOW, MemRules.effective(false, State.CRITICAL, State.CRITICAL, State.LOW));
        assertEquals(State.NORMAL, MemRules.effective(false, null, null, null));
    }
}
