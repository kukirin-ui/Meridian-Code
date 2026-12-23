package meridian.engine.residency;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.Test;

import meridian.engine.memory.Fit;

/** Aurora's Turbo decides from the port's own preset and model and the one Fit; its Termux lines change the preset through
 *  change.sh (every step kept), take back a refused change, and Off puts back exactly what was there. */
public class TurboTest {
    /** what the optimizer answers on a phone whose big cores are 6 to 9 (native/tune tries the real one) */
    static final Turbo.Cores FAST = new Turbo.Cores(4, "6-9", "the phone's big cores");
    static final String DENSE = PortFitTest.header("general.architecture", "qwen3", "qwen3.block_count", 28, "qwen3.embedding_length", 1024,
        "qwen3.attention.head_count", 16, "qwen3.attention.head_count_kv", 8, "qwen3.attention.key_length", 128,
        "qwen3.attention.value_length", 128, "qwen3.feed_forward_length", 3072, "qwen3.context_length", 40960);
    static String facts(String ctx, String header) {
        return "PRESET\nROLE='chat'\nPORT='8083'\nBUILD='gpu'\nMODEL='/m/Qwen3.5-0.8B-Q4_K_M.gguf'\nCTX='" + ctx + "'\nTHREADS='3'\nCORES='6-8'\nNGL='40'\n"
            + "ARGS='-np 1 --jinja'\nWAIT='120'\nLORA=''\nSPEC=''\n\nEND\nSIZE 600000000\n" + (header == null ? "" : "B64 " + header + "\n");
    }

    @Test public void plentyOfMemoryGivesTheFastestCoresEveryLayerAndTheLargestContext() {
        Turbo.Plan p = Turbo.on(facts("4096", DENSE), 12000, FAST, false, null);
        assertTrue(p.why, p.ok);
        assertEquals(8083, p.port);
        assertEquals(Map.of("THREADS", "4", "CORES", "6-9", "NGL", "99", "CTX", "65536"), p.after);
        assertEquals(Map.of("THREADS", "3", "CORES", "6-8", "NGL", "40", "CTX", "4096"), p.before);
        assertTrue(p.words().contains("4 threads on cores 6-9, all layers on the GPU, context 65536 (was 3 threads, cores 6-8, 40 GPU layers, context 4096)"));
    }

    @Test public void lessMemoryGivesTheLargestContextThatFits() {
        Turbo.Plan p = Turbo.on(facts("4096", DENSE), 4000, FAST, false, null);
        assertTrue(p.why, p.ok);
        int ctx = Integer.parseInt(p.after.get("CTX"));
        assertTrue("smaller than the most: " + ctx, ctx < 65536 && ctx >= 4096);
        int next = 0; for (int s : new int[] { 65536, 49152, 32768, 24576, 16384, 12288, 8192 }) if (s > ctx) next = s;
        Fit.Result bigger = PortFit.fit(Turbo.with(facts("4096", DENSE), Map.of("THREADS", "4", "CORES", "6-9", "NGL", "99", "CTX", String.valueOf(next))), 4000, new Fit.Policy());
        assertFalse("the next step up does not fit", bigger.canStart);
    }

    @Test public void noRoomChangesNothingAndSaysWhy() {
        Turbo.Plan p = Turbo.on(facts("4096", DENSE), 500, FAST, false, null);
        assertFalse(p.ok);
        assertTrue(p.why, p.why.startsWith("The memory does not allow Turbo now") && p.why.endsWith("Nothing was changed."));
        assertTrue(p.after.isEmpty());
    }

    @Test public void aRunningServerGivesItsMemoryBack() {
        Turbo.Plan cold = Turbo.on(facts("4096", DENSE), 2600, FAST, false, null), warm = Turbo.on(facts("4096", DENSE), 2600, FAST, true, null);
        assertTrue(warm.ok);
        assertTrue("the running server's memory counts as free for its restart",
            !cold.ok || Integer.parseInt(warm.after.get("CTX")) >= Integer.parseInt(cold.after.get("CTX")));
    }

    @Test public void whatTheFitCannotTellIsNotGuessed() {
        Turbo.Plan p = Turbo.on(facts("4096", null), 12000, FAST, false, null);
        assertFalse(p.ok);
        assertTrue(p.why, p.why.contains("does not guess"));
        assertFalse(Turbo.on(facts("4096", DENSE), -1, FAST, false, null).ok);
        assertFalse(Turbo.on("NOPRESET\n", 12000, FAST, false, null).ok);
    }

    /* ------------------------------------------------ the Termux lines, run with the real preset tools in a stand-in home */

    static Path root() {
        Path p = new File("").getAbsoluteFile().toPath();
        while (p != null && !Files.isDirectory(p.resolve("engine/port-preset/script"))) p = p.getParent();
        return p;
    }
    static Path home() throws Exception {
        Path h = Files.createTempDirectory("turbo-home"), r = root();
        for (String s : List.of("port-preset/script/change.sh", "port-preset/script/set.sh", "port-preset/script/check.sh", "stop-port/script/stop.sh")) {
            Path to = h.resolve(".meridian/engine/" + s);
            Files.createDirectories(to.getParent());
            Files.copy(r.resolve("engine/" + s), to);
        }
        Path model = h.resolve("models/Qwen3.5-0.8B-Q4_K_M.gguf");
        Files.createDirectories(model.getParent()); Files.writeString(model, "gguf");
        Path pre = h.resolve(".meridian/ports/8083/preset.env");
        Files.createDirectories(pre.getParent());
        Files.writeString(pre, "ROLE='chat'\nPORT='8083'\nBUILD='gpu'\nMODEL='" + model + "'\nCTX='4096'\nTHREADS='3'\nCORES='6-8'\nNGL='40'\nARGS='-np 1 --jinja'\nWAIT='120'\nLORA=''\nSPEC=''\n");
        return h;
    }
    static String sh(Path home, String script) throws Exception {
        ProcessBuilder pb = new ProcessBuilder("sh", "-c", script);
        pb.environment().put("HOME", home.toString());
        pb.environment().remove("MERIDIAN_ENGINE");
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        p.waitFor();
        return out;
    }

    @Test public void onKeepsTheOldValuesChangesThePresetAndOffPutsThemBack() throws Exception {
        Path h = home(), pre = h.resolve(".meridian/ports/8083/preset.env");
        String original = Files.readString(pre);
        Turbo.Plan p = Turbo.on(facts("4096", DENSE), 12000, FAST, false, null);
        String out = sh(h, Turbo.onScript(p));
        assertTrue(out, out.contains("TURBO-SET 8083"));
        String now = Files.readString(pre);
        assertTrue(now, now.contains("THREADS='4'") && now.contains("CORES='6-9'") && now.contains("NGL='99'") && now.contains("CTX='65536'"));
        assertEquals(List.of(8083), Turbo.on(sh(h, Turbo.stateScript())));
        String kept = Files.readString(h.resolve(".meridian/state/engine-residency-manager/turbo-8083.env"));
        assertTrue(kept, kept.contains("THREADS='3'") && kept.contains("CORES='6-8'") && kept.contains("NGL='40'") && kept.contains("CTX='4096'"));
        sh(h, Turbo.onScript(p));
        assertTrue("a second On keeps the first values", Files.readString(h.resolve(".meridian/state/engine-residency-manager/turbo-8083.env")).contains("THREADS='3'"));
        out = sh(h, Turbo.offScript(8083));
        assertTrue(out, out.contains("TURBO-SET 8083"));
        assertEquals("Off puts back exactly the preset's own values", original, Files.readString(pre));
        assertEquals(List.of(), Turbo.on(sh(h, Turbo.stateScript())));
        assertTrue(sh(h, Turbo.offScript(8083)).contains("TURBO-OFF-ALREADY 8083"));
    }

    @Test public void aRefusedChangeTakesBackTheOnesBefore() throws Exception {
        Path h = home(), pre = h.resolve(".meridian/ports/8083/preset.env");
        String original = Files.readString(pre);
        Turbo.Plan p = Turbo.on(facts("4096", DENSE), 12000, FAST, false, null);
        Map<String, String> bad = new java.util.LinkedHashMap<>(p.after); bad.put("NGL", "all");
        Turbo.Plan broken = new Turbo.Plan(true, "", 8083, p.before, bad, p.fit);
        String out = sh(h, Turbo.onScript(broken));
        assertTrue(out, out.contains("TURBO-FAILED NGL") && !out.contains("TURBO-SET"));
        assertEquals("THREADS and CORES were taken back", original, Files.readString(pre));
    }
}
