package meridian.checks.health;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.checks.pulse.Pulse;
import meridian.kernel.health.State;
import org.junit.Test;

public class SelfCheckTest {
    static final long NOW = 1_800_000_000_000L, DAY = SelfCheck.DAY;

    static SelfCheck.Facts healthy() {
        SelfCheck.Facts f = new SelfCheck.Facts();
        f.now = NOW; f.deepCheckedAt = NOW - DAY; f.termuxInstalled = true; f.termuxPermitted = true;
        f.setup = List.of(new SelfCheck.SetupStep("termuxsetup", "Termux's part", "done", "", ""));
        f.ports = List.of(new SelfCheck.Port(8080, "Main model", true, true, null), new SelfCheck.Port(8082, "Judge", false, false, null));
        f.trip = new SelfCheck.Trip(true, 120, "MERIDIAN_TRIP");
        return f;
    }
    static List<String> ids(List<SelfCheck.Finding> l) { List<String> o = new ArrayList<>(); for (SelfCheck.Finding x : l) o.add(x.id); return o; }

    @Test public void eachTermuxGapIsItsOwnStep() {
        SelfCheck.TermuxStep missing = SelfCheck.termuxStep(false, false, false, false);
        assertEquals("termux", missing.id);
        assertEquals("Termux and its add-ons must come from the same place.", missing.words);
        assertTrue(missing.link.contains("f-droid.org/packages/com.termux/"));
        assertTrue(missing.link2.contains("github.com/termux/termux-app/releases"));
        SelfCheck.TermuxStep api = SelfCheck.termuxStep(true, false, false, false);
        assertEquals("termuxapi", api.id);
        assertTrue(api.words.contains("same place"));
        assertTrue(api.link.contains("f-droid.org/packages/com.termux.api/"));
        assertTrue(api.link2.contains("github.com/termux/termux-api/releases"));
        SelfCheck.TermuxStep perm = SelfCheck.termuxStep(true, true, false, false);
        assertEquals("permission", perm.id);
        assertTrue(perm.words.contains("Run commands in Termux"));
        assertNull(perm.copy);
        SelfCheck.TermuxStep ext = SelfCheck.termuxStep(true, true, true, false);
        assertEquals("external", ext.id);
        assertEquals(SelfCheck.TERMUX_LINE, ext.copy);
        assertTrue(ext.copy.contains("allow-external-apps=true"));
        assertNull("nothing missing, so setup may run", SelfCheck.termuxStep(true, true, true, true));
        SelfCheck.Facts none = healthy();
        none.termuxInstalled = false;
        assertEquals("not installed is only that step", List.of(), ids(SelfCheck.look(none)));
        SelfCheck.Facts permOnly = healthy();
        permOnly.termuxPermitted = false;
        assertEquals(List.of("termuxperm"), ids(SelfCheck.look(permOnly)));
        SelfCheck.Facts f = healthy();
        f.externalApps = false;
        assertEquals("the job's refusal is its own finding", List.of("external"), ids(SelfCheck.look(f)));
        f.termuxApi = false; f.externalApps = true;
        assertEquals(List.of("termuxapi"), ids(SelfCheck.look(f)));
    }

    @Test public void anInventoryItemThatIsNotOkIsASetupFinding() {
        SelfCheck.Facts f = healthy();
        f.inventory = List.of(
            new String[] { "pkg:llama-cpp", "ok", "llama-cpp is installed (0.0.1)." },
            new String[] { "model:embedding", "missing", "The embedding model is not on the phone." },
            new String[] { "bin:cpu", "old", "The cpu build is out of date." },
            new String[] { "model:whole", "bad", "The model does not match its checksum." },
            new String[] { "search:index", "partial", "The search index is half built (1 of 2 cards)." },
            new String[] { "search:up", "down", "Search does not answer." });
        List<SelfCheck.Finding> out = SelfCheck.look(f);
        assertEquals(List.of("setup"), ids(out));
        assertEquals("Setup is not finished (3 items)", out.get(0).title);
        assertEquals("setup", out.get(0).where);
        assertEquals("Continue setup", out.get(0).fix);
    }

    @Test public void aHealthyPhoneHasNothingToSay() {
        assertEquals(List.of(), ids(SelfCheck.look(healthy())));
        assertEquals("All good. Nothing needs you.", SelfCheck.summary(0, 0));
    }

    @Test public void everythingWrongInTheOldOrderThenTheNewChecks() {
        SelfCheck.Facts f = healthy();
        f.survival = State.STORAGE_CRITICAL; f.reasons = List.of("free 1% of 128 GB");
        f.deepCheckedAt = 0;
        f.careFailed = List.of("vacuum: locked");
        f.setup = List.of(new SelfCheck.SetupStep("termuxsetup", "Termux's part", "done", "", ""),
                          new SelfCheck.SetupStep("models", "The models", "failed", "SHA-256 mismatch", "Chat needs them."));
        f.searchWhy = "FAILED port is occupied"; f.searchUp = false;
        f.crashes = List.of(new SelfCheck.Crash("chat", NOW - 1000, "NullPointerException"));
        f.errors = List.of(new SelfCheck.Err("Chat · job", NOW - 5000, "curl: (7) Failed to connect to 127.0.0.1 port 8080: Connection refused"),
                           new SelfCheck.Err("Chat · job", NOW - 4000, "curl: (7) Failed to connect to 127.0.0.1 port 8080: Connection refused"),
                           new SelfCheck.Err("Core · log", NOW - 3000, "No space left on device"),
                           new SelfCheck.Err("Gaming · log", NOW - 2000, "TypeError: x is undefined"));
        f.roster = List.of(new SelfCheck.AppState("gaming", "STALE", "release 3.0.38 (138) while Core is 139", List.of()),
                           new SelfCheck.AppState("parallel", "DEGRADED", "one part of its page did not start: meridian-struct.js: not found", List.of("meridian-struct.js: not found")));
        f.ports = List.of(new SelfCheck.Port(8081, "Helper model", true, false, "curl: (7) Failed to connect\nConnection refused"));
        f.trip = new SelfCheck.Trip(false, 30_000, "");
        f.folders = List.of("NOT_ALLOWED live.log", "NOT_ALLOWED ports");
        f.pulse = List.of(new SelfCheck.Node("core.caretaker", "Caretaker", Pulse.State.LATE, "Caretaker has not run for 50 h (it should run every day).", "care", "upkeep"),
                          new SelfCheck.Node("core.learndaily", "Daily learning", Pulse.State.FAILING, "Daily learning failed: disk full.", "", "m"));
        List<SelfCheck.Finding> out = SelfCheck.look(f);
        assertEquals(List.of("storage", "deepcheck", "care", "setup", "search", "crash", "err:chatmodel", "err:?" + Integer.toHexString(Catalogue.sameAs("TypeError: x is undefined").hashCode()),
            "roster:gaming", "roster-miss:parallel", "world:8081", "termux", "folders", "beat:core.learndaily"), ids(out));
        SelfCheck.Finding chat = out.get(6);
        assertEquals("the same error twice is one finding", "Chat's model server was not running. (2 times today)", chat.title);
        assertEquals("the space error is already listed with its repair", 0, ids(out).stream().filter(x -> x.equals("err:space")).count());
        SelfCheck.Finding world = out.get(10);
        assertTrue(world.why, world.why.contains("Connection refused") && world.auto && world.fix != null);
        assertTrue(out.get(11).why, out.get(11).why.contains("Termux ended the job without a result"));
        assertEquals("the caretaker's lateness is already said by its own finding (care)", 0, ids(out).stream().filter(x -> x.equals("beat:core.caretaker")).count());
        int need = 0, worth = 0; for (SelfCheck.Finding x : out) if (x.level >= 2) need++; else worth++;
        assertEquals("storage, setup, search, the 8081 port, the Termux trip, a failing pulse", "6 things need you.", SelfCheck.summary(need, worth));
    }

    @Test public void portsNotStartedAreNotProblems() {
        SelfCheck.Facts f = healthy();
        f.ports = List.of(new SelfCheck.Port(8083, "NullCloud model", false, false, null), new SelfCheck.Port(8099, "Reranker", false, true, null));
        assertEquals(List.of(), ids(SelfCheck.look(f)));
    }

    @Test public void theBridgeIsCheckedOnlyWhenTermuxMayRun() {
        SelfCheck.Facts f = healthy(); f.trip = new SelfCheck.Trip(false, 0, "KILLED by signal 9"); f.termuxPermitted = false;
        assertEquals("the permission is the problem, not the trip", List.of("termuxperm"), ids(SelfCheck.look(f)));
    }

    @Test public void anErrorRepairedIsNotShownAgainButANewOneIs() {
        SelfCheck.Facts f = healthy();
        f.errors = List.of(new SelfCheck.Err("Core · log", NOW - 5000, "java.lang.OutOfMemoryError"));
        f.errorRepairedAt = Map.of("err:memory", NOW - 4000);
        assertEquals(List.of(), ids(SelfCheck.look(f)));
        f.errors = List.of(new SelfCheck.Err("Core · log", NOW - 3000, "java.lang.OutOfMemoryError"));
        assertEquals(List.of("err:memory"), ids(SelfCheck.look(f)));
    }

    @Test public void theSearchIndexBuildIsAFindingWithTheFixTheServerNamed() {
        SelfCheck.Facts f = healthy(); f.searchUp = true;
        f.indexProblem = "The embedding port did not answer, so the build could not go on."; f.indexFix = "start-embedding";
        SelfCheck.Finding x = SelfCheck.look(f).get(0);
        assertEquals("index:start-embedding", x.id);
        assertTrue(x.auto); assertTrue(x.why.startsWith("The embedding port did not answer"));
        f.indexFix = "fresh";
        x = SelfCheck.look(f).get(0);
        assertEquals("index:fresh", x.id); assertFalse(x.auto);   /* starting over throws progress away: only on a tap */
        f.indexFix = "space";
        x = SelfCheck.look(f).get(0);
        assertNull(x.fix); assertTrue(x.where.contains("empty the trash"));
        f.searchUp = false;   /* search down is its own finding; the index waits */
        assertEquals(List.of(), ids(SelfCheck.look(f)));
    }
}
