package meridian.bus.link;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.Map;
import meridian.core.settings.FamilyPrefsShape;
import meridian.kernel.json.Json;
import org.junit.Test;

public final class FamilyPrefsRulesTest {
    @Test public void theKeysAreTheOneList() {
        assertSame(FamilyPrefsShape.KEYS, FamilyPrefsRules.KEYS);
        assertEquals(FamilyPrefsShape.ACTION_CHANGED, FamilyPrefsRules.CHANGED);
        assertEquals("content://com.meridian.core.familyprefs/prefs", FamilyPrefsRules.CORE_PREFS);
    }

    @Test public void onlyTheSevenKeysPass() {
        Map<String, Object> f = FamilyPrefsRules.filter("{\"vpnOnly\":true,\"theme\":\"dark\",\"lang\":\"" + "x".repeat(25) + "\",\"motion\":3,\"secret\":\"k\"}");
        assertEquals("{\"theme\":\"dark\",\"vpnOnly\":true}", Json.json(f));
        assertTrue(FamilyPrefsRules.filter("[1]").isEmpty()); assertTrue(FamilyPrefsRules.filter("not json").isEmpty());
    }

    @Test public void theNewestCopyWinsAndCoreFirst() {
        Object[] a = { "{\"theme\":\"light\"}", 5L }, b = { "{\"theme\":\"dark\"}", 9L };
        assertEquals("{\"theme\":\"dark\",\"_ts\":9}", FamilyPrefsRules.pick(null, Arrays.<Object[]>asList(new Object[][] { a, null, b })));
        assertEquals("{\"theme\":\"light\",\"_ts\":5}", FamilyPrefsRules.pick(a, Arrays.<Object[]>asList(new Object[][] { b })));
        assertEquals("", FamilyPrefsRules.pick(new Object[] { "{}", 0L }, Arrays.<Object[]>asList(new Object[][] { b })));
        assertEquals("", FamilyPrefsRules.pick(null, Arrays.<Object[]>asList(new Object[][] { null })));
    }

    @Test public void anUnchangedWriteIsNotMade() {
        assertTrue(FamilyPrefsRules.same(FamilyPrefsRules.filter("{\"haptics\":true,\"lang\":\"hr\"}"), FamilyPrefsRules.filter("{\"lang\":\"hr\",\"haptics\":true}")));
        assertFalse(FamilyPrefsRules.same(FamilyPrefsRules.filter("{\"haptics\":true}"), FamilyPrefsRules.filter("{\"haptics\":false}")));
    }
}
