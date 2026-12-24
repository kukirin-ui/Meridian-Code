package meridian.care.maintenance;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import meridian.checks.pulse.Board;
import meridian.checks.pulse.Fact;
import meridian.core.settings.Suite;
import meridian.core.settings.Switches;
import org.junit.Test;

/** The switches without a button: each can be read, changed and named, and one that is off tells its repair. */
public class SwitchLookTest {
    static Map<String, Fact> look(Suite.State s) { Board b = new Board(); b.report("care/maintenance", SwitchLook.look(s), 1, 0); Map<String, Fact> m = new HashMap<>(); for (Fact f : b.all()) m.put(f.part(), f); return m; }

    @Test public void asItComesOnlyTheTranslatorIsOffAndThatIsNoFinding() {
        Map<String, Fact> m = look(new Suite.State());
        assertEquals(Switches.ids().size(), m.size());
        for (String id : Switches.ids()) assertEquals(id, "translator".equals(id) ? Fact.State.OFF : Fact.State.OK, m.get(id).state);
        assertEquals("", m.get("translator").repair);
    }

    @Test public void everySwitchTurnsOffTellsItsRepairAndComesBackAfterStorage() {
        for (String id : Switches.ids()) {
            Suite.State s = new Suite.State();
            assertNull(Switches.set(s, id, false));
            s = Suite.read(Suite.json(s));
            assertFalse(id, Switches.on(s, id));
            Fact d = look(s).get(id);
            assertEquals(id, Fact.State.OFF, d.state);
            assertTrue(d.words, d.words.startsWith(Switches.name(id) + " is off: "));
            if (!"translator".equals(id)) assertEquals("switch:" + id, d.repair);
            assertNull(Switches.set(s, id, true)); assertTrue(id, Switches.on(s, id));
        }
    }

    @Test public void anUnknownNameChangesNothing() {
        Suite.State s = new Suite.State(); String before = Suite.json(s);
        for (String id : new String[] { null, "", "wifi", "helper-", "helper-browser", "hard" }) assertNotNull(Switches.set(s, id, false));
        assertEquals(before, Suite.json(s));
    }

    @Test public void theFamilysInternetOffStopsCoreToo() {
        Suite.State s = new Suite.State(); Switches.set(s, "internet", false);
        assertFalse(Suite.netAllowed(s, "https://github.com/")); assertTrue(Suite.netAllowed(s, "http://127.0.0.1:8080/"));
    }
}
