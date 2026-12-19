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
}
