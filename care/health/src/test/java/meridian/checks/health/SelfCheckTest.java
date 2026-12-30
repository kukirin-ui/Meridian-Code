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

    @Test public void aRestartOfCoreIsANoteAndEndsAfterADay() {
        SelfCheck.Facts f = new SelfCheck.Facts(); f.now = 200_000_000L; f.standbyAt = f.now - 1000; f.standbySays = "Core was away for 1.8 s.";
        java.util.List<SelfCheck.Finding> out = new java.util.ArrayList<>(); SelfCheck.stoodIn(f, out);
        assertEquals(1, out.size()); assertEquals("info", SelfCheck.who(out.get(0), false, false));
        out.clear(); f.standbyAt = f.now - 90_000_000L; SelfCheck.stoodIn(f, out); assertTrue(out.isEmpty());
    }

    @Test public void eachTermuxGapIsItsOwnStep() {
        SelfCheck.TermuxStep missing = SelfCheck.termuxStep(false, false, false, false, "L");
        assertEquals("termux", missing.id);
        assertEquals("Termux and its add-ons must come from the same place.", missing.words);
        assertTrue(missing.link.contains("f-droid.org/packages/com.termux/"));
        assertTrue(missing.link2.contains("github.com/termux/termux-app/releases"));
        SelfCheck.TermuxStep api = SelfCheck.termuxStep(true, false, false, false, "L");
        assertEquals("termuxapi", api.id);
        assertTrue(api.words.contains("same place"));
        assertTrue(api.link.contains("f-droid.org/packages/com.termux.api/"));
        assertTrue(api.link2.contains("github.com/termux/termux-api/releases"));
        SelfCheck.TermuxStep perm = SelfCheck.termuxStep(true, true, false, false, "L");
        assertEquals("permission", perm.id);
        assertTrue(perm.words.contains("Run commands in Termux"));
        assertNull(perm.copy);
        SelfCheck.TermuxStep ext = SelfCheck.termuxStep(true, true, true, false, "allow-external-apps=true; am start");
        assertEquals("external", ext.id);
        assertEquals("the caller's one link line, not a copy of its own", "allow-external-apps=true; am start", ext.copy);
        assertTrue(ext.words.contains("Connect Termux"));
        assertTrue(ext.copy.contains("allow-external-apps=true"));
        assertNull("nothing missing, so setup may run", SelfCheck.termuxStep(true, true, true, true, "L"));
        SelfCheck.Facts none = healthy();
        none.termuxInstalled = false;
        List<SelfCheck.Finding> noTermux = SelfCheck.look(none);
        assertEquals("not installed is its own finding, with the one-tap setup", List.of("termux-missing"), ids(noTermux));
        assertEquals("Termux is not installed.", noTermux.get(0).title);
        assertTrue(noTermux.get(0).fix.contains("Android asks you to confirm"));
        assertFalse("installing asks first: Core never does it by itself", noTermux.get(0).auto);
        SelfCheck.Facts permOnly = healthy();
        permOnly.termuxPermitted = false;
        assertEquals(List.of("termuxperm"), ids(SelfCheck.look(permOnly)));
        SelfCheck.Facts f = healthy();
        f.externalApps = false;
        assertEquals("the job's refusal is its own finding", List.of("external"), ids(SelfCheck.look(f)));
        f.termuxApi = false; f.externalApps = true;
        f.setup = List.of(new SelfCheck.SetupStep("termuxsetup", "Termux's part", "done", "", ""), new SelfCheck.SetupStep("termux", "Termux", "needs", "termuxapi", ""));
        List<SelfCheck.Finding> noApi = SelfCheck.look(f);
        assertEquals("setup's own Termux step is not said twice", List.of("termuxapi"), ids(noApi));
        assertTrue(noApi.get(0).fix.contains("Termux:API") && !noApi.get(0).auto);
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
        assertEquals("storage, setup, search, the 8081 port, the Termux trip, a failing pulse", "6 things need you. 8 more are worth a look.", SelfCheck.summary(need, worth));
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

    /* L: each thing that can be missing at start is said in plain words, with a repair or where to tap */
    @Test public void setupSaysWhatIsMissing() {
        SelfCheck.Facts f = healthy();
        f.inventory = List.of(
            new String[] { "pkg:git", "missing", "Downloads source code. git is not installed." },
            new String[] { "model:embedding", "missing", "Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone." },
            new String[] { "pkg:python", "ok", "python is installed." });
        SelfCheck.Finding s = SelfCheck.look(f).get(0);
        assertEquals("setup", s.id);
        assertEquals("Setup is not finished (2 items)", s.title);
        assertEquals("Downloads source code. git is not installed; Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone. The steps are listed in Setup.", s.why);
        assertTrue("setup is safe to continue by itself", s.auto);
    }

    @Test public void aPortWhoseModelIsGoneIsItsOwnFinding() {
        SelfCheck.Facts f = healthy();
        f.inventory = List.<String[]>of(new String[] { "portmodel:8081", "missing", "Seat 2 (8081): MiniCPM.gguf is not on the phone." });
        List<SelfCheck.Finding> out = SelfCheck.look(f);
        assertEquals("not a setup item: the owner chose that model", List.of("portmodel:8081"), ids(out));
        assertEquals("A model port has no model: 8081.", out.get(0).title);
        assertTrue(out.get(0).why.startsWith("Seat 2 (8081): MiniCPM.gguf is not on the phone. "));
        assertNull("only the owner can put it back", out.get(0).fix);
        assertTrue(out.get(0).where.contains("Core › Models › Model ports"));
    }

    @Test public void notificationsOffIsSaid() {
        SelfCheck.Facts f = healthy();
        f.notifications = false;
        List<SelfCheck.Finding> out = SelfCheck.look(f);
        assertEquals(List.of("notify"), ids(out));
        assertEquals(1, out.get(0).level);
        assertFalse("Android's own settings: the owner switches it", out.get(0).auto);
        assertTrue(out.get(0).fix.contains("notification settings"));
    }

    @Test public void eachStartupGapHasItsFinding() {
        /* the brief's list, one fact each: Termux, Termux:API, the permission, a package, the embedding model, a port's
           model, a port that should answer, the search index, storage, notifications */
        String[][] cases = {
            { "termux", "termux-missing" }, { "api", "termuxapi" }, { "perm", "termuxperm" }, { "pkg", "setup" }, { "embedding", "setup" },
            { "portmodel", "portmodel:8081" }, { "port", "world:8080" }, { "index", "index:resume" }, { "storage", "storage" }, { "notify", "notify" } };
        for (String[] c : cases) {
            SelfCheck.Facts f = healthy();
            switch (c[0]) {
                case "termux": f.termuxInstalled = false; break;
                case "api": f.termuxApi = false; break;
                case "perm": f.termuxPermitted = false; break;
                case "pkg": f.inventory = List.<String[]>of(new String[] { "pkg:clang", "missing", "clang is not installed." }); break;
                case "embedding": f.inventory = List.<String[]>of(new String[] { "model:embedding", "bad", "The embedding model does not match its checksum." }); break;
                case "portmodel": f.inventory = List.<String[]>of(new String[] { "portmodel:8081", "missing", "x" }); break;
                case "port": f.ports = List.of(new SelfCheck.Port(8080, "Main model", true, false, "connection refused")); break;
                case "index": f.searchUp = true; f.indexFix = "resume"; f.indexProblem = "The build stopped at card 40."; break;
                case "storage": f.survival = State.STORAGE_CRITICAL; break;
                case "notify": f.notifications = false; break;
                default: break;
            }
            List<String> got = ids(SelfCheck.look(f));
            assertTrue(c[0] + " -> " + c[1] + ", got " + got, got.contains(c[1]));
            for (SelfCheck.Finding x : SelfCheck.look(f)) assertTrue(c[0] + ": a fix or where to tap", x.fix != null || x.where != null);
        }
    }

    @Test public void theBoardsProblemsAreFindingsAndItsGoodFactsAreNot() {
        meridian.checks.pulse.Board b = new meridian.checks.pulse.Board();
        b.report("library/refresh", java.util.List.of(
            meridian.checks.pulse.Fact.failed("manual", "Aurora's manual is not inside this Core.").evidence("resource not found"),
            meridian.checks.pulse.Fact.ok("releases", "The release history is in the Mind.")), 1, 0);
        b.report("voice/aurora", java.util.List.of(
            meridian.checks.pulse.Fact.missing("mic", "Aurora cannot hear you.").needsYou(),
            meridian.checks.pulse.Fact.missing("ears", "Aurora's ears are not on the phone yet.").repair("setup")), 1, 0);
        b.report("update/setup", java.util.List.of(meridian.checks.pulse.Fact.missing("termux", "Termux is not installed.").needsYou()), 1, 0);
        java.util.List<SelfCheck.Finding> got = SelfCheck.boardFindings(b.all(), new java.util.HashSet<>(java.util.List.of("setup")));
        java.util.List<String> ids = new java.util.ArrayList<>(); for (SelfCheck.Finding f : got) ids.add(f.id);
        assertTrue(ids.toString(), ids.contains("board:library/refresh:manual"));
        assertTrue(ids.toString(), ids.contains("board:voice/aurora:mic"));
        assertFalse("an ok fact is not a finding", ids.contains("board:library/refresh:releases"));
        assertFalse("a repair already listed is not said twice", ids.contains("board:voice/aurora:ears"));
        assertFalse("a station Health reads itself is not said twice", ids.contains("board:update/setup:termux"));
        for (SelfCheck.Finding f : got) if (f.id.endsWith(":mic")) { assertEquals(2, f.level); assertEquals("Only you can do this", f.where); }
        for (SelfCheck.Finding f : got) if (f.id.endsWith(":manual")) assertEquals("a failure is level 2", 2, f.level);
    }

    /** a switch that is off is worth a look with a button that switches it on; one that is off as it comes is not */
    @Test public void aSwitchThatIsOffIsAFindingWithItsOwnRepair() {
        meridian.checks.pulse.Board b = new meridian.checks.pulse.Board(); meridian.checks.pulse.Fact.State off = meridian.checks.pulse.Fact.State.OFF;
        b.report("care/maintenance", List.of(meridian.checks.pulse.Fact.draft("internet", off, "The internet is off.").repair("switch:internet"),
            meridian.checks.pulse.Fact.draft("translator", off, "The Translator is off.")), 1, 0);
        b.report("voice/aurora", List.of(meridian.checks.pulse.Fact.missing("ears", "Aurora's ears are not on the phone yet.").repair("setup")), 1, 0);
        List<SelfCheck.Finding> got = SelfCheck.boardFindings(b.all(), new java.util.HashSet<>());
        assertEquals(2, got.size());
        for (SelfCheck.Finding f : got) if (f.id.endsWith(":internet")) { assertEquals(1, f.level); assertEquals("Switch it on again", f.fix); assertFalse("never by Core itself", f.auto); }
        assertEquals("switch:internet", SelfCheck.boardRepair(b.all(), "board:care/maintenance:internet"));
        assertEquals("setup", SelfCheck.boardRepair(b.all(), "board:voice/aurora:ears"));
        assertEquals("", SelfCheck.boardRepair(b.all(), "board:none:x"));
    }

    /** what Core can repair is Core's, what only the owner can do is his, and the rest stays out of his sight (27 December) */
    @Test public void eachFindingIsForSomebody() {
        SelfCheck.Finding setup = new SelfCheck.Finding("setup", 2, "t", "w", "fix", true, "setup"), port = new SelfCheck.Finding("portmodel:8085", 2, "t", "w", null, false, "x"),
            crash = new SelfCheck.Finding("crash", 1, "t", "w", "Mark as seen", false, null), odd = new SelfCheck.Finding("err:?1", 1, "t", "w", null, false, null), off = new SelfCheck.Finding("board:x:internet", 1, "t", "", "Switch it on again", false, null);
        assertEquals("core", SelfCheck.who(setup, true, false)); assertEquals("Core tried and it stayed", "you", SelfCheck.who(setup, false, false)); assertEquals("core", SelfCheck.who(setup, false, true));
        assertEquals("you", SelfCheck.who(port, false, false)); for (SelfCheck.Finding f : List.of(crash, odd, off)) assertEquals(f.id, "info", SelfCheck.who(f, false, false));
        assertTrue("a job told to stop is no fault", SelfCheck.notAFault(143, "setup-1")); assertTrue("nor is an agent's own command", SelfCheck.notAFault(2, "online-do-17")); assertFalse(SelfCheck.notAFault(1, "setup-1"));
    }

    @Test public void anEngineThatDoesNotAnswerIsAnEntryUntilItAnswersOrDaysPass() {
        long now = 1_800_000_000_000L;
        java.util.List<SelfCheck.EngineDown> down = List.of(new SelfCheck.EngineDown("knowledge.find", "chat", "no answer in 10 s", now - 1000, 1),
            new SelfCheck.EngineDown("knowledge.find", "parallel", "no answer in 10 s", now - 5000, 2), new SelfCheck.EngineDown("knowledge.near", "chat", "no answer in 10 s", now - 9000, 1), new SelfCheck.EngineDown("run.job", "chat", "no answer in 9 s", now - 4 * SelfCheck.DAY, 9));
        List<SelfCheck.Finding> got = SelfCheck.engineFindings(down, now);
        assertEquals(1, got.size());
        SelfCheck.Finding x = got.get(0); assertTrue("one card for one engine, with every ask: " + x.why, x.why.contains("knowledge.find, knowledge.near"));
        assertEquals("engine:knowledge", x.id); assertEquals("a note: the owner has nothing to repair", 1, x.level); assertEquals("info", SelfCheck.who(x, false, false));
        assertEquals("The Knowledge engine did not answer in Chat and Parallel.", x.title);
        assertTrue(x.why, x.why.contains("no answer in 10 s (4 times)")); assertTrue(x.where, x.where.contains("Self-Test"));
        SelfCheck.Facts f = new SelfCheck.Facts(); f.now = now; f.engines = down;
        assertTrue(SelfCheck.look(f).stream().anyMatch(k -> k.id.equals("engine:knowledge")));
    }

    /** a server's raw answer is no fault; one that carries an error says that error in its own words */
    @Test public void aRawAnswerIsNoFault() {
        assertEquals("", SelfCheck.says("{\"created\":1798551080,\"id\":\"chatcmpl-FlLIdyDB6Ja1\",\"choices\":[{\"message\":{\"content\":\"hi\"}}]}"));
        assertEquals("Loading model", SelfCheck.says("{\"error\":{\"code\":503,\"message\":\"Loading model\"}}"));
        assertEquals("disk is full, 0 bytes left", SelfCheck.says("disk is full, 0 bytes left"));
    }
}
