package com.meridian.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class SpeedRunGateTest {
    @Test public void permitsOnlyOneWorkerUntilTheFirstWorkerFinishes() {
        SpeedRunGate gate = new SpeedRunGate();
        long first = gate.begin();
        assertTrue(first > 0);
        assertEquals(-1L, gate.begin());
        assertTrue(gate.finish(first));
        long second = gate.begin();
        assertTrue(second > first);
        assertTrue(gate.finish(second));
    }

    @Test public void cancelledWorkerCannotPublishAndHoldsSlotUntilItReturns() {
        SpeedRunGate gate = new SpeedRunGate();
        long run = gate.begin();
        assertTrue(gate.cancel());
        assertFalse(gate.isCurrent(run));
        assertFalse(gate.cancel());
        assertEquals(-1L, gate.begin());
        assertFalse(gate.finish(run));
        long next = gate.begin();
        assertTrue(next > run);
        assertTrue(gate.finish(next));
    }

    @Test public void activeWorkerMayPublishNormally() {
        SpeedRunGate gate = new SpeedRunGate();
        long run = gate.begin();
        assertTrue(gate.isCurrent(run));
        assertTrue(gate.finish(run));
    }
}
