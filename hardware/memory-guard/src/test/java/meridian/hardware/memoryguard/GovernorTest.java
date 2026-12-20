package meridian.hardware.memoryguard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.List;
import meridian.checks.pulse.Board;
import meridian.hardware.memoryguard.Governor.Kind;
import meridian.hardware.memoryguard.Governor.Need;
import meridian.hardware.memoryguard.Governor.Rank;
import org.junit.Test;

public class GovernorTest {

    /** Alen's phone: 24 GB, other apps using 4 GB, 4 big cores, cool, charged, on Wi-Fi */
    static Governor phone() {
        Governor g = new Governor();
        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.bigCores = 4; p.tempC = 35; p.batteryPct = 80; p.wifi = true;
        g.phone(p);
        return g;
    }

    @Test public void aJobThatFitsIsGranted() {
        Governor g = phone();
        Governor.Answer a = g.ask("8081 Qwen3.5-4B", Rank.MODEL, Need.of(4096, 2).gpu(), false, 0, 1);
        assertEquals(Kind.GRANTED, a.kind);
        assertTrue(a.lease.holding());
    }

    @Test public void aJobThatCanNeverFitIsRefusedWithWhy() {
        Governor g = phone();
        Governor.Answer a = g.ask("a 70B model", Rank.MODEL, Need.of(40 * 1024, 2), false, 0, 1);
        assertEquals(Kind.REFUSED, a.kind);
        assertTrue(a.why, a.why.contains("at most 20.4 GB"));
    }

    @Test public void aJobThatDoesNotFitNowWaitsWithWhatHoldsTheRAM() {
        Governor g = phone();
        g.ask("8080 MiniCPM5", Rank.MODEL, Need.of(12 * 1024, 2), false, 0, 1);
        Governor.Answer a = g.ask("Android Lab build", Rank.BUILD, Need.of(8 * 1024, 2), false, 0, 2);
        assertEquals(Kind.QUEUED, a.kind);
        assertTrue(a.why, a.why.contains("8080 MiniCPM5 12.0 GB"));
    }

    @Test public void aHigherJobPausesLowerJobsThatCanPauseAndNeverABuild() {
        Governor g = phone();
        Governor.Lease build = g.ask("build", Rank.BUILD, Need.of(6 * 1024, 1), false, 0, 1).lease;
        Governor.Lease dl = g.ask("download Qwen", Rank.DOWNLOAD, Need.of(512, 0).net(false), true, 0, 2).lease;
        Governor.Lease idx = g.ask("index", Rank.INDEX, Need.of(6 * 1024, 2), true, 0, 3).lease;
        Governor.Answer a = g.ask("8080 MiniCPM5", Rank.MODEL, Need.of(8 * 1024, 1), false, 0, 4);
        assertEquals(Kind.GRANTED, a.kind);
        assertEquals("only the lowest that is enough is paused", List.of(idx), a.pause);
        assertTrue(idx.paused());
        assertTrue(build.holding());
        assertTrue(dl.holding());
    }

    @Test public void aJobDoesNotPauseOneRankedAsHigh() {
        Governor g = phone();
        g.ask("download A", Rank.DOWNLOAD, Need.of(16 * 1024, 0), true, 0, 1);
        Governor.Answer a = g.ask("download B", Rank.DOWNLOAD, Need.of(8 * 1024, 0), true, 0, 2);
        assertEquals(Kind.QUEUED, a.kind);
    }

    @Test public void theGpuAndTheMicrophoneHaveOneHolder() {
        Governor g = phone();
        g.ask("8081", Rank.MODEL, Need.of(1024, 0).gpu(), false, 0, 1);
        assertTrue(g.ask("8083", Rank.MODEL, Need.of(1024, 0).gpu(), false, 0, 2).why.contains("the GPU is used by 8081"));
        g.ask("Aurora", Rank.AURORA, Need.of(200, 0).mic(), false, 0, 3);
        assertTrue(g.ask("voice note", Rank.OWNER_NOW, Need.of(50, 0).mic(), false, 0, 4).why.contains("the microphone is used by Aurora"));
    }

    @Test public void releasingGrantsWaitingJobsByRankThenAge() {
        Governor g = phone();
        Governor.Lease big = g.ask("8080", Rank.MODEL, Need.of(16 * 1024, 0), false, 0, 1).lease;
        Governor.Lease upkeep = g.ask("upkeep", Rank.UPKEEP, Need.of(4 * 1024, 0), false, 0, 2).lease;
        Governor.Lease build = g.ask("build", Rank.BUILD, Need.of(4 * 1024, 0), false, 0, 3).lease;
        List<Governor.Lease> granted = g.release(big.id, 10);
        assertEquals("the build (higher rank) first, though upkeep asked earlier", build, granted.get(0));
        assertEquals(2, granted.size());
        assertTrue(upkeep.holding());
    }

    @Test public void aPausedJobGoesOnWhenThereIsRoomAgain() {
        Governor g = phone();
        Governor.Lease idx = g.ask("index", Rank.INDEX, Need.of(10 * 1024, 0), true, 0, 1).lease;
        Governor.Lease model = g.ask("8080", Rank.MODEL, Need.of(10 * 1024, 0), false, 0, 2).lease;
        assertTrue(idx.paused());
        List<Governor.Lease> back = g.release(model.id, 3);
        assertEquals(List.of(idx), back);
        assertTrue(idx.holding());
    }

    @Test public void aHotPhoneHoldsBackHeavyWorkAndTooHotHoldsBackModels() {
        Governor g = phone();
        Governor.Phone p = new Governor.Phone(); p.ramTotalMb = 24 * 1024; p.tempC = 47; p.batteryPct = 80; g.phone(p);
        assertTrue(g.ask("build", Rank.BUILD, Need.of(1024, 1), false, 0, 1).why.contains("hot (47 °C)"));
        assertEquals(Kind.GRANTED, g.ask("8081", Rank.MODEL, Need.of(1024, 1), false, 0, 2).kind);
        p.tempC = 53;
        assertTrue(g.ask("8082", Rank.MODEL, Need.of(512, 1), false, 0, 3).why.contains("too hot"));
        assertEquals("Aurora still answers", Kind.GRANTED, g.ask("Aurora", Rank.AURORA, Need.of(200, 0), false, 0, 4).kind);
    }

    @Test public void aLowBatteryWaitsForTheChargerAndANetworkJobForWiFi() {
        Governor g = phone();
        Governor.Phone p = new Governor.Phone(); p.ramTotalMb = 24 * 1024; p.batteryPct = 10; p.charging = false; p.wifi = false; p.mobileData = true; g.phone(p);
        assertTrue(g.ask("index", Rank.INDEX, Need.of(512, 0), true, 0, 1).why.contains("battery is low"));
        p.batteryPct = 80;
        assertTrue(g.ask("download", Rank.DOWNLOAD, Need.of(100, 0).net(false), true, 0, 2).why.contains("waits for Wi-Fi"));
        assertEquals(Kind.GRANTED, g.ask("news", Rank.DOWNLOAD, Need.of(50, 0).net(true), true, 0, 3).kind);
    }

    @Test public void aShareEndsByItselfAfterItsTime() {
        Governor g = phone();
        Governor.Lease a = g.ask("bench", Rank.BUILD, Need.of(14 * 1024, 0), false, 60_000, 1).lease;
        Governor.Lease b = g.ask("other", Rank.BUILD, Need.of(4 * 1024, 0), false, 0, 2).lease;
        assertTrue(!b.holding());
        List<Governor.Lease> granted = g.tick(60_002);
        assertEquals(List.of(b), granted);
        assertTrue(!g.leases().contains(a));
    }

    @Test public void itsFactsGoOnTheBoard() {
        Governor g = phone();
        g.ask("8081", Rank.MODEL, Need.of(4096, 2).gpu(), false, 0, 1);
        g.ask("8083", Rank.MODEL, Need.of(1024, 0).gpu(), false, 0, 2);
        Board b = new Board();
        b.report("hardware/memory-guard", g.facts(), 3, 0);
        assertTrue(b.get("hardware/memory-guard:share").words.contains("1 heavy job runs, 1 wait"));
        assertTrue(b.needing().isEmpty());
        assertTrue(b.get("hardware/memory-guard:job-2").words.contains("waits: the GPU is used by 8081"));
    }

    @Test public void memoryGovernorLevelHoldsBackNewWork() {
        Governor g = phone();
        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.tempC = 35; p.batteryPct = 80; p.wifi = true;
        p.memState = MemRules.State.LOW;
        g.phone(p);
        Governor.Answer build = g.ask("build", Rank.BUILD, Need.of(1024, 1), false, 0, 1);
        assertEquals(Kind.QUEUED, build.kind);
        assertTrue(build.why, build.why.contains("memory is low"));
        assertEquals("models still start on LOW when RAM fits", Kind.GRANTED,
            g.ask("port 8080", Rank.MODEL, Need.of(2048, 1), false, 0, 2).kind);

        p.memState = MemRules.State.CRITICAL;
        Governor.Answer model = g.ask("port 8082", Rank.MODEL, Need.of(1024, 1), true, 0, 3);
        assertEquals(Kind.QUEUED, model.kind);
        assertTrue(model.why, model.why.contains("memory is critical"));
        assertEquals("Aurora still answers on CRITICAL", Kind.GRANTED,
            g.ask("Aurora", Rank.AURORA, Need.of(200, 0), false, 0, 4).kind);

        p.memState = MemRules.State.NORMAL;
        List<Governor.Lease> resumed = g.tick(5);
        assertTrue("queued model proceeds once memory returns to NORMAL", resumed.contains(model.lease));
        assertTrue(resumed.contains(build.lease));
    }

    @Test public void criticalAndSustainedHeatShedPausableLeasesAndSpareNonPausable() {
        Governor g = phone();
        Governor.Lease main8080 = g.ask("port 8080", Rank.MODEL, Need.of(6 * 1024, 2), false, 0, 1).lease;
        Governor.Lease judge8082 = g.ask("port 8082", Rank.MODEL, Need.of(2 * 1024, 1), true, 0, 2).lease;
        Governor.Lease build = g.ask("build", Rank.BUILD, Need.of(2 * 1024, 1), false, 0, 3).lease;
        Governor.Lease idx = g.ask("index", Rank.INDEX, Need.of(1024, 0), true, 0, 4).lease;
        assertTrue("index must be holding before shed", idx.holding());

        // Transient hot reading without lasting heatShift sheds heavy deferrable work, not running models
        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.tempC = 46; p.heatShift = false; p.batteryPct = 80;
        g.phone(p);
        List<Governor.Lease> transientShed = g.shed(10_000);
        assertEquals(List.of(idx), transientShed);
        assertTrue(judge8082.holding());
        assertTrue(main8080.holding());
        assertTrue(build.holding());

        // Sustained heat (tempC >= HOT_C with heatShift) sheds pausable secondary model too, never main8080 or non-pausable build
        p.heatShift = true;
        List<Governor.Lease> heatShed = g.shed(20_000);
        assertEquals(List.of(judge8082), heatShed);
        assertTrue(judge8082.paused());
        assertTrue(main8080.holding());
        assertTrue(build.holding());

        // Idempotent when already paused
        assertTrue(g.shed(25_000).isEmpty());
    }

    @Test public void criticalShedsPausableAndKeepRunningEnforcesCooldownForBusyPort() {
        Governor g = phone();
        Governor.Lease main8080 = g.ask("port 8080", Rank.MODEL, Need.of(6 * 1024, 2), false, 0, 1).lease;
        Governor.Lease helper8081 = g.ask("port 8081", Rank.MODEL, Need.of(3 * 1024, 1), true, 0, 2).lease;
        Governor.Lease judge8082 = g.ask("port 8082", Rank.MODEL, Need.of(2 * 1024, 1), true, 0, 3).lease;

        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.tempC = 35; p.memState = MemRules.State.CRITICAL;
        g.phone(p);

        List<Governor.Lease> first = g.shed(1_000);
        assertEquals("newest pausable secondary first", List.of(judge8082, helper8081), first);
        assertTrue(main8080.holding());

        // Suppose 8081 was actively streaming: actuator keeps it running -> stays holding and respects cooldown
        g.keepRunning(helper8081.id, 1_000);
        assertTrue(helper8081.holding());
        assertTrue("within cooldown 8081 is not re-shed", g.shed(30_000).isEmpty());
        assertEquals("after cooldown 8081 can be shed once idle", List.of(helper8081), g.shed(1_000 + Governor.SHED_COOLDOWN_MS));

        assertEquals("CRITICAL", g.toMap().get("memState"));
        assertEquals(Boolean.FALSE, g.toMap().get("heatShift"));
    }

    @Test public void residencyIdleRuleDrivesGovernorPausableOnRealPortTable() throws Exception {
        meridian.engine.router.Table t = meridian.engine.router.Table.fromDir(
            java.nio.file.Paths.get("../../ports"),
            java.nio.file.Paths.get("../../engine/router/conf/jobs.json"),
            java.util.Set.of("core", "chat", "gaming", "parallel", "nullcloud"));
        meridian.engine.residency.Residency r = new meridian.engine.residency.Residency(t);
        Governor g = phone();
        // Register ports exactly as CoreApp's WorkService.GATE does: pausable = Residency.idle(port, eng) > 0
        Governor.Lease l8080 = g.ask("port 8080", Rank.MODEL, Need.of(4096, 0), r.idle(8080, null) > 0, 0, 1).lease;
        Governor.Lease l8081 = g.ask("port 8081", Rank.MODEL, Need.of(2048, 0), r.idle(8081, null) > 0, 0, 2).lease;
        Governor.Lease l8082 = g.ask("port 8082", Rank.MODEL, Need.of(1024, 0), r.idle(8082, null) > 0, 0, 3).lease;
        Governor.Lease l8084 = g.ask("port 8084", Rank.MODEL, Need.of(512, 0), r.idle(8084, null) > 0, 0, 4).lease;
        Governor.Lease l8085 = g.ask("port 8085", Rank.MODEL, Need.of(512, 0), r.idle(8085, null) > 0, 0, 5).lease;

        assertTrue(!l8080.pausable && !l8084.pausable);
        assertTrue(l8081.pausable && l8082.pausable && l8085.pausable);

        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.tempC = 35; p.memState = MemRules.State.CRITICAL;
        g.phone(p);
        List<Governor.Lease> shed = g.shed(10_000);
        assertEquals(List.of(l8085, l8082, l8081), shed);
        assertTrue("8080 main (idle 0) stays holding", l8080.holding());
        assertTrue("8084 always (idle 0) stays holding", l8084.holding());
    }
}
