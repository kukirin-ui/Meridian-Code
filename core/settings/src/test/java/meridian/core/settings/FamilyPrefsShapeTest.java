package meridian.core.settings;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Map;

import meridian.kernel.json.Json;

import org.junit.Test;

public final class FamilyPrefsShapeTest {
    @Test public void theKeysAndTheCoreDefault() {
        assertEquals(10, FamilyPrefsShape.KEYS.length);
        assertEquals("theme", FamilyPrefsShape.KEYS[0]);
        assertEquals("vpnOnly", FamilyPrefsShape.KEYS[6]);
        Map<String, Object> d = FamilyPrefsShape.defaults();
        assertEquals("dark", d.get("theme"));
        assertEquals("en", d.get("lang"));
        assertEquals("system", d.get("motion"));
        assertEquals("on", d.get("lights"));
        assertEquals(Boolean.TRUE, d.get("haptics"));
        assertEquals(Boolean.TRUE, d.get("notices"));
        assertEquals("auto", d.get("refresh"));
        assertFalse(d.containsKey("vpnOnly"));
    }

    @Test public void onlyTheSharedKeysPass() {
        Map<String, Object> f = FamilyPrefsShape.filter("{\"vpnOnly\":true,\"theme\":\"dark\",\"lang\":\"" + "x".repeat(25) + "\",\"motion\":3,\"secret\":\"k\"}");
        assertEquals("{\"theme\":\"dark\",\"vpnOnly\":true}", Json.json(f));
        assertTrue(FamilyPrefsShape.filter("[1]").isEmpty());
        assertTrue(FamilyPrefsShape.filter("not json").isEmpty());
    }
}
