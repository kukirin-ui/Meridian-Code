package meridian.engine.residency;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import meridian.engine.gguf.Gguf;
import meridian.engine.memory.Fit;
import meridian.engine.memory.Memory;
import meridian.engine.router.Table;
import org.junit.Before;
import org.junit.Test;

/**
 * The wake run for real in sh, with the real engine/fit/script/decide.sh and a meminfo of the phone's numbers; the start
 * itself is a stand-in for engine/start-port that says what it was given. The case that broke on 2026-12-07: an 18.6 GB
 * MoE on 8080 refused with about 6 GB free, though mapped with its experts on the CPU it needs about 2 to 3 GB.
 */
public final class WakeShellTest {
    Path home, engine; Residency res; final int port = 8082;

    @Before public void setUp() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        home = Files.createTempDirectory("wakehome"); engine = home.resolve("engine");
        Files.createDirectories(home.resolve(".meridian/ports/" + port));
        Files.createDirectories(engine.resolve("fit/script")); Files.createDirectories(engine.resolve("start-port/script"));
        Files.copy(Paths.get("../fit/script/decide.sh"), engine.resolve("fit/script/decide.sh"));
        Files.writeString(engine.resolve("start-port/script/start.sh"), "echo \"STARTED $1\"\n");
        // no server answers and none runs: on the owner's phone real ones may, and the script stops others to make room
        Path bin = Files.createDirectories(home.resolve("bin"));
        for (String name : new String[] { "curl", "pgrep" }) {
            Path f = Files.writeString(bin.resolve(name), "#!/bin/sh\nexit 1\n");
            assertTrue(f.toFile().setExecutable(true));
        }
        Files.writeString(home.resolve(".meridian/ports/" + port + "/preset.env"), "ROLE='chat'\nPORT='" + port + "'\n");
        res = new Residency(Table.fromDir(Paths.get("../../ports"), Paths.get("../router/conf/jobs.json"), Set.of("core", "chat", "gaming", "parallel", "nullcloud")));
    }

    /** a Fit whose need is needMb (a dense model sized for it, all on the GPU), margin 1,024 MiB */
    static Fit.Result fit(long needMb) { return fit(needMb, false); }
    static Fit.Result fit(long needMb, boolean allowTight) {
        Fit.Request q = new Fit.Request(); q.policy.allowTight = allowTight; q.model = new Memory.Model(); q.model.meta = new Gguf.Meta(); q.model.meta.layers = 1; q.model.params = 1;
        q.run = new Memory.Run(); q.run.ctx = 0; q.run.spec = "off"; q.gpuShare = 1; q.availMb = 100000;
        q.model.bytes = 1;
        double rest = Fit.evaluate(q).need - 1;
        q.model.bytes = Math.max(1, needMb * 1048576.0 - rest - 1);
        Fit.Result r = Fit.evaluate(q); assertEquals(needMb, r.needMb); return r;
    }
    /** Qwen3-30B-A3B Q4_K_M as its header says */
    static Memory.Model qwen30() {
        Gguf.Meta g = new Gguf.Meta(); g.layers = 48; g.nEmb = 2048; g.nHead = 32; g.nKv = 4; g.kDim = 128; g.vDim = 128; g.experts = 128; g.expertsUsed = 8; g.expFfn = 768; g.vocab = 151936;
        Memory.Model m = new Memory.Model(); m.bytes = 18.6e9; m.meta = g; m.params = 30.5; return m;
    }
    void meminfo(long availMb, long swapFreeMb) throws Exception {
        Files.writeString(home.resolve("meminfo"), "MemTotal:       11800000 kB\nMemAvailable:   " + availMb * 1024 + " kB\nSwapFree:       " + swapFreeMb * 1024 + " kB\nInactive(anon): " + swapFreeMb * 1024 + " kB\n");
    }
    String wake(Fit.Result f) throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", "-c", res.wakeScript(port, null, f)).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_MEMINFO", home.resolve("meminfo").toString());
        b.environment().put("MERIDIAN_ENGINE", engine.toString());
        b.environment().put("PATH", home.resolve("bin") + ":" + System.getenv("PATH"));
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return out;
    }
    String started() { return "STARTED " + home + "/.meridian/ports/" + port + "/preset.env\n"; }

    @Test public void theMoeTheOldRuleRefusedStarts() throws Exception {
        Fit.Request q = new Fit.Request(); q.model = qwen30(); q.run = new Memory.Run(); q.run.ctx = 8192; q.run.spec = "off";
        q.gpuShare = 1; q.cpuMoe = true; q.availMb = 6087;
        meminfo(6087, 0);
        assertEquals(started(), wake(Fit.evaluate(q)));
    }

    @Test public void fitStartsTightWaitsForTheOwnerNoFitSaysWhy() throws Exception {
        meminfo(5000, 0);
        assertEquals(started(), wake(fit(3000)));                          // 3,000 + 1,024 within 5,000
        assertTrue(wake(fit(4500)).endsWith("TIGHT 4500 5000\n"));         // inside, but not with the margin
        assertEquals(started(), wake(fit(4500, true)));                     // the owner allows tight
        assertTrue(wake(fit(9000)).endsWith("NOFIT 9000 5000\n"));
    }

    @Test public void ramPlusIsNeverCounted() throws Exception {
        meminfo(2500, 8000);
        assertTrue(wake(fit(3000)).endsWith("NOFIT 3000 2500\n"));
    }

    @Test public void notKnownIsNeverStarted() throws Exception {
        meminfo(9000, 0);
        assertEquals("UNKNOWN NO_FIT_ASKED\n", wake(null));
        Fit.Request q = new Fit.Request(); q.model = qwen30(); q.model.meta.expFfn = 0; q.run = new Memory.Run(); q.run.ctx = 8192;
        q.gpuShare = 1; q.cpuMoe = true; q.availMb = 9000;
        assertEquals("UNKNOWN MOE_SHARED_UNKNOWN\n", wake(Fit.evaluate(q)));
        Files.writeString(home.resolve("meminfo"), "MemTotal: 1 kB\n");
        assertEquals("UNKNOWN NO_MEMORY_READING\n", wake(fit(1000)));
    }

    @Test public void noPresetNoWake() throws Exception {
        meminfo(9000, 0); Files.delete(home.resolve(".meridian/ports/" + port + "/preset.env"));
        assertEquals("NOWAKE\n", wake(fit(1000)));
    }

    @Test public void fitOffStartsWithoutAReading() throws Exception {
        meminfo(500, 0);
        Files.writeString(home.resolve(".meridian/fit.off"), "");
        String out = wake(null);
        assertTrue(out.startsWith("FITOFF\n"));
        assertTrue(out.contains("STARTED " + home + "/.meridian/ports/" + port + "/preset.env\n"));
        assertTrue(wake(fit(9000)).startsWith("FITOFF\n"));   // would be NOFIT with the check on
        Files.delete(home.resolve(".meridian/fit.off"));
        assertEquals("UNKNOWN NO_FIT_ASKED\n", wake(null));
    }
}
