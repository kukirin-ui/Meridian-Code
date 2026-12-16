package meridian.phone.elevation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.junit.Test;

public class CallerIdentityTest {
    @Test public void acceptsExactlyOnePackage() {
        assertEquals("com.meridian.parallel",
                CallerIdentity.requireUniquePackage(new String[] { "com.meridian.parallel" }, 10234));
    }

    @Test public void rejectsNullOrEmptyPackageLists() {
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(null, 10234));
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(new String[0], 10234));
    }

    @Test public void rejectsAmbiguousSharedUidInsteadOfTrustingArrayOrder() {
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(
                new String[] { "com.meridian.chat", "com.meridian.parallel" }, 10234));
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(
                new String[] { "com.meridian.parallel", "com.meridian.chat" }, 10234));
    }

    @Test public void rejectsNullOrBlankPackageEntries() {
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(new String[] { null }, 10234));
        assertThrows(SecurityException.class, () -> CallerIdentity.requireUniquePackage(new String[] { " " }, 10234));
    }
}
