package meridian.engine.startport;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import meridian.engine.portpreset.Preset;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** script/start.sh run for real in sh, against a stand-in llama-server (src/test/resources), and the presets it reads. */
public final class StartPortTest {
    Path home, ports, fake; int port;

    @Before public void setUp() throws Exception {
        assumeTrue("needs python3, curl, pgrep, setsid", new File("/usr/bin/python3").canExecute() && new File("/usr/bin/curl").canExecute() && new File("/usr/bin/pgrep").canExecute() && new File("/usr/bin/setsid").canExecute());
        home = Files.createTempDirectory("porthome"); ports = Files.createDirectories(home.resolve(".meridian/ports")); fake = Files.createDirectories(home.resolve("fake"));
        port = 20000 + (int) (Math.random() * 20000);
        model("model.gguf"); build(port);
    }
    @After public void tearDown() throws Exception {
        Path pids = fake.resolve("pids");
        if (Files.exists(pids)) for (String l : Files.readAllLines(pids)) if (!l.isBlank()) ProcessHandle.of(Long.parseLong(l.trim())).ifPresent(ProcessHandle::destroyForcibly);
    }
    void model(String name) throws Exception { Files.writeString(home.resolve(name), "GGUF general.architecture llama"); }
    /** the port's own build: the stand-in in ~/.meridian/ports/PORT/bin */
    void build(int p) throws Exception {
        Path b = Files.createDirectories(ports.resolve(p + "/bin")).resolve("llama-server");
        try (var in = getClass().getResourceAsStream("/fake-llama-server")) { Files.write(b, in.readAllBytes()); }
        b.toFile().setExecutable(true);
    }
    String preset(int p, String model, String args, String build) { return preset(p, model, args, build, "chat"); }
    String preset(int p, String model, String args, String build, String role) {
        return "ROLE='" + role + "'\nPORT='" + p + "'\nBUILD='" + build + "'\nMODEL='" + home.resolve(model) + "'\nCTX='4096'\nTHREADS='2'\nCORES=''\nNGL='99'\nARGS='" + args + "'\nWAIT='20'\n";
    }
    static final class Run { String out; int code; String last() { String[] l = out.trim().split("\n"); return l[l.length - 1]; } }
    Run start(String preset) throws Exception {
        Path f = home.resolve("preset.env"); Files.writeString(f, preset);
        ProcessBuilder b = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), f.toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(60, TimeUnit.SECONDS));
        Run r = new Run(); r.out = out; r.code = p.exitValue(); return r;
    }
    void set(String file, String text) throws Exception { Files.writeString(fake.resolve(file), text); }
    String lastArgs() throws Exception { List<String> a = Files.readAllLines(fake.resolve("args")); return a.get(a.size() - 1); }

    @Test public void aPortStartsFromItsPreset() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1 --jinja -lm mmap --cpu-moe", "gpu"));
        assertEquals(r.out, 0, r.code); assertEquals("READY " + port + " 4096", r.last());
        assertEquals("-m " + home.resolve("model.gguf") + " -c 4096 -t 2 -ngl 99 -np 1 --jinja -lm mmap --cpu-moe --host 127.0.0.1 --port " + port, lastArgs());
        assertTrue(Files.exists(ports.resolve(port + "/server.log")));
    }

    @Test public void theSameModelAlreadyAnsweringIsUpAnotherIsReplaced() throws Exception {
        assertEquals(0, start(preset(port, "model.gguf", "-np 1", "gpu")).code);
        Run r = start(preset(port, "model.gguf", "-np 1", "gpu"));
        assertEquals(r.out, "UP " + port, r.last());
        model("other.gguf");
        r = start(preset(port, "other.gguf", "-np 1", "gpu"));
        assertEquals(r.out, "READY " + port + " 4096", r.last());
        assertTrue(lastArgs().contains("other.gguf"));
        r = start(preset(port, "other.gguf", "-np 1 --jinja", "gpu"));
        assertEquals("the same model with other settings is started again", "READY " + port + " 4096", r.last());
    }


    @Test public void aPortLoadsOnlyItsOwnRuntimeLibraryDirectoryFirst() throws Exception {
        Path lib = Files.createDirectories(ports.resolve(port + "/lib"));
        Files.writeString(lib.resolve("libllama.so"), "test runtime library");
        Run r = start(preset(port, "model.gguf", "-np 1", "gpu"));
        assertEquals(r.out, 0, r.code);
        String env = Files.readString(fake.resolve("env"));
        assertTrue(env, env.startsWith(lib.toString()));
    }

    @Test public void aPortNeverUsesAnotherBuild() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1", "cpu").replace("PORT='" + port + "'", "PORT='" + (port + 1) + "'"));
        assertEquals(r.out, 5, r.code); assertEquals("NOBUILD " + (port + 1), r.last());   // no build in its folder: Termux's or 8080's is not taken
    }


    @Test public void packageBuildStillUsesThePrivatePortCopyNotTermuxPath() throws Exception {
        Path global = Files.createDirectories(home.resolve("global-bin"));
        Path wrong = global.resolve("llama-server");
        Files.writeString(wrong, "#!/bin/sh\necho WRONG_GLOBAL_BINARY >&2\nexit 99\n");
        wrong.toFile().setExecutable(true);
        Path preset = home.resolve("package.env");
        Files.writeString(preset, preset(port, "model.gguf", "-np 1", "package"));
        ProcessBuilder b = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), preset.toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString());
        b.environment().put("PATH", global + ":" + System.getenv("PATH"));
        b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(60, TimeUnit.SECONDS));
        assertEquals(out, 0, p.exitValue());
        assertTrue(out, out.contains("READY " + port));
        assertFalse(out, out.contains("WRONG_GLOBAL_BINARY"));
        assertTrue(lastArgs(), lastArgs().contains("--port " + port));
    }

    @Test public void aRefusedFlagIsAWrongPresetNotSomethingToDrop() throws Exception {
        set("refuse", "--cpu-moe\n");
        Run r = start(preset(port, "model.gguf", "-np 1 --cpu-moe", "gpu"));
        assertEquals(r.out, 4, r.code); assertEquals("BADFLAG --cpu-moe", r.last());
        assertEquals("one start, no second try without the flag", 1, Files.readAllLines(fake.resolve("args")).size());
    }

    @Test public void howItEndsWhenItCannotStart() throws Exception {
        Run r = start(preset(port, "nothing.gguf", "-np 1", "gpu"));
        assertEquals(3, r.code); assertEquals("MISSING " + home.resolve("nothing.gguf"), r.last());
        set("die", "");
        r = start(preset(port, "model.gguf", "-np 1", "gpu"));
        assertEquals(r.out, 1, r.code); assertEquals("FAIL " + port, r.last()); assertTrue(r.out.contains("something went wrong"));
    }

    @Test public void aPresetIsReadNeverRun() throws Exception {
        for (String[] bad : new String[][] { { "ARGS='-np 1'", "ARGS='-np 1; touch " + home + "/owned'" }, { "ARGS='-np 1'", "ARGS='$(touch " + home + "/owned)'" },
                { "CTX='4096'", "CTX='4k'" }, { "BUILD='gpu'", "BUILD='vulkan'" }, { "MODEL='", "MODEL='models/" } }) {
            String p = preset(port, "model.gguf", "-np 1", "gpu").replace(bad[0], bad[1]);
            Run r = start(p);
            assertEquals(bad[1], 4, r.code); assertTrue(r.last(), r.last().startsWith("BADPRESET "));
            assertEquals(bad[1], r.last().substring(10), Preset.read(p).problem());
        }
        assertFalse("nothing in a preset was run", Files.exists(home.resolve("owned")));
    }

    @Test public void anEmbeddingPortIsReadyOnlyWhenItGivesAVector() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1 -b 2048 -ub 2048", "cpu", "embedding"));
        assertEquals(r.out, 0, r.code); assertEquals("READY " + port + " 4096", r.last());
        assertTrue("the role adds its own flag", lastArgs().contains(" -ngl 99 --embedding -np 1 "));
        set("noembed", "");
        r = start(preset(port, "model.gguf", "-np 1 --pooling mean", "cpu", "embedding"));
        assertEquals(r.out, 6, r.code); assertEquals("BADMODEL " + port + " no vector from /v1/embeddings", r.last());
    }

    @Test public void aRerankPortIsReadyOnlyWhenItOrdersATestPairRight() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1", "cpu", "rerank"));
        assertEquals(r.out, 0, r.code); assertEquals("READY " + port + " 4096", r.last());
        set("badrank", "");
        r = start(preset(port, "model.gguf", "-np 1 -b 4096", "cpu", "rerank"));
        assertEquals(r.out, 6, r.code); assertEquals("BADMODEL " + port + " the test pair was not ordered (scores 0.0002 0.0001)", r.last());
        Thread.sleep(500);
        assertFalse("a server that cannot do its job is stopped", new ProcessBuilder("curl", "-s", "-m", "1", "http://127.0.0.1:" + port + "/health").start().getInputStream().readAllBytes().length > 0);
    }

    @Test public void aRolesFlagIsTheRolesNotThePresets() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1 --embedding", "cpu", "rerank"));
        assertEquals(4, r.code); assertEquals("BADPRESET ARGS", r.last());
        assertFalse("nothing was started", Files.exists(fake.resolve("args")));
    }

    @Test public void aMoeIsSeenInItsFileAndMapped() throws Exception {
        Files.writeString(home.resolve("moe.gguf"), "GGUF general.architecture qwen3 blk.0.ffn_up_exps.weight blk.0.ffn_gate_exps.weight");
        Run r = start(preset(port, "moe.gguf", "-np 1 --jinja", "gpu"));
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE a MoE: mapped from its file"));
        assertTrue(lastArgs(), lastArgs().contains(" -ngl 99 -lm mmap --cpu-moe -np 1 --jinja "));
        r = start(preset(port, "moe.gguf", "-np 1 --n-cpu-moe 20", "gpu"));   // the owner placed the experts himself
        assertEquals(r.out, 0, r.code); assertFalse(lastArgs(), lastArgs().contains("--cpu-moe"));
        r = start(preset(port, "moe.gguf", "-np 1", "gpu").replace("NGL='99'", "NGL='0'"));   // on the CPU it is mapped anyway
        assertEquals(r.out, 0, r.code); assertFalse(lastArgs(), lastArgs().contains("--cpu-moe"));
        r = start(preset(port, "model.gguf", "-np 1", "gpu"));   // a dense model: nothing added
        assertFalse(lastArgs(), lastArgs().contains("-lm"));
    }

    @Test public void aBuildThatDoesNotKnowTheArchitectureIsSaidBeforeAnythingStarts() throws Exception {
        Files.writeString(home.resolve("odd.gguf"), "GGUF general.architecture deepseek4");
        Run r = start(preset(port, "odd.gguf", "-np 1", "gpu"));
        assertEquals("ARCH_UNKNOWN deepseek4", r.last()); assertEquals(7, r.code); assertFalse(Files.exists(fake.resolve("args")));
    }

    @Test public void adaptersLoadUnappliedAndOneMissingIsSaid() throws Exception {
        Files.writeString(home.resolve("a.gguf"), "GGUF lora");
        String p = preset(port, "model.gguf", "-np 1", "gpu") + "LORA='" + home.resolve("a.gguf") + "," + home.resolve("gone.gguf") + "'\n";
        Run r = start(p);
        assertTrue(r.out, r.last().startsWith("READY " + port));
        assertTrue(r.out, r.out.contains("LORA_ABSENT " + home.resolve("gone.gguf")));
        assertTrue(r.out, r.out.contains("LORA_IDS [{\"id\":0,\"path\":\"" + home.resolve("a.gguf") + "\""));
        assertTrue(lastArgs(), lastArgs().contains("--lora-init-without-apply --lora " + home.resolve("a.gguf")));
        assertTrue(r.out, r.out.contains("BACKEND gpu") && r.out.contains("MTP 0"));
    }

    @Test public void speculativeDecodingFollowsTheFile() throws Exception {
        Files.writeString(home.resolve("mtp.gguf"), "GGUF general.architecture qwen3 blk.40.nextn.eh_proj.weight");
        Run r = start(preset(port, "mtp.gguf", "-np 1", "gpu") + "SPEC='auto'\n");
        assertTrue(r.out, r.out.contains("SPEC draft-mtp,ngram-simple") && r.out.contains("MTP 1"));
        assertTrue(lastArgs(), lastArgs().contains("--spec-type draft-mtp,ngram-simple --spec-draft-n-max 3"));
        Run n = start(preset(port, "model.gguf", "-np 1", "gpu") + "SPEC='mtp'\n");
        assertTrue(n.out, n.out.contains("NOTE this model file has no MTP head") && n.out.contains("SPEC off"));
    }
}
