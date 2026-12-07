package meridian.kernel.health;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** the same cases as Core's KernelTest */
public class HealthTest {
    /** Survival Mode: the state from what Core can check, and which writes it still allows */
    @Test public void survivalStates() {
        List<String> why = new ArrayList<>();
        long gb = 1L << 30;
        assertEquals(State.ONLINE, Health.state(true, true, true, 40 * gb, 256 * gb, why));
        assertEquals(State.STORAGE_CRITICAL, Health.state(true, true, true, 3 * gb, 256 * gb, why));
        assertEquals(State.RECOVERY, Health.state(true, false, true, 40 * gb, 256 * gb, why));
        assertEquals(State.DEGRADED, Health.state(true, true, false, 40 * gb, 256 * gb, why));
        assertTrue(Health.writeAllowed(State.STORAGE_CRITICAL, 2000) && !Health.writeAllowed(State.STORAGE_CRITICAL, 500000));
        assertTrue(!Health.writeAllowed(State.RECOVERY, 10));
    }
}
