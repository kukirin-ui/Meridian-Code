package meridian.care.survival;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import meridian.kernel.health.State;
import org.junit.Test;

/** All four states, every change between them, and the edges. */
public class ModeTest {
    static final long GB = 1L << 30;
    static final long TOTAL = 256 * GB;
    static final long PLENTY = 40 * GB;

    static State at(boolean db, boolean ledger, boolean mirror, long free, long total) {
        return Mode.from(db, ledger, mirror, free, total, new ArrayList<String>());
    }

    @Test public void allFourStatesAndEveryChangeBetweenThem() {
        State online = at(true, true, true, PLENTY, TOTAL);
        State degraded = at(true, true, false, PLENTY, TOTAL);
        State critical = at(true, true, true, 3 * GB, TOTAL);
        State recovery = at(false, true, true, PLENTY, TOTAL);
        assertEquals(State.ONLINE, online);
        assertEquals(State.DEGRADED, degraded);
        assertEquals(State.STORAGE_CRITICAL, critical);
        assertEquals(State.RECOVERY, recovery);
        State[] all = { online, degraded, critical, recovery };
        boolean[][] db = { { true, true, true, false }, { true, true, true, false }, { true, true, true, false }, { true, true, true, false } };
        boolean[] mirror = { true, false, true, true };
        long[] free = { PLENTY, PLENTY, 3 * GB, PLENTY };
        for (State from : all) for (int i = 0; i < all.length; i++) {
            State next = at(db[0][i], true, mirror[i], free[i], TOTAL);
            assertEquals(all[i], next);
            if (from != next) assertNotEquals(from.name(), next.name());
        }
        assertEquals(State.RECOVERY, at(true, false, true, 3 * GB, TOTAL));
        assertEquals(State.STORAGE_CRITICAL, at(true, true, false, 3 * GB, TOTAL));
    }

    @Test public void exactlyAtTheFloorIsOnlineAndOneByteUnderIsCritical() {
        long floor = 8329633543L; /* 256 GB / 33, which is above 512 MB */
        assertEquals(State.ONLINE, at(true, true, true, floor, TOTAL));
        assertEquals(State.STORAGE_CRITICAL, at(true, true, true, floor - 1, TOTAL));
    }

    @Test public void anUnreadableSizeIsNotAFullDisk() {
        assertEquals(State.ONLINE, at(true, true, true, 0, 0));
        assertEquals(State.DEGRADED, at(true, true, false, 0, 0));
        assertEquals(State.RECOVERY, at(false, true, true, 0, 0));
    }

    @Test public void aClockSetBackDoesNotChangeTheState() {
        List<String> why = new ArrayList<>();
        State ahead = Mode.from(true, true, true, PLENTY, TOTAL, 9_000, 1_000, why);
        State normal = Mode.from(true, true, true, PLENTY, TOTAL, 1_000, 9_000, why);
        assertEquals(State.ONLINE, ahead);
        assertEquals(ahead, normal);
        assertTrue(why.isEmpty());
    }

    @Test public void aSmallWriteStillFitsWhenStorageIsCriticalAndNoneFitsInRecovery() {
        assertTrue(Mode.writeAllowed(State.ONLINE, 1 << 20));
        assertTrue(Mode.writeAllowed(State.DEGRADED, 1 << 20));
        assertTrue(Mode.writeAllowed(State.STORAGE_CRITICAL, 16 * 1024));
        assertFalse(Mode.writeAllowed(State.STORAGE_CRITICAL, 16 * 1024 + 1));
        assertFalse(Mode.writeAllowed(State.RECOVERY, 1));
    }
}
