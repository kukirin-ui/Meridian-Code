package meridian.update.setup;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Board;
import meridian.checks.pulse.Fact;
import org.junit.Test;

public class SetupLookTest {

    static Board put(List<Fact.Draft> d) { Board b = new Board(); b.report("update/setup", d, 1000, 0); return b; }

    @Test public void noTermuxNeedsTheOwnerAndThePermissionWaits() {
        Board b = put(SetupLook.apps(false, false, false, false));
        assertEquals(Fact.State.MISSING, b.get("update/setup:termux").state);
        assertTrue(b.get("update/setup:termux").needsYou);
        assertEquals("termux-missing", b.get("update/setup:termux").repair);
        assertEquals(Fact.State.UNKNOWN, b.get("update/setup:permission").state);
        assertEquals(null, b.get("update/setup:external"));
    }

    @Test public void allowedAndConnectedIsAllOk() {
        Board b = put(SetupLook.apps(true, true, true, true));
        for (Fact f : b.all()) assertEquals(f.id, Fact.State.OK, f.state);
        assertTrue(b.needing().isEmpty());
    }

    @Test public void externalAppsOffNeedsTheOwner() {
        Board b = put(SetupLook.apps(true, true, true, false));
        assertTrue(b.get("update/setup:external").needsYou);
    }

    @Test public void noInventoryIsUnknownNotMissing() {
        Board b = put(SetupLook.inventory(null, 0, 1000));
        assertEquals(Fact.State.UNKNOWN, b.get("update/setup:inventory").state);
        assertTrue(b.needing().isEmpty());
    }

    @Test public void inventoryRowsBecomeFactsWithTheirAge() {
        List<String[]> rows = new ArrayList<>();
        rows.add(new String[] { "pkg:python", "ok", "python is installed (3.14)." });
        rows.add(new String[] { "pkg:cmake", "missing", "cmake is not installed." });
        rows.add(new String[] { "bin:8080", "old", "" });
        rows.add(new String[] { "search", "down", "Search does not answer." });
        rows.add(new String[] { "model:x", "partial", "x is only partly downloaded." });
        Board b = put(SetupLook.inventory(rows, 1000 - 120_000, 1000));
        assertEquals(Fact.State.OK, b.get("update/setup:pkg.python").state);
        assertEquals(Fact.State.MISSING, b.get("update/setup:pkg.cmake").state);
        assertEquals("setup", b.get("update/setup:pkg.cmake").repair);
        assertEquals(Fact.State.OLD, b.get("update/setup:bin.8080").state);
        assertEquals("bin:8080: old", b.get("update/setup:bin.8080").words);
        assertEquals(Fact.State.FAILED, b.get("update/setup:search").state);
        assertEquals(Fact.State.DEGRADED, b.get("update/setup:model.x").state);
        assertTrue(b.get("update/setup:inventory").words.contains("2 min"));
        assertFalse(b.get("update/setup:pkg.python").evidence.contains("not seen since"));
    }

    @Test public void anOldInventorySaysSo() {
        List<String[]> rows = new ArrayList<>();
        rows.add(new String[] { "pkg:python", "ok", "python is installed." });
        Board b = put(SetupLook.inventory(rows, 0, SetupLook.FRESH + 1000));
        assertTrue(b.get("update/setup:pkg.python").evidence.contains("not seen since"));
    }
}
