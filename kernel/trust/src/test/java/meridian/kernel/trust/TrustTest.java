package meridian.kernel.trust;

import static org.junit.Assert.*;

import org.junit.Test;

/** the same cases as Core's KernelTest */
public class TrustTest {
    /** evidence moves a record up; a failed check moves it down */
    @Test public void evidenceMovesTrust() {
        assertEquals(Trust.VERIFIED, Trust.UNVERIFIED.after("verify-pass"));
        assertEquals(Trust.INFERRED, Trust.VERIFIED.after("verify-fail"));
        assertEquals(Trust.OBSERVED, Trust.SOURCE.after("confirm"));
    }

    /** trust has a scope: another Android version or another phone makes a fact a reasonable guess */
    @Test public void trustHasAScope() {
        String here = Env.of(37, "SM-S942B", 119), update = Env.of(38, "SM-S942B", 119), other = Env.of(37, "Pixel 9", 119);
        assertEquals(Trust.VERIFIED, Env.scoped(Trust.VERIFIED, here, Env.of(37, "SM-S942B", 120)));
        assertEquals("after an Android update a verified record is a reasonable guess, not a fact", Trust.INFERRED, Env.scoped(Trust.VERIFIED, update, here));
        assertEquals(Trust.INFERRED, Env.scoped(Trust.OBSERVED, other, here));
        assertTrue(Env.scopeNote(Trust.VERIFIED, other, here).contains("Pixel 9"));
        assertEquals("environment not recorded", Env.scopeNote(Trust.VERIFIED, "", here));
    }
}
