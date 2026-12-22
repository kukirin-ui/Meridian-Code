package meridian.engine.bench;

import meridian.library.testdb.PyDb;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import meridian.engine.gguf.Gguf;
import meridian.engine.memory.Fit;
import meridian.engine.memory.Memory;
import meridian.engine.portpreset.Preset;
import meridian.library.mind.BuildCard;
import meridian.library.mind.Mind;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** One measurement for real: bench.sh in sh, start-port's real start.sh, a stand-in llama-server; the result into Mind. */
public final class BenchTest {
    Path home, fake; int port;

    @Before public void setUp() throws Exception {
        assumeTrue(new File("/usr/bin/python3").canExecute() && new File("/usr/bin/curl").canExecute() && new File("/usr/bin/pgrep").canExecute() && new File("/usr/bin/setsid").canExecute());
        home = Files.createTempDirectory("benchhome"); fake = Files.createDirectories(home.resolve("fake"));
        port = 20000 + (int) (Math.random() * 20000);
        Files.writeString(home.resolve("model.gguf"), "GGUF general.architecture llama");
        Path b = Files.createDirectories(home.resolve(".meridian/ports/" + port + "/bin")).resolve("llama-server");
        Files.copy(Paths.get("../start-port/src/test/resources/fake-llama-server"), b); b.toFile().setExecutable(true);
    }
    @After public void tearDown() throws Exception {
        if (fake == null) return;   /* setUp skipped the test before it made anything */
        Path pids = fake.resolve("pids");
        if (Files.exists(pids)) for (String l : Files.readAllLines(pids)) if (!l.isBlank()) ProcessHandle.of(Long.parseLong(l.trim())).ifPresent(ProcessHandle::destroyForcibly);
    }
    Preset preset(String role) {
        return Preset.read("ROLE='" + role + "'\nPORT='" + port + "'\nBUILD='gpu'\nMODEL='" + home.resolve("model.gguf") + "'\nCTX='4096'\nTHREADS='3'\nCORES=''\nNGL='99'\nARGS='-np 1'\nWAIT='20'\n");
    }
    String bench(Preset p) throws Exception {
        Path f = home.resolve("candidate.env"); Files.writeString(f, p.text());
        ProcessBuilder b = new ProcessBuilder("sh", "-c", Bench.command(f.toString())).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        Process pr = b.start(); String out = new String(pr.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(pr.waitFor(90, TimeUnit.SECONDS)); return out;
    }
    static Fit.Result fit(long avail) {
        Fit.Request q = new Fit.Request(); q.model = new Memory.Model(); q.model.bytes = 1.3e9; q.model.params = 2; q.model.meta = new Gguf.Meta();
        q.model.meta.layers = 28; q.model.meta.nKv = 8; q.model.meta.kDim = 128; q.model.meta.vDim = 128; q.model.meta.nEmb = 2048;
        q.run = new Memory.Run(); q.run.ctx = 4096; q.run.spec = "off"; q.gpuShare = 1; q.availMb = avail; return Fit.evaluate(q);
    }

    @Test public void aCandidateRunsOnlyWhenTheFitSaysFit() {
        assertNull(Bench.admit(preset("chat"), fit(9000)));
        assertTrue(Bench.admit(preset("chat"), fit(2500)).startsWith("the Fit says "));
        assertEquals("the Fit was not asked", Bench.admit(preset("chat"), null));
        assertTrue(Bench.admit(preset("embedding"), fit(9000)).startsWith("only chat ports"));
        assertTrue(Bench.admit(preset("chat").with("CTX", "lots"), fit(9000)).startsWith("the preset is wrong"));
    }

    @Test public void oneMeasurementOnThePhoneBecomesAnObservedCardInMind() throws Exception {
        String out = bench(preset("chat"));
        assertTrue(out, out.trim().matches("(?s).*RESULT " + port + " pp=409.6 tg=31.22 anon=\\d+ file=\\d+ pn=512 peak=\\d+ draft=40 acc=29$"));
        assertTrue("the server it started is stopped", new ProcessBuilder("curl", "-s", "-m", "1", "http://127.0.0.1:" + port + "/health").start().getInputStream().readAllBytes().length == 0);
        Bench.Measured r = Bench.parse(out);
        assertTrue(r.ok); assertEquals(31.22, r.tg, 0); assertTrue(r.anonMb > 0);
        BuildCard c = Bench.card(preset("chat"), r, 1_300_000_000L, "b7400", "SM-S946B Exynos 2600 Android 16", fit(9000), 41.5);
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.valueOf(n.incrementAndGet()));
            List<Map<String, Object>> w = c.write(mind, "core");
            assertEquals("OBSERVED", w.get(1).get("trust"));
            assertTrue(String.valueOf(((Map<?, ?>) ((List<?>) mind.query(Map.of("q", "model.gguf gpu " + port)).get("hits")).get(0)).get("text")).contains("writing 31.2 t/s"));
        }
        assertTrue(Bench.fitError(c).matches("[+-]\\d+%"));
    }

    @Test public void aRunThatFailsIsSaidAndKeptAsSuch() throws Exception {
        Files.writeString(fake.resolve("die"), "");
        String out = bench(preset("chat"));
        Bench.Measured r = Bench.parse(out);
        assertFalse(r.ok); assertTrue(r.why, r.why.startsWith("FAIL "));
        BuildCard c = Bench.card(preset("chat"), r, 1_300_000_000L, "b7400", "phone", fit(9000), Double.NaN);
        assertFalse(c.ok); assertEquals(0.0, c.outcome().get("reward")); assertEquals("", Bench.fitError(c));
        assertEquals("SKIP " + port + " embedding", bench(preset("embedding")).trim());
    }

    @Test public void readsOnlyWhatTheScriptPrints() {
        assertFalse(Bench.parse("").ok); assertFalse(Bench.parse("RESULT 8080 pp=0 tg=0 anon=1 file=1 temp=-").ok);
        assertTrue(Bench.parse("NOTE x\nRESULT 8080 pp=1.5 tg=2 anon=3 file=4").ok);
        assertTrue("an older script's temp= is read past", Bench.parse("RESULT 8080 pp=1.5 tg=2 anon=3 file=4 temp=44").ok);
    }
}
