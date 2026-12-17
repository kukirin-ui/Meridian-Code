package meridian.care.maintenance;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class RepairConfirmationTest {
    @Test public void activeFindingDoesNotConfirmAnUnresolvedRepair() {
        assertFalse(RepairConfirmation.shouldConfirm(true, true, false));
    }

    @Test public void leftFindingDoesNotConfirmAnUnresolvedRepair() {
        assertFalse(RepairConfirmation.shouldConfirm(true, false, true));
    }

    @Test public void absentFindingConfirmsAnUnresolvedRepair() {
        assertTrue(RepairConfirmation.shouldConfirm(true, false, false));
    }

    @Test public void resolvedRepairsAreNotConfirmedTwice() {
        assertFalse(RepairConfirmation.shouldConfirm(false, false, false));
    }
}
