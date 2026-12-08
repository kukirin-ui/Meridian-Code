package meridian.engine.starter;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import meridian.engine.composer.Composer;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** The start script run for real in sh, against a stand-in llama-server: every step down of the ladder, and every way out. */
public final class StartShellTest {
    Path home, bin, fake; int port; final List<Process> others = new ArrayList<>();

    @Before public void setUp() throws Exception {
        assumeTrue("needs sh, python3, curl, pgrep, setsid", new File("/usr/bin/python3").canExecute() && new File("/usr/bin/curl").canExecute() && new File("/usr/bin/pgrep").canExecute() && new File("/usr/bin/setsid").canExecute());
        home = Files.createTempDirectory("starthome"); bin = Files.createDirectories(home.resolve("bin")); fake = Files.createDirectories(home.resolve("fake"));
        Path s = bin.resolve("llama-server");
        try (var in = getClass().getResourceAsStream("/fake-llama-server")) { Files.write(s, in.readAllBytes()); }
        s.toFile().setExecutable(true);
        port = 20000 + (int) (Math.random() * 20000);
        model("model.gguf", "llama", false);
    }
    @After public void tearDown() throws Exception {
        for (Process p : others) p.destroyForcibly();
        Path pids = fake.resolve("pids");
        if (Files.exists(pids)) for (String l : Files.readAllLines(pids)) if (!l.isBlank()) ProcessHandle.of(Long.parseLong(l.trim())).ifPresent(ProcessHandle::destroyForcibly);
    }

    void model(String name, String arch, boolean mtp) throws Exception {
        String body = "GGUF\u0003\u0000general.architecture\u0008\u0000" + arch + "\u0000tensors " + (mtp ? "blk.47.nextn.eh_proj.weight " : "") + "blk.0.ffn_up.weight";
        Files.write(home.resolve(name), body.getBytes(StandardCharsets.ISO_8859_1));
    }
    void set(String file, String text) throws Exception { Files.writeString(fake.resolve(file), text); }

    Map<String, Object> tu(Map<String, Object> tune) { return Composer.forModel(tune, null, false); }
    Map<String, Object> m(String file) { Map<String, Object> m = new LinkedHashMap<>(); m.put("file", home.resolve(file).toString()); m.put("meta", null); return m; }

    static final class Run { String out; int code; }
    Run run(Map<String, Object> m, Map<String, Object> tu, Start.Ask a) throws Exception {
        if (a.kill == null) a.kill = Start.killPort(a.port, null);   // never another test's servers
        Path sc = home.resolve("start.sh"); Files.writeString(sc, Start.script(m, tu, a));
        ProcessBuilder b = new ProcessBuilder("sh", sc.toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("PATH", bin + ":" + System.getenv("PATH"));
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue("the start script ended", p.waitFor(60, TimeUnit.SECONDS));
        Run r = new Run(); r.out = out; r.code = p.exitValue(); return r;
    }
    Start.Ask ask() { Start.Ask a = new Start.Ask(); a.port = port; a.log = home.resolve("server.log").toString(); return a; }
    static Map<String, Object> t(String... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put(kv[i], kv[i + 1]); return o; }

    @Test public void aModelStartsAndSaysWhatRuns() throws Exception {
        Run r = run(m("model.gguf"), tu(t("ctx", "4096")), ask());
        assertEquals(r.out, 0, r.code);
        assertTrue(r.out, r.out.contains("READY\n") && r.out.contains("BACKEND gpu\n") && r.out.contains("SPEC ngram-simple\n") && r.out.contains("MTP 0\n") && r.out.contains("NCTX 4096\n"));
        assertTrue(r.out, r.out.contains("VKINFO matrix cores: none"));
        String args = Files.readString(fake.resolve("args"));
        assertTrue(args, args.contains("-ngl 99 -t 2 -c 4096 --jinja -rea off -np 1 --spec-type ngram-simple") && args.trim().endsWith("--port " + port));
    }

    @Test public void theFileCanStopItFirst() throws Exception {
        Run r = run(m("nothing.gguf"), tu(t()), ask());
        assertEquals(3, r.code); assertTrue(r.out, r.out.startsWith("MISSING "));
        model("mamba.gguf", "mamba9", false);
        r = run(m("mamba.gguf"), tu(t()), ask());
        assertEquals(4, r.code); assertTrue(r.out, r.out.startsWith("ARCH_UNKNOWN mamba9 "));
    }

    @Test public void anMtpHeadIsUsed() throws Exception {
        model("mtp.gguf", "qwen3", true);
        Run r = run(m("mtp.gguf"), tu(t("spec", "mtp")), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("SPEC draft-mtp\n") && r.out.contains("MTP 1\n"));
        assertTrue(Files.readString(fake.resolve("args")).contains("--spec-type draft-mtp --spec-draft-n-max 3"));
    }

    @Test public void eachRefusedThingStepsDownAlone() throws Exception {
        set("refuse", "--spec-type\n");
        Run r = run(m("model.gguf"), tu(t()), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE speculative decoding did not start") && r.out.contains("SPEC off\n"));
        set("refuse", "-rea\n");
        r = run(m("model.gguf"), tu(t()), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE this llama-server does not know -rea; thinking set with --reasoning-budget 0"));
        set("refuse", "-lm\n");
        r = run(m("model.gguf"), tu(t("mlock", "on")), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE this llama-server is older than --load-mode; used --mlock"));
        set("refuse", "--cache-ram\n");
        r = run(m("model.gguf"), tu(t()), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE this llama-server does not know the cache or disk options"));
        set("refuse", "--poll\n");
        r = run(m("model.gguf"), tu(t("poll", "50", "prio", "2")), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE this llama-server does not know --poll; started without it (the other options stay)"));
        List<String> a = Files.readAllLines(fake.resolve("args")); String last = a.get(a.size() - 1);
        assertTrue(last, last.contains("--prio 2") && !last.contains("--poll"));
    }

    @Test public void adaptersGoBeforeTheModelIsGivenUp() throws Exception {
        Files.writeString(home.resolve("a.lora.gguf"), "x"); set("badlora", "");
        Start.Ask a = ask(); a.adapters.add(home.resolve("a.lora.gguf").toString()); a.adapters.add(home.resolve("gone.lora.gguf").toString());
        Run r = run(m("model.gguf"), tu(t()), a);
        assertEquals(r.out, 0, r.code);
        assertTrue(r.out, r.out.contains("LORA_ABSENT " + home.resolve("gone.lora.gguf")) && r.out.contains("NOTE the adapters did not load"));
    }

    @Test public void flashAttentionAndAutoGpu() throws Exception {
        set("needfa", "");
        Run r = run(m("model.gguf"), tu(t("ctk", "q8_0", "fa", "off")), ask());
        assertEquals(r.out, 0, r.code);   // a quantized cache turns flash attention on by itself, so the server never asks
        set("nogpu", "");
        r = run(m("model.gguf"), tu(t("backend", "auto")), ask());
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE GPU did not start this model; using CPU") && r.out.contains("BACKEND cpu\n"));
        r = run(m("model.gguf"), tu(t("backend", "gpu")), ask());
        assertEquals(r.out, 1, r.code); assertTrue(r.out, r.out.contains("FAIL\n") && r.out.contains("device lost"));
    }

    @Test public void aServerThatDiesEndsInFail() throws Exception {
        set("die", "");
        long t0 = System.currentTimeMillis();
        Run r = run(m("model.gguf"), tu(t()), ask());
        assertEquals(r.out, 1, r.code); assertTrue(r.out, r.out.contains("FAIL\nsomething went wrong"));
        assertTrue("does not wait out the 170 s", System.currentTimeMillis() - t0 < 30_000);
    }

    @Test public void loadingTheMainPortKeepsTheOwnersOtherPorts() throws Exception {
        Run other = run(m("model.gguf"), tu(t()), askOn(port + 1));
        assertEquals(other.out, 0, other.code);
        Start.Ask a = ask(); a.kill = ""; a.keep.add(port + 1); a.port = port;   // killMain: every llama-server but the kept ports
        Run r = run(m("model.gguf"), tu(t()), a);
        assertEquals(r.out, 0, r.code);
        Process p = new ProcessBuilder("curl", "-s", "-m", "2", "http://127.0.0.1:" + (port + 1) + "/health").start();
        assertEquals("the kept port still answers", "{\"status\":\"ok\"}", new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
    }
    Start.Ask askOn(int p) { Start.Ask a = ask(); a.port = p; a.log = home.resolve("other.log").toString(); return a; }
}
