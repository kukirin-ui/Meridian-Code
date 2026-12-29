package meridian.hardware.memoryguard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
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

    /** a model start that stops others first: the whole need is booked, their shares do not refuse it */
    @Test public void aStartThatStopsOthersFirstIsNotRefusedForTheirShare() {
        Governor g = phone();   /* 24 GB, 4 GB used by others: 16,793 MB to share */
        Governor.Lease a = g.ask("port 8080", Rank.MODEL, Need.of(9000, 0), false, 0, 1).lease, b = g.ask("port 8081", Rank.MODEL, Need.of(5000, 0), true, 0, 2).lease;
        assertEquals("asked as if nothing left, a start that is fine is held back", Governor.Kind.QUEUED, g.tryAcquire("port 8082", Rank.MODEL, Need.of(7000, 0), true, 0, 3).kind);
        Governor.Answer r = g.askReplacing("port 8082", Rank.MODEL, Need.of(7000, 0), true, List.of("port 8081"), 0, 4);
        assertEquals(Governor.Kind.GRANTED, r.kind); assertEquals("the whole need is booked", 7000, r.lease.need.ramMb); assertTrue(r.pause.isEmpty());
        assertTrue("the leaving ones hold until their port is seen down", a.holding() && b.holding());
        g.release(b.id, 5); assertEquals(16000, g.holdingRamMb());
    }

    @Test public void aReplacingStartStillObeysThePhone() {
        Governor g = phone(); Governor.Lease dl = g.ask("a model file", Rank.DOWNLOAD, Need.of(3000, 0), true, 0, 1).lease; g.ask("port 8080", Rank.MODEL, Need.of(9000, 0), false, 0, 2);
        assertEquals("more than the phone can ever give", Governor.Kind.REFUSED, g.askReplacing("port 8083", Rank.MODEL, Need.of(23000, 0), true, List.of("port 8080"), 0, 3).kind);
        Governor.Answer r = g.askReplacing("port 8083", Rank.MODEL, Need.of(15000, 0), true, List.of("port 8080"), 0, 4);
        assertEquals("lower work that can pause makes room", List.of(dl), r.pause); assertTrue(dl.paused());
        g.phone(readings(MemRules.State.CRITICAL, 36, false));
        assertEquals("critical memory is what stopping a model cures", Governor.Kind.GRANTED, g.askReplacing("port 8082", Rank.MODEL, Need.of(1000, 0), true, List.of("port 8080"), 0, 5).kind);
        r = g.askReplacing("port 8081", Rank.MODEL, Need.of(1000, 0), true, List.of(), 0, 6);
        assertEquals("with nothing to stop it waits, and is not left in line", Governor.Kind.REFUSED, r.kind); assertTrue(r.why.contains("memory is critical"));
        g.phone(readings(MemRules.State.NORMAL, 53, false));
        assertTrue(g.askReplacing("port 8081", Rank.MODEL, Need.of(1000, 0), true, List.of("port 8080"), 0, 7).why.contains("too hot"));
        for (Governor.Lease x : g.leases()) assertFalse("nothing refused is kept", "port 8081".equals(x.job));
    }

    @Test public void aJobThatFitsIsGranted() {
        Governor g = phone();
        Governor.Answer a = g.ask("8081 Qwen3.5-4B", Rank.MODEL, Need.of(4096, 2).gpu(), false, 0, 1);
        assertEquals(Kind.GRANTED, a.kind);
        assertTrue(a.lease.holding());
    }

    /** S26, 26 December: 11.6 GB, 9 GB in use, Aurora's voice loaded: "it needs 128 MB and 18 MB is free", so setup never ran */
    @Test public void aSmallJobRunsWhenAndroidHasMemoryAndABigOneStillWaits() {
        Governor g = new Governor(); Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 11631; p.ramUsedByOthersMb = 9518; p.bigCores = 4; p.tempC = 35; p.batteryPct = 80; p.wifi = false; p.mobileData = true;
        g.phone(p);
        g.ask("aurora-voice", Rank.OWNER_NOW, Need.of(350, 0), true, 0, 1);
        assertEquals(Kind.GRANTED, g.ask("setup", Rank.DOWNLOAD, Need.of(128, 0).net(true), true, 0, 2).kind);
        assertEquals(Kind.GRANTED, g.ask("index", Rank.INDEX, Need.of(256, 1), true, 0, 3).kind);
        assertEquals("a model is no small job", Kind.QUEUED, g.ask("8080", Rank.MODEL, Need.of(3000, 0), false, 0, 4).kind);
        g.ask("another", Rank.INDEX, Need.of(256, 1), true, 0, 5);
        assertEquals("half of Android's share stays Android's", Kind.QUEUED, g.ask("one more", Rank.UPKEEP, Need.of(256, 0), true, 0, 6).kind);
        p.memState = MemRules.State.LOW; Governor h = new Governor(); h.phone(p);
        assertEquals("not when Android is short of memory", Kind.QUEUED, h.ask("setup", Rank.DOWNLOAD, Need.of(600, 0).net(true), true, 0, 6).kind);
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

    /* ---------------------------------------------------------------- P0: post-pressure port wake & HEAT reset */

    private static Governor.Phone readings(MemRules.State memState, double tempC, boolean heatShift) {
        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024;
        p.ramUsedByOthersMb = 4 * 1024;
        p.bigCores = 4;
        p.tempC = tempC;
        p.batteryPct = 80;
        p.memState = memState;
        p.heatShift = heatShift;
        return p;
    }

    @Test public void stoppedPortWakesCleanlyAfterMemoryPressureClears() throws Exception {
        meridian.engine.router.Table t = meridian.engine.router.Table.fromDir(
            java.nio.file.Paths.get("../../ports"),
            java.nio.file.Paths.get("../../engine/router/conf/jobs.json"),
            java.util.Set.of("core", "chat", "gaming", "parallel", "nullcloud"));
        meridian.engine.residency.Residency res = new meridian.engine.residency.Residency(t);
        meridian.engine.router.Router router = new meridian.engine.router.Router(t);
        meridian.engine.router.Breaker breaker = new meridian.engine.router.Breaker();
        meridian.engine.residency.Wake wake = new meridian.engine.residency.Wake();

        Governor g = phone();
        java.util.Map<Integer, Long> held = new java.util.HashMap<>();
        java.util.Map<Integer, meridian.engine.router.Router.Health> health = new java.util.HashMap<>();
        meridian.engine.router.Router.Probe probe = port -> health.getOrDefault(port, meridian.engine.router.Router.Health.DOWN);

        // 1. Secondary demand port 8081 (seat for "classify", idle > 0 -> pausable) starts and holds a lease.
        boolean pausable8081 = res.idle(8081, null) > 0;
        assertTrue("8081 must be pausable under Residency", pausable8081);
        Governor.Answer initial = g.ask("port 8081", Rank.MODEL, Need.of(2048, 0), pausable8081, 0, 1_000);
        assertEquals(Governor.Kind.GRANTED, initial.kind);
        held.put(8081, initial.lease.id);
        health.put(8081, meridian.engine.router.Router.Health.UP);

        // 2. Memory pressure (CRITICAL) hits -> Governor sheds 8081 -> stop-port stops it and releases its lease.
        g.phone(readings(MemRules.State.CRITICAL, 36.0, false));
        List<Governor.Lease> shed = g.shed(10_000);
        assertEquals(1, shed.size());
        assertEquals("port 8081", shed.get(0).job);
        // Mirror CorePorts.stopIfIdle -> CorePorts.stop -> WorkService.GATE.ended -> CoreGovernor.release
        Long stoppedId = held.remove(8081);
        assertNotNull(stoppedId);
        g.release(stoppedId, 10_000);
        health.put(8081, meridian.engine.router.Router.Health.DOWN);
        assertTrue("stopped port lease must be cleared from Governor", g.leases().isEmpty());

        // 3. While CRITICAL persists, a new "classify" request cannot wake 8081 and leaks no queued lease.
        assertTrue(router.resolve("classify", "chat", true, probe, breaker, 15_000).none());
        assertEquals(8081, res.target("classify", probe, null));
        Governor.Answer blocked = g.ask("port 8081", Rank.MODEL, Need.of(2048, 0), pausable8081, 0, 15_000);
        assertEquals(Governor.Kind.QUEUED, blocked.kind);
        assertTrue(blocked.why.contains("memory is critical"));
        // Mirror CoreApp WorkService.GATE: a start does not wait in line; release the queued lease immediately.
        g.release(blocked.lease.id, 15_000);
        assertTrue(g.leases().isEmpty());

        // 4. Memory pressure clears (including via invalid-reading fallback MemRules.effective(false, ...)).
        MemRules.State recovered = MemRules.effective(false, MemRules.State.CRITICAL, MemRules.State.CRITICAL, MemRules.State.NORMAL);
        assertEquals(MemRules.State.NORMAL, recovered);
        g.phone(readings(recovered, 36.0, false));

        // 5. Subsequent "classify" request wakes 8081 through the existing wake path (Residency + Wake + Governor + Router).
        assertTrue(router.resolve("classify", "chat", true, probe, breaker, 20_000).none());
        int target = res.target("classify", probe, null);
        assertEquals(8081, target);
        assertTrue(wake.claim(target, 20_000));
        Governor.Answer woken = g.ask("port " + target, Rank.MODEL, Need.of(2048, 0), res.idle(target, null) > 0, 0, 20_000);
        assertEquals(Governor.Kind.GRANTED, woken.kind);
        held.put(target, woken.lease.id);
        meridian.engine.memory.Fit.Request fitReq = new meridian.engine.memory.Fit.Request();
        meridian.engine.memory.Memory.Model m = new meridian.engine.memory.Memory.Model();
        m.meta = new meridian.engine.gguf.Gguf.Meta();
        m.meta.layers = 1; m.params = 1; m.bytes = 1024.0 * 1024 * 1024;
        meridian.engine.memory.Memory.Run run = new meridian.engine.memory.Memory.Run();
        run.ctx = 0; run.spec = "off";
        fitReq.model = m; fitReq.run = run; fitReq.gpuShare = 1; fitReq.availMb = 12_000;
        meridian.engine.memory.Fit.Result fit = meridian.engine.memory.Fit.evaluate(fitReq);
        assertTrue(fit.canStart);
        String script = res.wakeScript(target, null, fit);
        assertTrue("wakeScript must invoke start-port", script.endsWith("sh \"$E/start-port/script/start.sh\" \"$P\""));
        health.put(target, meridian.engine.router.Router.Health.UP);
        assertEquals(meridian.engine.residency.Wake.State.STARTED, meridian.engine.residency.Wake.step(probe.look(target), true, false, 3_000));
        wake.done(target);
        breaker.release(target);

        meridian.engine.router.Router.Route route = router.resolve("classify", "chat", true, probe, breaker, 23_000);
        assertFalse("woken port must route requests", route.none());
        assertEquals(8081, route.port);
        assertTrue("no further shedding after recovery", g.shed(25_000).isEmpty());
        assertTrue("woken lease stays holding", woken.lease.holding());
    }

    @Test public void stoppedPortWakesCleanlyAfterHeatResets() throws Exception {
        meridian.engine.router.Table t = meridian.engine.router.Table.fromDir(
            java.nio.file.Paths.get("../../ports"),
            java.nio.file.Paths.get("../../engine/router/conf/jobs.json"),
            java.util.Set.of("core", "chat", "gaming", "parallel", "nullcloud"));
        meridian.engine.residency.Residency res = new meridian.engine.residency.Residency(t);

        Governor g = phone();
        Governor.HeatTracker heat = new Governor.HeatTracker();
        long now = 1_000_000L;
        java.util.Random rng = new java.util.Random(11);
        for (int i = 0; i < 30; i++) {
            now += Governor.HeatTracker.SAMPLE_INTERVAL_MS;
            heat.sample(35.0 + rng.nextGaussian() * 0.3, now);
        }
        assertFalse(heat.active());

        // Start secondary demand port 8081
        Governor.Answer l1 = g.ask("port 8081", Rank.MODEL, Need.of(2048, 0), res.idle(8081, null) > 0, 0, now);
        assertEquals(Governor.Kind.GRANTED, l1.kind);

        // Sustained heating to 46 °C triggers HEAT shift -> Governor sheds 8081 -> stopped & released.
        for (int i = 0; i < 30 && !heat.active(); i++) {
            now += Governor.HeatTracker.SAMPLE_INTERVAL_MS;
            heat.sample(46.0 + rng.nextGaussian() * 0.3, now);
        }
        assertTrue("sustained heating must latch HEAT", heat.active());
        g.phone(readings(MemRules.State.NORMAL, 46.0, heat.active()));
        List<Governor.Lease> shed = g.shed(now);
        assertEquals(List.of(l1.lease), shed);
        g.release(l1.lease.id, now);
        assertTrue(g.leases().isEmpty());

        // Phone cools to 38 °C -> HEAT resets -> subsequent wake is granted and stays holding.
        now += 5_000L; // even within the 15 s detector interval, cooling below COOL_C clears HEAT immediately
        heat.sample(38.0, now);
        assertFalse("HEAT must reset after cooling below COOL_C", heat.active());
        g.phone(readings(MemRules.State.NORMAL, 38.0, heat.active()));

        Governor.Answer l2 = g.ask("port 8081", Rank.MODEL, Need.of(2048, 0), res.idle(8081, null) > 0, 0, now);
        assertEquals(Governor.Kind.GRANTED, l2.kind);
        assertTrue("woken port must not be shed after cooling", g.shed(now + 15_000L).isEmpty());
        assertTrue(l2.lease.holding());
    }

    @Test public void heatTrackerResetsOnCoolingMissingSamplesStalenessAndNeverFalseLatches() {
        // 1. Does not false-latch when warming happens entirely below COOL_C (e.g. 28 °C -> 40 °C).
        Governor.HeatTracker cool = new Governor.HeatTracker();
        long t = 100_000L;
        java.util.Random rng = new java.util.Random(19);
        for (int i = 0; i < 30; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cool.sample(28.0 + rng.nextGaussian() * 0.3, t); }
        for (int i = 0; i < 30; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cool.sample(40.0 + rng.nextGaussian() * 0.3, t); }
        assertFalse("warming below COOL_C must never latch HEAT", cool.active());

        // 2. Resets after missing/invalid temperature samples (tempC <= 0).
        Governor.HeatTracker missing = new Governor.HeatTracker();
        t = 100_000L;
        for (int i = 0; i < 30; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; missing.sample(35.0 + rng.nextGaussian() * 0.3, t); }
        for (int i = 0; i < 30 && !missing.active(); i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; missing.sample(46.0 + rng.nextGaussian() * 0.3, t); }
        assertTrue(missing.active());
        for (int i = 0; i < Governor.HeatTracker.MAX_MISSING_SAMPLES; i++) {
            t += Governor.HeatTracker.SAMPLE_INTERVAL_MS;
            missing.sample(0.0, t);
        }
        assertFalse("missing temp samples must clear HEAT instead of sticking", missing.active());

        // 3. Resets when a hot episode goes stale (e.g. sitting at 43 °C with no >= HOT_C readings for STALE_MS).
        Governor.HeatTracker stale = new Governor.HeatTracker();
        t = 100_000L;
        for (int i = 0; i < 30; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; stale.sample(35.0 + rng.nextGaussian() * 0.3, t); }
        for (int i = 0; i < 30 && !stale.active(); i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; stale.sample(46.0 + rng.nextGaussian() * 0.3, t); }
        assertTrue(stale.active());
        t += Governor.HeatTracker.STALE_MS;
        stale.sample(43.0, t);
        assertFalse("stale hot episode without >= HOT_C readings must clear HEAT", stale.active());

        // 4. Can re-trigger and reset across multiple heat/cool cycles.
        Governor.HeatTracker cycle = new Governor.HeatTracker();
        t = 100_000L;
        for (int i = 0; i < 30; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cycle.sample(34.0 + rng.nextGaussian() * 0.3, t); }
        for (int i = 0; i < 30 && !cycle.active(); i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cycle.sample(46.0 + rng.nextGaussian() * 0.3, t); }
        assertTrue("first heat cycle must latch", cycle.active());
        for (int i = 0; i < 40; i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cycle.sample(34.0 + rng.nextGaussian() * 0.3, t); }
        assertFalse("first cool cycle must reset", cycle.active());
        for (int i = 0; i < 40 && !cycle.active(); i++) { t += Governor.HeatTracker.SAMPLE_INTERVAL_MS; cycle.sample(47.0 + rng.nextGaussian() * 0.3, t); }
        assertTrue("second heat cycle must latch again", cycle.active());
        t += Governor.HeatTracker.SAMPLE_INTERVAL_MS;
        cycle.sample(41.0, t);
        assertFalse("second cool cycle must reset again", cycle.active());
    }

    /* the owner set Heat Guard's battery limit to 55 °C (26 December) and Core still stopped models at 52; since the 28th
       Heat Guard is the only rule about heat while it is on */
    @Test public void theOwnersHeatGuardIsTheOnlyRuleAboutHeat() {
        Governor g = phone(); long now = 1_000_000L, min = 60_000L;
        Heat h = new Heat(); h.rule(true, 55, 40, 5 * min, java.util.Collections.singletonMap("jobs", 48)); g.heat(h);
        Governor.Lease model = g.ask("port 8080", Rank.MODEL, Need.of(2048, 0), true, 0, now).lease;
        Governor.Lease index = g.ask("index", Rank.INDEX, Need.of(256, 1), true, 0, now).lease;
        g.phone(readings(MemRules.State.NORMAL, 54.0, true)); h.sample(54, now);
        assertTrue("54 for a moment stops nothing", g.shed(now).isEmpty());
        h.sample(54, now + 5 * min);
        java.util.List<Governor.Lease> s = g.shed(now + 5 * min);
        assertEquals("only the work with its own limit of 48", 1, s.size()); assertEquals(index.id, s.get(0).id); assertTrue(s.get(0).waitWhy.contains("Heat Guard"));
        g.phone(readings(MemRules.State.NORMAL, 55.0, true)); h.sample(55, now + 6 * min); h.sample(55, now + 11 * min);
        s = g.shed(now + 11 * min); assertEquals(1, s.size()); assertEquals(model.id, s.get(0).id);
        assertEquals(Governor.Kind.QUEUED, g.ask("port 8081", Rank.MODEL, Need.of(100, 0), true, 0, now + 11 * min).kind);
        assertEquals("what the owner does himself never waits for heat", Governor.Kind.GRANTED, g.ask("tap", Rank.OWNER_NOW, Need.of(10, 0), false, 0, now + 11 * min).kind);
        g.phone(readings(MemRules.State.NORMAL, 40.0, false)); h.sample(40, now + 20 * min);
        assertFalse("cool again: it goes on by itself", g.tick(now + 20 * min).isEmpty());
        h.rule(false, 55, 40, 5 * min, null); g.phone(readings(MemRules.State.NORMAL, 53.0, true));
        assertFalse("off: the built-in 52 °C holds", g.shed(now + 21 * min).isEmpty());
    }

    @Test public void aBuildStandsStillForHeatAndAMeasurementEndsFirst() {
        Governor g = phone(); long now = 1_000_000L;
        Heat h = new Heat(); h.rule(true, 55, 40, 0, null); g.heat(h);
        Governor.Lease build = g.ask("termux-build:x:1", Rank.BUILD, Need.of(512, 2), false, 0, now).lease;
        g.phone(readings(MemRules.State.NORMAL, 56.0, true)); h.sample(56, now);
        java.util.List<Governor.Lease> s = g.shed(now); assertEquals(1, s.size()); assertEquals(build.id, s.get(0).id);
        Governor t = phone(); Heat k = new Heat(); k.rule(true, 55, 40, 0, null); t.heat(k);
        t.ask("termux-test:x:1", Rank.BUILD, Need.of(0, 0).alone(), false, 0, now);
        t.phone(readings(MemRules.State.NORMAL, 56.0, true)); k.sample(56, now);
        assertTrue(t.shed(now).isEmpty());
    }

    @Test public void tryAcquireReleasesQueuedLeaseWithoutLeaking() {
        Governor g = phone();
        Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 24 * 1024; p.ramUsedByOthersMb = 4 * 1024; p.tempC = 47; p.batteryPct = 80; p.wifi = true;
        g.phone(p);

        // Hot phone holds back UPKEEP, INDEX, BUILD; tryAcquire must not leave a queued lease behind
        Governor.Answer upkeep = g.tryAcquire("caretaker:day", Rank.UPKEEP, Need.of(64, 1), true, 0, 100);
        assertEquals(Kind.QUEUED, upkeep.kind);
        assertTrue("queued upkeep lease released immediately", g.leases().isEmpty());

        Governor.Answer idx = g.tryAcquire("library-refresh", Rank.INDEX, Need.of(64, 1), true, 0, 200);
        assertEquals(Kind.QUEUED, idx.kind);
        assertTrue("queued index lease released immediately", g.leases().isEmpty());

        Governor.Answer build = g.tryAcquire("termux-build", Rank.BUILD, Need.of(512, 2), false, 0, 300);
        assertEquals(Kind.QUEUED, build.kind);
        assertTrue("queued build lease released immediately", g.leases().isEmpty());

        // Cool down: tryAcquire grants and holds until release()
        p.tempC = 35; g.phone(p);
        Governor.Answer ok = g.tryAcquire("caretaker:day", Rank.UPKEEP, Need.of(64, 1), true, 0, 400);
        assertEquals(Kind.GRANTED, ok.kind);
        assertEquals(1, g.leases().size());
        g.release(ok.lease.id, 500);
        assertTrue(g.leases().isEmpty());
    }

    @Test public void heavyJobCategoriesRespectRankPreemptionAndHoldBack() {
        Governor g = phone();

        // Aurora mic holds the single microphone; a second mic request is queued and not leaked via tryAcquire
        Governor.Answer mic = g.tryAcquire("aurora-mic", Rank.AURORA, Need.of(128, 1).mic(), false, 0, 1);
        assertEquals(Kind.GRANTED, mic.kind);
        Governor.Answer mic2 = g.tryAcquire("aurora-mic-2", Rank.AURORA, Need.of(128, 1).mic(), false, 0, 2);
        assertEquals(Kind.QUEUED, mic2.kind);
        assertTrue(mic2.why.contains("microphone"));
        assertEquals(1, g.leases().size());
        g.release(mic.lease.id, 3);

        // Downloads require network (mobileDataOk=false waits for Wi-Fi; mobileDataOk=true allowed on cellular)
        Governor.Phone cell = new Governor.Phone();
        cell.ramTotalMb = 24 * 1024; cell.ramUsedByOthersMb = 4 * 1024; cell.tempC = 35; cell.batteryPct = 80;
        cell.wifi = false; cell.mobileData = true;
        g.phone(cell);
        Governor.Answer wifiOnly = g.tryAcquire("meridian-setup", Rank.DOWNLOAD, Need.of(64, 0).net(false), true, 0, 10);
        assertEquals(Kind.QUEUED, wifiOnly.kind);
        assertTrue(wifiOnly.why.contains("Wi-Fi"));
        Governor.Answer mobileOk = g.tryAcquire("aurora-model:ears", Rank.DOWNLOAD, Need.of(64, 0).net(true), true, 0, 11);
        assertEquals(Kind.GRANTED, mobileOk.kind);
        g.release(mobileOk.lease.id, 12);

        // Low battery holds back downloads, indexing, builds, upkeep, while Aurora voice/mic still runs
        Governor.Phone lowBat = new Governor.Phone();
        lowBat.ramTotalMb = 24 * 1024; lowBat.ramUsedByOthersMb = 4 * 1024; lowBat.tempC = 35; lowBat.batteryPct = 10; lowBat.charging = false; lowBat.wifi = true;
        g.phone(lowBat);
        assertEquals(Kind.QUEUED, g.tryAcquire("apk-update", Rank.DOWNLOAD, Need.of(64, 0).net(true), true, 0, 20).kind);
        assertEquals(Kind.QUEUED, g.tryAcquire("search-reindex:8086", Rank.INDEX, Need.of(256, 1), true, 0, 21).kind);
        assertEquals(Kind.QUEUED, g.tryAcquire("selftest:quick", Rank.BUILD, Need.of(128, 1), false, 0, 22).kind);
        assertEquals(Kind.QUEUED, g.tryAcquire("maint-repair:search", Rank.UPKEEP, Need.of(64, 0), true, 0, 23).kind);
        Governor.Answer voice = g.tryAcquire("aurora-voice", Rank.AURORA, Need.of(350, 1), true, 0, 24);
        assertEquals(Kind.GRANTED, voice.kind);
        g.release(voice.lease.id, 25);

        // Non-pausable BUILD is never paused by higher-ranked MODEL preemption or shed()
        Governor.Phone tight = new Governor.Phone();
        tight.ramTotalMb = 4096; tight.ramUsedByOthersMb = 2500; tight.tempC = 35; tight.batteryPct = 80; tight.wifi = true;
        g.phone(tight); // budget = 3481 - 2500 = 981 MB
        Governor.Answer build = g.tryAcquire("termux-build", Rank.BUILD, Need.of(512, 2), false, 0, 30);
        assertEquals(Kind.GRANTED, build.kind);
        Governor.Answer upkeep = g.tryAcquire("caretaker:rest", Rank.UPKEEP, Need.of(256, 1), true, 0, 31);
        assertEquals(Kind.GRANTED, upkeep.kind);
        // MODEL asking for 400 MB can preempt UPKEEP (256 MB) to fit (512+400 = 912 <= 981), never BUILD
        Governor.Answer model = g.tryAcquire("port 8080", Rank.MODEL, Need.of(400, 0), false, 0, 32);
        assertEquals(Kind.GRANTED, model.kind);
        assertEquals(List.of(upkeep.lease), model.pause);
        assertTrue(build.lease.holding());
    }

    @Test public void aModelTestHasThePhoneToItself() {
        Governor g = phone();
        g.ask("port 8080", Rank.MODEL, Need.of(3000, 0), false, 0, 1);   /* the test's own script stops it */
        Governor.Lease idx = g.ask("the search index", Rank.INDEX, Need.of(256, 1), true, 0, 2).lease;
        Governor.Answer t = g.tryAcquire("a speed test", Rank.BUILD, Need.of(0, 0).alone(), false, 0, 3);
        assertEquals(Kind.GRANTED, t.kind); assertEquals("indexing steps aside", List.of(idx), t.pause);
        for (Rank r : new Rank[]{Rank.MODEL, Rank.BUILD, Rank.DOWNLOAD, Rank.UPKEEP}) {
            Governor.Answer a = g.tryAcquire("x", r, Need.of(1, 0), true, 0, 4);
            assertEquals(r.words, Kind.QUEUED, a.kind); assertTrue(a.why, a.why.contains("being measured"));
        }
        assertEquals(Kind.REFUSED, g.askReplacing("port 8081", Rank.MODEL, Need.of(100, 0), true, List.of("port 8080"), 0, 5).kind);
        assertEquals("Aurora still hears the owner", Kind.GRANTED, g.tryAcquire("the microphone", Rank.AURORA, Need.of(50, 0).mic(), true, 0, 6).kind);
        g.release(t.lease.id, 7);
        assertEquals("the test is over", Kind.GRANTED, g.tryAcquire("a file", Rank.DOWNLOAD, Need.of(1, 0), true, 0, 8).kind);
        Governor b = phone(); b.ask("an APK", Rank.BUILD, Need.of(512, 2), false, 0, 1);
        assertTrue("a build is never stopped half-way: the test waits", b.tryAcquire("a speed test", Rank.BUILD, Need.of(0, 0).alone(), false, 0, 2).why.contains("needs the phone to itself"));
    }

    @Test public void aPausedJobIsLetGoOnOnceWhenItsShareIsBack() {
        Governor g = phone(); Governor.Lease dl = g.ask("termux-download:chat:7", Rank.DOWNLOAD, Need.of(3000, 0), true, 0, 1).lease;
        g.ask("port 8080", Rank.MODEL, Need.of(9000, 0), false, 0, 2);
        Governor.Answer big = g.ask("port 8081", Rank.MODEL, Need.of(7000, 0), false, 0, 3);
        assertTrue(g.isPaused(dl.id)); assertTrue("nothing goes on while it is paused", g.takeResumed().isEmpty());
        /* the share comes back through a call that says nothing about it: an ask that is not granted gives its place back */
        g.tryAcquire("too much", Rank.UPKEEP, Need.of(16000, 0), true, 0, 4); assertTrue(g.takeResumed().isEmpty());
        g.release(big.lease.id, 5);
        assertFalse(g.isPaused(dl.id));
        assertEquals("the caller hears it once", List.of(dl), g.takeResumed()); assertTrue(g.takeResumed().isEmpty());
    }

    @Test public void aJobThatCouldNotBePausedOrIsOverIsNotResumed() {
        Governor g = phone(); Governor.Lease dl = g.ask("dl", Rank.DOWNLOAD, Need.of(3000, 0), true, 0, 1).lease;
        g.ask("a", Rank.MODEL, Need.of(9000, 0), false, 0, 2); Governor.Answer b = g.ask("b", Rank.MODEL, Need.of(7000, 0), false, 0, 3);
        g.keepRunning(dl.id, 4); g.release(b.lease.id, 5); assertTrue("it never stood still", g.takeResumed().isEmpty());
        Governor.Answer c = g.ask("c", Rank.MODEL, Need.of(7000, 0), false, 0, 6); assertTrue(g.isPaused(dl.id));
        g.release(c.lease.id, 7); g.release(dl.id, 8); assertTrue("it is over", g.takeResumed().isEmpty());
    }

    /** the S26 on 27 December: a 4B in Q8 needs 5,484 MB; with 6.4 GB free the Governor said 4.7 */
    @Test public void withVirtualRamLessStandsAside() {
        Governor g = new Governor(); Governor.Phone p = new Governor.Phone();
        p.ramTotalMb = 11674; p.ramUsedByOthersMb = 11674 - 5900; p.bigCores = 4; p.tempC = 37; p.batteryPct = 80; p.wifi = true;
        g.phone(p); assertEquals(Kind.QUEUED, g.ask("port 8081", Rank.MODEL, Need.of(5484, 0), false, 0, 1).kind);
        g = new Governor(); p.swapFreeMb = 13000; g.phone(p); assertEquals(Kind.GRANTED, g.ask("port 8081", Rank.MODEL, Need.of(5484, 0), false, 0, 1).kind);
        g = new Governor(); p.memState = MemRules.State.CRITICAL; g.phone(p); assertEquals("not when Android itself is short", Kind.QUEUED, g.ask("port 8081", Rank.MODEL, Need.of(5484, 0), false, 0, 1).kind);
    }
}
