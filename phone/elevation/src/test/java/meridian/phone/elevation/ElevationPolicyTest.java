package meridian.phone.elevation;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class ElevationPolicyTest {
    @Test public void acceptsOnlyCoreUid() {
        assertTrue(ElevationPolicy.coreOnly(10042, 10042));
        assertFalse(ElevationPolicy.coreOnly(10043, 10042));
    }

    @Test public void rejectsUnknownUidValues() {
        assertFalse(ElevationPolicy.coreOnly(-1, 10042));
        assertFalse(ElevationPolicy.coreOnly(10042, -1));
    }
}
