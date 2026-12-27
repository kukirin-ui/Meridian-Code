package meridian.checks.health;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import meridian.checks.pulse.Pulse;
import org.junit.Test;

/** Clean-Meridian's MaintRulesTest, RecoveryTest, RosterTest and BeatTest's Health half, unchanged but for the names and the JSON. */
public class CarriedTest {
    /* ---------------------------------------------------------------- MaintRulesTest */
    private static String fix(String err) { Catalogue.Rule r = Catalogue.match(err); return r == null ? "UNKNOWN" : r.fix == null ? "OWNER:" + r.key : r.fix; }

    @Test public void errorsMeetTheirRepair() {
        assertEquals("storage", fix("cp: error writing 'model.gguf': No space left on device"));
        assertEquals("storage", fix("android.database.sqlite.SQLiteFullException: database or disk is full (code 13 SQLITE_FULL)"));
        assertEquals("deepcheck", fix("android.database.sqlite.SQLiteDatabaseCorruptException: database disk image is malformed"));
        assertEquals("search", fix("curl: (7) Failed to connect to 127.0.0.1 port " + meridian.bus.ports.Ports.model("embedding") + " after 0 ms: Connection refused"));
        assertEquals("search", fix("connection refused on " + meridian.bus.ports.Ports.model("search")));
        assertEquals("termuxagain", fix("bash: python3: command not found"));
        assertEquals("termuxagain", fix("CANNOT LINK EXECUTABLE \"llama-server\": library \"libc++_shared.so\" not found"));
        assertEquals("termuxagain", fix("ModuleNotFoundError: No module named 'numpy'"));
        assertEquals("setup", fix("FAILED Qwen3-Embedding-0.6B-Q8_0.gguf: SHA-256 mismatch"));
        assertEquals("OWNER:termuxperm", fix("java.lang.SecurityException: Permission Denial: starting Intent { cmp=com.termux/.app.RunCommandService } requires com.termux.permission.RUN_COMMAND"));
        assertEquals("OWNER:chatmodel", fix("curl: (7) Failed to connect to 127.0.0.1 port 8080: Connection refused"));
        assertEquals("OWNER:offline", fix("curl: (6) Could not resolve host: github.com"));
        assertEquals("OWNER:memory", fix("java.lang.OutOfMemoryError: Failed to allocate a 268435472 byte allocation"));
        assertEquals("UNKNOWN", fix("TypeError: Cannot read properties of undefined (reading 'map')"));
        assertNull(Catalogue.match(""));
        assertNull(Catalogue.match(null));
    }

    @Test public void gistAndGrouping() {
        assertEquals("bash: python3: command not found", Catalogue.gist("STEP 2/6 tools\n\nbash: python3: command not found\n"));
        assertEquals("~/x.sh: line 3: boom", Catalogue.gist("/data/data/com.termux/files/home/x.sh: line 3: boom"));
        assertEquals(Catalogue.sameAs("job 1234 failed at 0x7f3a9c21"), Catalogue.sameAs("job 98 failed at 0x11aa22bb"));
    }

    @Test public void coreRepairsByItselfOnlyWhenAllowed() {
        assertTrue(SelfCheck.autoAllowed(SelfCheck.WRITE, false, true, 0));
        assertTrue(SelfCheck.autoAllowed(SelfCheck.WRITE, false, true, 2));
        assertFalse("3 tries a day, then it waits for you", SelfCheck.autoAllowed(SelfCheck.WRITE, false, true, 3));
        assertFalse("read only shows", SelfCheck.autoAllowed(SelfCheck.READ, false, true, 0));
        assertFalse("suspended autonomy stops it", SelfCheck.autoAllowed(SelfCheck.WRITE, true, true, 0));
        assertFalse("only safe repairs", SelfCheck.autoAllowed(SelfCheck.WRITE, false, false, 0));
        assertEquals("All good. Nothing needs you.", SelfCheck.summary(0, 0));
        assertEquals("One thing needs you. 3 more are worth a look.", SelfCheck.summary(1, 3));
        assertEquals("All works. 2 things are worth a look.", SelfCheck.summary(0, 2));
    }

    /* ---------------------------------------------------------------- RecoveryTest */
    @Test public void outcomes() {
        assertEquals(Recovery.Outcome.BLOCKED, Recovery.of(false, false, false, false, null));
        assertEquals(Recovery.Outcome.CANCELLED, Recovery.of(true, true, false, false, null));
        assertEquals(Recovery.Outcome.INFRASTRUCTURE_ERROR, Recovery.of(true, false, true, false, null));
        assertEquals("started but not rechecked is not a pass", Recovery.Outcome.UNRESOLVED, Recovery.of(true, false, false, true, null));
        assertEquals(Recovery.Outcome.UNRESOLVED, Recovery.of(true, false, false, false, Boolean.FALSE));
        assertEquals(Recovery.Outcome.FAIL, Recovery.of(true, false, false, true, Boolean.TRUE));
        assertEquals(Recovery.Outcome.PASS, Recovery.of(true, false, false, true, Boolean.FALSE));
    }

    @Test public void recordCarriesTheFieldsAndOnlyTheFirstLineOfTheResult() {
        String r = Recovery.record("m-1", "search", "search", "owner tap", Recovery.Outcome.FAIL, 2, 3, "still down\nsecret stack line");
        assertTrue(r, r.contains("req=m-1") && r.contains("target=search") && r.contains("approval=owner tap") && r.contains("outcome=FAIL") && r.contains("attempt=2/3"));
        assertFalse(r.contains("secret stack line"));
    }

    @Test public void rendererTwoRecreatesThenSafeModeUntilTheOwnerRetries() {
        Recovery.Window w = new Recovery.Window(120_000L, 2);
        long t = 1_000_000L;
        assertEquals(Recovery.Step.RECREATE, w.failed(t));
        assertEquals(Recovery.Step.RECREATE, w.failed(t + 30_000));
        assertEquals(Recovery.Step.SAFE_MODE, w.failed(t + 60_000));
        assertEquals("no recreate loop: it stays in Safe Mode", Recovery.Step.SAFE_MODE, w.failed(t + 90_000));
        w.reset();
        assertEquals("the owner's Retry starts again", Recovery.Step.RECREATE, w.failed(t + 100_000));
    }

    @Test public void rendererQuietPeriodStartsTheCountAgain() {
        Recovery.Window w = new Recovery.Window(120_000L, 2);
        assertEquals(Recovery.Step.RECREATE, w.failed(0 + 1));
        assertEquals(Recovery.Step.RECREATE, w.failed(1 + 120_001));
        assertEquals(1, w.count());
        assertEquals(Recovery.Step.RECREATE, w.failed(1 + 120_001 + 10));
        assertEquals(Recovery.Step.SAFE_MODE, w.failed(1 + 120_001 + 20));
    }

    /* ---------------------------------------------------------------- RosterTest */
    static final String TOPO = "7f172268a013";
    static final long NOW = 1_800_000_000_000L;
    static Roster.Facts installed(long code, long updated) {
        Roster.Facts f = new Roster.Facts(); f.installed = true; f.versionCode = code; f.versionName = "3.0.1.4"; f.lastUpdate = updated; return f;
    }
    static Roster.CheckIn checkin(long at, String topo, Boolean helper, boolean active) { return new Roster.CheckIn(at, topo, helper, active, null, null); }
    static Roster.CheckIn withMiss(Roster.CheckIn c, List<Object> miss) { return new Roster.CheckIn(c.at, c.topo, c.helper, c.active, miss, c.mods); }

    @Test public void notInstalledIsMissing() {
        assertEquals(Roster.Status.MISSING, Roster.judge(new Roster.Facts(), 135, TOPO, true, NOW).status);
        assertEquals(Roster.Status.MISSING, Roster.judge(null, 135, TOPO, true, NOW).status);
    }
    @Test public void installedWithoutCheckinIsOnlyRegistered() {
        Roster.Verdict v = Roster.judge(installed(135, NOW - 1000), 135, TOPO, true, NOW);
        assertEquals(Roster.Status.REGISTERED, v.status);
        assertFalse("registration alone is not health", v.synced());
    }
    @Test public void updatedAfterItsCheckinIsRegisteredAgain() {
        Roster.Facts f = installed(135, NOW - 1000); f.checkin = checkin(NOW - 5000, TOPO, true, true);
        assertEquals(Roster.Status.REGISTERED, Roster.judge(f, 135, TOPO, true, NOW).status);
    }
    @Test public void anotherReleaseThanCoreIsStale() {
        Roster.Facts f = installed(134, NOW - 60_000); f.checkin = checkin(NOW - 1000, TOPO, true, true);
        Roster.Verdict v = Roster.judge(f, 135, TOPO, true, NOW);
        assertEquals(Roster.Status.STALE, v.status);
        assertTrue(v.why, v.why.contains("134") && v.why.contains("135"));
    }
    @Test public void anotherTopologyOrNoneIsStale() {
        Roster.Facts f = installed(135, NOW - 60_000); f.checkin = checkin(NOW - 1000, "000000000000", true, true);
        assertEquals(Roster.Status.STALE, Roster.judge(f, 135, TOPO, true, NOW).status);
        f.checkin = checkin(NOW - 1000, null, true, true);
        assertEquals("a check-in from before 3.0.15 names no topology", Roster.Status.STALE, Roster.judge(f, 135, TOPO, true, NOW).status);
    }
    @Test public void helperNotFollowingTheOwnersSwitchIsStale() {
        Roster.Facts f = installed(135, NOW - 60_000); f.checkin = checkin(NOW - 1000, TOPO, true, true);
        assertEquals(Roster.Status.STALE, Roster.judge(f, 135, TOPO, false, NOW).status);
        assertEquals("no prm.suite yet: nothing to compare", Roster.Status.ACTIVE, Roster.judge(f, 135, TOPO, null, NOW).status);
        f.checkin = checkin(NOW - 1000, TOPO, null, true);
        assertEquals("an app that has not seen prm.suite says nothing about its helper", Roster.Status.ACTIVE, Roster.judge(f, 135, TOPO, false, NOW).status);
    }
    @Test public void aCrashAfterTheCheckinIsDegradedOneBeforeIsNot() {
        Roster.Facts f = installed(135, NOW - 60_000); f.checkin = checkin(NOW - 10_000, TOPO, true, true);
        f.lastCrash = NOW - 5_000;
        assertEquals(Roster.Status.DEGRADED, Roster.judge(f, 135, TOPO, true, NOW).status);
        f.lastCrash = NOW - 20_000;
        assertEquals("it opened again after the crash", Roster.Status.ACTIVE, Roster.judge(f, 135, TOPO, true, NOW).status);
    }
    @Test public void activeOnlyWhenInFrontAndRecentOtherwiseIdle() {
        Roster.Facts f = installed(135, NOW - 600_000);
        f.checkin = checkin(NOW - 1000, TOPO, true, true);
        Roster.Verdict v = Roster.judge(f, 135, TOPO, true, NOW);
        assertEquals(Roster.Status.ACTIVE, v.status); assertTrue(v.synced());
        f.checkin = checkin(NOW - Roster.ACTIVE_MS - 1, TOPO, true, true);
        assertEquals("an old check-in from the front is idle, not active", Roster.Status.IDLE, Roster.judge(f, 135, TOPO, true, NOW).status);
        f.checkin = checkin(NOW - 1000, TOPO, true, false);
        v = Roster.judge(f, 135, TOPO, true, NOW);
        assertEquals(Roster.Status.IDLE, v.status); assertTrue(v.synced());
    }
    @Test public void checkinWithoutTimeIsNotACheckin() {
        Roster.Facts f = installed(135, NOW - 600_000); f.checkin = checkin(0, null, null, false);
        assertEquals(Roster.Status.REGISTERED, Roster.judge(f, 135, TOPO, true, NOW).status);
    }
    @Test public void modulesAreFilteredAndCapped() {
        List<Object> mods = Arrays.asList("android-lab@1.11.0", "android-eng@1.0.0", "Bad Id@1", "x@", 7, "../x@1.0");
        List<String> m = Roster.modules(new Roster.CheckIn(1, TOPO, null, false, null, mods));
        assertEquals(List.of("android-lab@1.11.0", "android-eng@1.0.0"), m);
        List<Object> many = new ArrayList<>(); for (int i = 0; i < 12; i++) many.add("m" + i + "@1");
        assertEquals(8, Roster.modules(new Roster.CheckIn(1, TOPO, null, false, null, many)).size());
        assertEquals(0, Roster.modules(null).size());
        assertEquals(0, Roster.modules(checkin(1, TOPO, null, false)).size());
    }
    @Test public void aPartThatDidNotStartIsDegradedAndNamed() {
        Roster.Facts f = installed(135, NOW - 60_000); f.checkin = withMiss(checkin(NOW - 1000, TOPO, true, true), List.of("meridian-struct.js: not found"));
        Roster.Verdict v = Roster.judge(f, 135, TOPO, true, NOW);
        assertEquals(Roster.Status.DEGRADED, v.status);
        assertTrue(v.why, v.why.contains("meridian-struct.js: not found"));
        assertFalse(v.synced());
    }
    @Test public void anEmptyListIsHealthyAndTheListIsBounded() {
        Roster.Facts f = installed(135, NOW - 60_000); f.checkin = withMiss(checkin(NOW - 1000, TOPO, true, true), List.of());
        assertEquals(Roster.Status.ACTIVE, Roster.judge(f, 135, TOPO, true, NOW).status);
        List<Object> many = new ArrayList<>();
        for (int i = 0; i < 20; i++) many.add(i == 3 ? (Object) 7 : "x" + i + ".js: stopped while starting: " + "e".repeat(200));
        List<String> kept = Roster.missing(withMiss(checkin(1, TOPO, null, false), many));
        assertEquals(8, kept.size());
        for (String k : kept) assertTrue(k.length() <= 120);
        assertEquals(0, Roster.missing(null).size());
    }

    /* ---------------------------------------------------------------- BeatTest, the Health half */
    static final long H = 3_600_000L, DAY = 24 * H;
    static Pulse.Beat beat(long at, boolean ok, String err) { return new Pulse.Beat("x", at, ok, 0, null, err, 0, false); }

    @Test public void healthSaysItOnceWithTheRealRepair() {
        long now = 100 * DAY;
        SelfCheck.Node late = new SelfCheck.Node("core.caretaker", "Caretaker", Pulse.State.LATE,
            Pulse.sentence(Pulse.State.LATE, "Caretaker", 1440, beat(now - 50 * H, true, null), now), "care", "upkeep");
        List<SelfCheck.Finding> f = SelfCheck.beatFindings(late, new HashSet<>());
        assertEquals(1, f.size());
        assertEquals("beat:core.caretaker", f.get(0).id);
        assertEquals(1, f.get(0).level);
        assertTrue(f.get(0).title, f.get(0).title.startsWith("Caretaker has not run for 50 h"));
        assertTrue("its repair is the real one", f.get(0).fix != null);
        assertEquals("not said twice when the repair has its own finding", 0, SelfCheck.beatFindings(late, new HashSet<>(List.of("care"))).size());
        SelfCheck.Node failing = new SelfCheck.Node("core.learndaily", "Daily learning", Pulse.State.FAILING,
            Pulse.sentence(Pulse.State.FAILING, "Daily learning", 1440, beat(now, false, "disk full"), now), "", "m");
        SelfCheck.Finding g = SelfCheck.beatFindings(failing, new HashSet<>()).get(0);
        assertEquals(2, g.level);
        assertEquals("Daily learning failed: disk full.", g.title);
        assertTrue("no repair: Aurora answers", g.fix == null && g.where.contains("Aurora"));
        assertEquals("OK says nothing", 0, SelfCheck.beatFindings(new SelfCheck.Node("a", "A", Pulse.State.OK, null, "", ""), new HashSet<>()).size());
        assertEquals("a beat that ended well says nothing, whatever its note", null, SelfCheck.beatSay(Pulse.State.OK, "1 ran, 0 skipped", null));
        assertEquals("a beat switched off says nothing", null, SelfCheck.beatSay(Pulse.State.OFF, "off", null));
        assertEquals("a failing beat says its error", "exit 1", SelfCheck.beatSay(Pulse.State.FAILING, "note", "exit 1"));
        assertEquals("a late beat says its note when it has no error", "ran 3 days ago", SelfCheck.beatSay(Pulse.State.LATE, "ran 3 days ago", ""));
    }

    @Test public void theRepairsScoreFromTheLedger() {
        List<String[]> rows = new ArrayList<>();
        for (String d : new String[] { "PASS", "PASS", "FAIL", "UNRESOLVED", "UNRESOLVED", "BLOCKED", "INFRASTRUCTURE_ERROR" }) rows.add(new String[] { "maint.repair", d });
        rows.add(new String[] { "maint.verify", "PASS" });
        Map<String, Object> s = SelfCheck.repairScore(rows);
        assertEquals(3, s.get("worked"));
        assertEquals(1, s.get("failed"));
        assertEquals("one UNRESOLVED was confirmed later, one is still open", 1, s.get("open"));
        assertEquals(1, s.get("blocked"));
        assertEquals(1, s.get("broken"));
        assertEquals("worked of the ones that ran: 3 of 5", 60L, s.get("rate"));
        assertNull("no repairs, no rate", SelfCheck.repairScore(new ArrayList<>()).get("rate"));
    }
}
