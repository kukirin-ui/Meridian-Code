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
    @Test public void aPortIsLoadedStartingFailedOrStopped() {
        PortStarts p = new PortStarts();
        assertEquals("stopped", p.state(8081, Health.DOWN));
        p.begin(8081); assertEquals("starting", p.state(8081, Health.DOWN));
        p.ended(8081, PortStarts.words(8081, "STOPPED 8082\nNOFIT 4100 2500\n", ""));
        assertEquals("failed", p.state(8081, Health.DOWN));
        assertEquals("Port 8081 was not started: its model needs about 4100 MB and 2500 MB are free. Close apps or stop another model, then try again.", p.row(8081, Health.DOWN, false, false, null, 0).get("why"));
        assertEquals("another port is not touched", "stopped", p.state(8082, Health.DOWN));
        p.begin(8081); assertEquals("a new start forgets the old failure", "starting", p.state(8081, Health.DOWN));
        p.ended(8081, ""); assertEquals("stopped", p.state(8081, Health.DOWN));
        assertEquals("a server that loads by itself", "starting", p.state(8083, Health.LOADING));
        p.ended(8081, "x"); assertEquals("loaded", p.state(8081, Health.BUSY));
        assertEquals("it answered since: the failure is over", "stopped", p.state(8081, Health.DOWN));
    }

    @Test public void theRowSaysWhatReallyRuns() {
        PortStarts p = new PortStarts();
        Choice.Seat s = ModelFacts.seat(8081, "{\"default_generation_settings\":{\"n_ctx\":8192},\"model_path\":\"/m/Qwen3.5-4B-Q4_K_M.gguf\",\"modalities\":{\"vision\":false}}");
        Map<String, Object> r = p.row(8081, Health.UP, false, false, s, 18.04);
        assertEquals("Qwen3.5-4B-Q4_K_M", r.get("running")); assertEquals(8192, r.get("ctxNow")); assertEquals("no", r.get("vision")); assertEquals(18.0, r.get("tps")); assertEquals(false, r.get("busy"));
        assertEquals("a server that does not say", "", p.row(8081, Health.UP, false, false, ModelFacts.seat(8081, ""), 0).get("vision"));
        assertEquals("nothing is claimed for a port that is down", "", p.row(8081, Health.DOWN, false, false, s, 18).get("running"));
        assertEquals(true, p.row(8081, Health.UP, false, true, s, 0).get("busy"));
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
