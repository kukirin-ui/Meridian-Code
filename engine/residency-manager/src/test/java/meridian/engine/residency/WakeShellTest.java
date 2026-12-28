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
    /** the same with virtual RAM free, as WorkService asks it */
    static Fit.Result moves(long needMb, long availMb) {
        Fit.Request q = new Fit.Request(); q.policy.virtual(12000); q.model = new Memory.Model(); q.model.meta = new Gguf.Meta(); q.model.meta.layers = 1; q.model.params = 1;
        q.run = new Memory.Run(); q.run.ctx = 0; q.run.spec = "off"; q.gpuShare = 1; q.availMb = availMb; q.model.bytes = 1;
        double rest = Fit.evaluate(q).need - 1; q.model.bytes = Math.max(1, needMb * 1048576.0 - rest - 1);
        Fit.Result r = Fit.evaluate(q); assertEquals(needMb, r.needMb); assertEquals(Fit.Status.FIT, r.status); return r;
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

    /* S26, 28 December: 3.0 GB available and 2.3 GB kept by the graphics driver; the model is reckoned at 5,484 MB, took 4,726 and ran */
    @Test public void whatTheGraphicsDriverKeepsReadyCountsAsFree() throws Exception {
        Files.writeString(home.resolve("meminfo"), "MemTotal:       11800000 kB\nMemAvailable:    3102488 kB\nGpuTotal: 334192 kB\nGpuFreePagePool: 2365032 kB\n");
        Fit.Result f = moves(5484, 5339); String out = wake(f);
        assertTrue(out, out.contains(started()));
        meminfo(3029, 0); out = wake(f); assertTrue(out, out.contains("NOFIT 5484 3029"));
    }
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

    String fresh(Fit.Result f) throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", "-c", res.wakeScript(port, null, f, true)).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_MEMINFO", home.resolve("meminfo").toString());
        b.environment().put("MERIDIAN_ENGINE", engine.toString()); b.environment().put("PATH", home.resolve("bin") + ":" + System.getenv("PATH"));
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return out;
    }

    /** the owner loads another model on a port that already answers: the old one is replaced, not reported as the new one */
    @Test public void aChangedPresetReplacesWhatAnswers() throws Exception {
        meminfo(5000, 0);
        Path bin = Files.createDirectories(home.resolve("bin"));   // a curl for which the port's /health always answers
        Files.writeString(bin.resolve("curl"), "#!/bin/sh\necho '{\"status\":\"ok\"}'\n"); bin.resolve("curl").toFile().setExecutable(true);
        Files.createDirectories(engine.resolve("stop-port/script"));
        Path start = engine.resolve("start-port/script/start.sh"), stop = engine.resolve("stop-port/script/stop.sh");
        Files.writeString(start, "[ \"$2\" = same ] && { echo OTHER 8082; exit 0; }; echo \"STARTED $1\"\n");
        Files.writeString(stop, "echo \"MemAvailable: 9000000 kB\" > \"$MERIDIAN_MEMINFO\"; echo STOPPED $1\n");
        assertEquals("another model runs there: it is replaced", started(), fresh(fit(3000)));
        assertEquals("a job that only wants the port awake leaves it alone", "READY\nUP\n", with(res.wakeScript(port, null, fit(3000)), bin));
        assertEquals("no room beside the old one: it goes first, then the memory is read again", started(), fresh(fit(6000)));
        Files.writeString(start, "echo UP 8082\n");
        assertEquals("exactly this preset already runs", "READY\nUP\n", fresh(fit(3000)));
        Files.writeString(start, "echo MISSING /m/x.gguf\n");
        assertEquals("a preset that cannot start stops nothing", "MISSING /m/x.gguf\n", fresh(fit(3000)));
    }
    String with(String script, Path bin) throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", "-c", script).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", engine.toString()); b.environment().put("PATH", bin + ":" + System.getenv("PATH"));
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return out;
    }
    /** room is made one model at a time, and only until the new one fits; a port that answers somebody is never stopped */
    @Test public void onlyAsManyModelsStopAsNeededAndNoneThatAnswers() throws Exception {
        Files.createDirectories(engine.resolve("stop-port/script"));
        /* the stand-in stop gives back what each port held: 8081 1,500 MB, 8085 500, 8080 4,000; the others run nothing */
        Files.writeString(engine.resolve("stop-port/script/stop.sh"), "echo \"$1\" >> \"$HOME/asked\"; case $1 in 8081) M=1500;; 8085) M=500;; 8080) M=4000;; *) echo NONE $1; exit 0;; esac\n"
            + "F=$(awk '/^MemAvailable:/ {print int($2 / 1024)}' \"$MERIDIAN_MEMINFO\"); echo \"MemAvailable: $(( (F + M) * 1024 )) kB\" > \"$MERIDIAN_MEMINFO\"; echo STOPPED $1\n");
        meminfo(3000, 0); String out = busy(fit(3000), Set.of());
        assertEquals("one was enough: the main chat model stays", "STOPPED 8081\n" + started(), out);
        assertFalse(Files.readString(home.resolve("asked")).contains("8080"));
        meminfo(3000, 0); out = busy(fit(6000), Set.of());
        assertTrue(out, out.endsWith("STOPPED 8080\n" + started()) && out.indexOf("STOPPED 8081") < out.indexOf("STOPPED 8080"));
        Files.delete(home.resolve("asked")); meminfo(3000, 0); out = busy(fit(6000), Set.of(8080, 8081));
        assertTrue(out, out.endsWith("NOFIT 6000 3500 BUSY=8080,8081\n"));
        String asked = Files.readString(home.resolve("asked")); assertFalse(asked, asked.contains("8080") || asked.contains("8081"));
        meminfo(9000, 0); Files.delete(home.resolve("asked")); assertEquals("it fits: nothing stops", started(), busy(fit(3000), Set.of()));
        assertFalse(Files.exists(home.resolve("asked")));
    }
    String busy(Fit.Result f, Set<Integer> busy) throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", "-c", res.wakeScript(port, null, f, false, busy)).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_MEMINFO", home.resolve("meminfo").toString());
        b.environment().put("MERIDIAN_ENGINE", engine.toString()); b.environment().put("PATH", home.resolve("bin") + ":" + System.getenv("PATH"));
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return out;
    }

    @Test public void theWakeGivesThePortItsIdleMinutes() throws Exception {
        meminfo(5000, 0); wake(fit(3000));
        assertEquals("3", Files.readString(home.resolve(".meridian/ports/" + port + "/idle")).trim());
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
