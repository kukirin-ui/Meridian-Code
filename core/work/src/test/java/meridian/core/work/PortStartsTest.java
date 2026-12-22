package meridian.core.work;

import static org.junit.Assert.*;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.engine.router.Choice;
import meridian.engine.router.Router.Health;
import org.junit.Test;

public final class PortStartsTest {
    static final java.time.ZoneId UTC = java.time.ZoneId.of("UTC");
    static final long NOW = java.time.Instant.parse("2026-12-22T20:00:00Z").toEpochMilli(), HOUR = 3600_000L;

    /** Core starts anew: why a model did not start is still there, with when, until it is too old, answers or is started again */
    @Test public void aNewCoreStillKnowsWhyAPortDidNotStart() {
        int[] written = { 0 };
        PortStarts old = new PortStarts(); old.changed = () -> written[0]++;
        old.ended(8081, "Port 8081 was not started:\tits model\nis too big.", NOW - 23 * HOUR); old.ended(8082, "It ended.", NOW - 3 * HOUR); old.ended(8080, "Old.", NOW - 9 * 24 * HOUR);
        old.ended(8083, "", NOW);
        assertEquals("written once for each failure, not for a start that worked", 3, written[0]);
        PortStarts p = new PortStarts(); p.read(old.text(), NOW);
        assertEquals("Yesterday at 21:00: Port 8081 was not started: its model is too big.", p.row(8081, Health.DOWN, false, false, null, 0, NOW, UTC).get("why"));
        assertEquals("Today at 17:00: It ended.", p.row(8082, Health.DOWN, false, false, null, 0, NOW, UTC).get("why"));
        assertEquals("a week is enough", "stopped", p.state(8080, Health.DOWN, NOW));
        assertEquals("On 21 Dec at 21:00: x", PortStarts.said("x", NOW - 23 * HOUR, NOW + 24 * HOUR, UTC)); assertEquals("just now needs no time", "x", PortStarts.said("x", NOW - 60_000, NOW, UTC));
        p.changed = () -> written[0]++;
        p.begin(8081); assertEquals("stopped", stoppedAfter(p, 8081)); p.state(8082, Health.UP, NOW);
        assertEquals("a forgotten failure is written away too", 5, written[0]); assertEquals("", p.text());
        old = new PortStarts(); old.ended(8081, "x", NOW); assertEquals("it grows old while Core runs", "stopped", old.state(8081, Health.DOWN, NOW + 8 * 24 * HOUR));
    }
    private static String stoppedAfter(PortStarts p, int port) { p.ended(port, "", NOW); return p.state(port, Health.DOWN, NOW); }

    @Test public void aDamagedRecordIsNoRecord() {
        for (String t : new String[] { null, "", "8081", "8081\t", "8081\t12", "x\t1\ty", "8081\t99999999999999999999\twhy", "8081\t" + NOW + "\t ", "8081\t" + (NOW + 24 * HOUR) + "\tfrom the future", "\u0000\u0001\t\t" }) {
            PortStarts p = new PortStarts(); p.read(t, NOW); assertEquals(String.valueOf(t), "", p.text());
        }
        PortStarts p = new PortStarts(); p.read("rubbish\n8082\t" + NOW + "\tIt ended.\n8083\t" + NOW, NOW); assertEquals("8082\t" + NOW + "\tIt ended.\n", p.text());
    }

    /** the wake script never stops a port that answers; when there is no room because of it, the sentence says so */
    @Test public void aPortThatAnswersIsNamedAsTheReason() {
        assertEquals("Port 8081 was not started: its model needs about 4100 MB and 2500 MB are free. Port 8080 is answering now and was left alone. Try again when it is done.", PortStarts.words(8081, "NOFIT 4100 2500 BUSY=8080\n", ""));
        assertTrue(PortStarts.words(8081, "TIGHT 2000 2500 BUSY=8080,8082\n", "").endsWith("Ports 8080, 8082 are answering now and were left alone. Try again when they are done."));
    }
    @Test public void aPortIsLoadedStartingFailedOrStopped() {
        PortStarts p = new PortStarts();
        assertEquals("stopped", p.state(8081, Health.DOWN, NOW));
        p.begin(8081); assertEquals("starting", p.state(8081, Health.DOWN, NOW));
        p.ended(8081, PortStarts.words(8081, "STOPPED 8082\nNOFIT 4100 2500\n", ""), NOW);
        assertEquals("failed", p.state(8081, Health.DOWN, NOW));
        assertEquals("Port 8081 was not started: its model needs about 4100 MB and 2500 MB are free. Close apps or stop another model, then try again.", p.row(8081, Health.DOWN, false, false, null, 0, NOW, UTC).get("why"));
        assertEquals("another port is not touched", "stopped", p.state(8082, Health.DOWN, NOW));
        p.begin(8081); assertEquals("a new start forgets the old failure", "starting", p.state(8081, Health.DOWN, NOW));
        p.ended(8081, "", NOW); assertEquals("stopped", p.state(8081, Health.DOWN, NOW));
        assertEquals("a server that loads by itself", "starting", p.state(8083, Health.LOADING, NOW));
        p.ended(8081, "x", NOW); assertEquals("loaded", p.state(8081, Health.BUSY, NOW));
        assertEquals("it answered since: the failure is over", "stopped", p.state(8081, Health.DOWN, NOW));
    }

    @Test public void theRowSaysWhatReallyRuns() {
        PortStarts p = new PortStarts();
        Choice.Seat s = ModelFacts.seat(8081, "{\"default_generation_settings\":{\"n_ctx\":8192},\"model_path\":\"/m/Qwen3.5-4B-Q4_K_M.gguf\",\"modalities\":{\"vision\":false}}");
        Map<String, Object> r = p.row(8081, Health.UP, false, false, s, 18.04, NOW, UTC);
        assertEquals("Qwen3.5-4B-Q4_K_M", r.get("running")); assertEquals(8192, r.get("ctxNow")); assertEquals("no", r.get("vision")); assertEquals(18.0, r.get("tps")); assertEquals(false, r.get("busy"));
        assertEquals("a server that does not say", "", p.row(8081, Health.UP, false, false, ModelFacts.seat(8081, ""), 0, NOW, UTC).get("vision"));
        assertEquals("nothing is claimed for a port that is down", "", p.row(8081, Health.DOWN, false, false, s, 18, NOW, UTC).get("running"));
        assertEquals(true, p.row(8081, Health.UP, false, true, s, 0, NOW, UTC).get("busy"));
    }

    @Test public void anotherEngineStopsOnlyAnIdlePortTheOwnerLetsSleep() {
        assertEquals("", PortStarts.mayStop(8081, "demand", 10, Health.UP, false, false));
        assertTrue(PortStarts.mayStop(8081, "manual", 0, Health.UP, false, false).contains("by hand"));
        assertTrue(PortStarts.mayStop(8080, "demand", 0, Health.UP, false, false).contains("never to sleep"));
        assertTrue(PortStarts.mayStop(8084, "always", 0, Health.UP, false, false).contains("only you"));
        assertTrue(PortStarts.mayStop(8081, "demand", 10, Health.BUSY, false, false).contains("answering"));
        assertTrue(PortStarts.mayStop(8081, "demand", 10, Health.UP, false, true).contains("answering"));
        assertTrue(PortStarts.mayStop(8081, "demand", 10, Health.UP, true, false).contains("paused"));
    }

    /** every way out engine/start-port and the wake script have gets a sentence of its own */
    @Test public void everyLastLineHasItsSentence() throws Exception {
        String src = Files.readString(Paths.get("../../engine/start-port/script/start.sh")) + Files.readString(Paths.get("../../engine/residency-manager/src/main/java/meridian/engine/residency/Residency.java"));
        Matcher m = Pattern.compile("echo \\\\?\"?([A-Z_]{4,})").matcher(src);
        String none = PortStarts.words(8081, "", "");
        java.util.Set<String> seen = new java.util.TreeSet<>();
        while (m.find()) {
            String w = m.group(1);
            if (w.matches("READY|BACKEND|NOTE|SPEC|LORA_(IDS|ABSENT)|STOPPED|FITOFF|OTHER")) continue;
            String s = PortStarts.words(8081, w + " 8081 x\n", "");
            seen.add(w); assertNotEquals(w, none, s); assertTrue(s, s.endsWith(".") && !s.contains(w + " "));
        }
        assertTrue(seen.toString(), seen.size() >= 11);
        assertEquals("", PortStarts.words(8081, "NOTE a MoE\nBACKEND gpu\nREADY 8081 8192\n", ""));
        assertEquals("", PortStarts.words(8081, "READY\nUP\n", ""));
        assertEquals("Port 8081 was not started: Core's Governor says the phone is too hot.", PortStarts.words(8081, "NOFIT the Governor: the phone is too hot", ""));
        assertTrue(PortStarts.words(8081, "", "Termux is not installed").endsWith("Termux is not installed."));
    }
}
