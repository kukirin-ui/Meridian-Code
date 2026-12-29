package meridian.core.settings;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 3.0.00: the owner's family settings: a helper switch touches only its helper, and Safeguard stays under Heat Guard. */
public class SuiteTest {

    @Test public void switchesAndLimits() {
        Suite.State s = new Suite.State();
        for (String a : Suite.APPS) assertTrue(a + " on by default", s.helperOn(a));

        assertNull(Suite.helper(s, "gaming", false));
        assertFalse(s.helperOn("gaming"));
        assertTrue("the others stay on", s.helperOn("chat") && s.helperOn("core"));
        assertNotNull(Suite.helper(s, "browser", false));
        /* the limits are not a helper: switching Gaming's helper off leaves them as they were */
        assertEquals(85, s.heat[1]);

        /* lowering Heat Guard pulls Safeguard down with it */
        assertNull(Suite.limit(s, "heat", "cpu", 60));
        assertEquals(60, s.heat[1]);
        assertEquals(58, s.safe[1]);
        /* Safeguard cannot reach Heat Guard */
        assertNull(Suite.limit(s, "safe", "cpu", 90));
        assertEquals(58, s.safe[1]);
        /* a value outside the range is kept inside it */
        assertNull(Suite.limit(s, "heat", "batt", 200));
        assertEquals(60, s.heat[0]);
        assertNotNull(Suite.limit(s, "heat", "modem", 50));
        assertNotNull(Suite.limit(s, "heat", "cpu", Double.NaN));

        /* the internet: on by default; the master switch is separate from Core's own; loopback is never the internet */
        assertTrue(s.netMaster && s.netCore && !s.netHard);
        assertNull(Suite.net(s, "master", false));
        assertFalse(s.netMaster);
        assertTrue("Core's own switch untouched", s.netCore);
        assertNotNull(Suite.net(s, "wifi", false));
        assertTrue(Suite.local("http://127.0.0.1:8080/v1/chat/completions"));
        assertTrue(Suite.local("http://localhost:8083/health"));
        assertTrue(Suite.local("http://[::1]:8080/"));
        assertFalse(Suite.local("https://huggingface.co/api/models"));
        assertFalse("a lookalike host is not loopback", Suite.local("https://127.0.0.1.evil.example/"));
    }

    /** the stored form reads back the same, and a stored Safeguard over its Heat Guard is pulled under it */
    @Test public void storedFormRoundTrips() {
        Suite.State s = new Suite.State();
        Suite.limit(s, "heat", "cpu", 60); Suite.guard(s, "heat", true); Suite.net(s, "core", false); Suite.helper(s, "gaming", false); s.at = 7;
        Suite.State r = Suite.read(Suite.json(s));
        assertEquals(Suite.json(s), Suite.json(r));
        assertTrue(r.heatOn && !r.helperOn("gaming") && !r.netCore && r.heat[1] == 60 && r.safe[1] <= 58 && r.at == 7);
        Suite.State bad = Suite.read("{\"heat\":{\"cpu\":60},\"safe\":{\"cpu\":90}}");
        assertEquals(58, bad.safe[1]);
        assertEquals(Suite.json(new Suite.State()), Suite.json(Suite.read("not json")));
    }
    @Test public void internetRule() {
        Suite.State s = new Suite.State();
        assertTrue(Suite.netAllowed(s, "https://huggingface.co/"));
        Suite.net(s, "master", false);
        assertFalse(Suite.netAllowed(s, "https://huggingface.co/"));
        assertTrue(Suite.netAllowed(s, "http://127.0.0.1:8080/health"));
    }

    /* Heat Guard for all heavy work: the minutes, and a limit of its own for one kind of work */
    @Test public void aWorkWithItsOwnLimit() {
        Suite.State s = new Suite.State(); java.util.List<String> what = new java.util.ArrayList<>();
        assertEquals(5, s.holdMin);
        java.util.Map<String, Object> set = java.util.Map.of("heat", java.util.Map.of("on", true, "batt", 55.0, "holdMin", 7.0), "safe", java.util.Map.of("batt", 40.0), "own", java.util.Map.of("media", 48.0));
        assertTrue(Suite.change(s, set, "core", what).isEmpty());
        Suite.State t = Suite.read(Suite.json(s));
        assertTrue(t.heatOn && t.heat[0] == 55 && t.safe[0] == 40 && t.holdMin == 7 && t.own.equals(java.util.Map.of("media", 48)));
        assertTrue(Suite.change(t, java.util.Map.of("own", java.util.Map.of("media", 0.0)), "core", what).isEmpty() && t.own.isEmpty());
        assertEquals("60 is the end", 60, limited(65)); assertEquals(1, Suite.change(t, java.util.Map.of("own", java.util.Map.of("games", 40.0)), "core", what).size());
        assertEquals(1, Suite.change(t, java.util.Map.of("own", java.util.Map.of("media", "hot")), "core", what).size());
        assertEquals("a record from before has the default", 5, Suite.read("{\"heat\":{\"on\":true,\"batt\":55}}").holdMin);
    }
    private static int limited(double v) { Suite.State s = new Suite.State(); Suite.limit(s, "heat", "batt", v); return s.heat[0]; }

    @Test public void anAppsChange() {
        Suite.State s = new Suite.State();
        java.util.List<String> what = new java.util.ArrayList<>();
        java.util.Map<String, Object> heat = new java.util.LinkedHashMap<>(); heat.put("on", true); heat.put("cpu", 72.0);
        java.util.Map<String, Object> set = new java.util.LinkedHashMap<>(); set.put("heat", heat); set.put("helpers", java.util.Map.of("gaming", false));
        assertTrue(Suite.change(s, set, "chat", what).isEmpty());
        assertTrue(s.heatOn && s.heat[1] == 72 && !s.helperOn("gaming") && what.size() == 3);
        assertEquals(1, Suite.change(s, java.util.Map.of("net", java.util.Map.of("hard", true)), "chat", new java.util.ArrayList<>()).size());
        assertTrue(Suite.change(s, java.util.Map.of("net", java.util.Map.of("hard", true)), "core", new java.util.ArrayList<>()).isEmpty() && s.netHard);
        assertEquals(1, Suite.change(s, java.util.Map.of("helpers", java.util.Map.of("browser", true)), "chat", new java.util.ArrayList<>()).size());
        /* malformed values must not silently become true (especially for network switches) */
        assertTrue(Suite.change(s, java.util.Map.of("helpers", java.util.Map.of("parallel", true)), "core", new java.util.ArrayList<>()).isEmpty());
        assertTrue(Suite.change(s, java.util.Map.of("net", java.util.Map.of("master", true, "core", true)), "core", new java.util.ArrayList<>()).isEmpty());
        assertEquals(1, Suite.change(s, java.util.Map.of("helpers", java.util.Map.of("parallel", "false")), "chat", new java.util.ArrayList<>()).size());
        assertTrue(s.helperOn("parallel"));
        assertEquals(1, Suite.change(s, java.util.Map.of("net", java.util.Map.of("master", "false")), "chat", new java.util.ArrayList<>()).size());
        assertTrue(s.netMaster);
        assertEquals(1, Suite.change(s, java.util.Map.of("net", java.util.Collections.singletonMap("core", null)), "chat", new java.util.ArrayList<>()).size());
        assertTrue(s.netCore);
    }
    /** S26, 29 December 2026: "I need no Wi-Fi, mine is unlimited" */
    @Test public void aLastingYesToMobileDataIsKept() {
        Suite.State s = new Suite.State(); assertFalse(s.netMobile); assertTrue(Switches.words(s, "mobile-data"), Switches.words(s, "mobile-data").contains("asks before each"));
        assertEquals(null, Switches.set(s, "mobile-data", true)); assertTrue(Suite.read(Suite.json(s)).netMobile);
        assertTrue(Switches.offIsFine("mobile-data") && !Switches.offIsFine("internet"));
    }
}
