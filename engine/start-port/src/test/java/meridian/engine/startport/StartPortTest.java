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
import meridian.kernel.testtools.Programs;

/** script/start.sh run for real in sh, against a stand-in llama-server (src/test/resources), and the presets it reads. */
public final class StartPortTest {
    Path home, ports, fake; int port;

    @Before public void setUp() throws Exception {
        assumeTrue("needs python3, curl, pgrep, setsid", Programs.has("python3", "curl", "pgrep", "setsid"));
        home = Files.createTempDirectory("porthome"); ports = Files.createDirectories(home.resolve(".meridian/ports")); fake = Files.createDirectories(home.resolve("fake"));
        port = 20000 + (int) (Math.random() * 20000);
        model("model.gguf"); build(port);
    }
    @After public void tearDown() throws Exception {
        if (fake == null) return;   /* setUp skipped the test before it made anything */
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
    final java.util.Map<String, String> more = new java.util.HashMap<>();
    static final class Run { String out; int code; String last() { String[] l = out.trim().split("\n"); return l[l.length - 1]; } }
    Run start(String preset) throws Exception {
        Path f = home.resolve("preset.env"); Files.writeString(f, preset);
        ProcessBuilder b = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), f.toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        b.environment().putAll(more);
        Process p = Programs.quiet(b, home).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(60, TimeUnit.SECONDS));
        Run r = new Run(); r.out = out; r.code = p.exitValue(); return r;
    }
    void set(String file, String text) throws Exception { Files.writeString(fake.resolve(file), text); }
    String lastArgs() throws Exception { List<String> a = Files.readAllLines(fake.resolve("args")); return a.get(a.size() - 1); }

    /** a LiteRT-LM port's own build as setup installs it: the launcher bin/litert-server and the runtime in lib/python
     *  (here the stand-in litert_lm of src/test/resources/fake-litert); the server is the real script/litert-server.py */
    void litertBuild(int p) throws Exception {
        Path d = ports.resolve(String.valueOf(p));
        Path pkg = Files.createDirectories(d.resolve("lib/python/litert_lm"));
        try (var in = getClass().getResourceAsStream("/fake-litert/litert_lm/__init__.py")) { Files.write(pkg.resolve("__init__.py"), in.readAllBytes()); }
        Path b = Files.createDirectories(d.resolve("bin")).resolve("litert-server");
        Files.writeString(b, "#!/bin/sh\nD=$(cd \"$(dirname \"$0\")/..\" && pwd)\nE=\"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}\"\n"
            + "PYTHONPATH=\"$D/lib/python${PYTHONPATH:+:$PYTHONPATH}\" exec python3 \"$E/start-port/script/litert-server.py\" \"$@\" & echo $! >> " + fake.resolve("pids") + "; wait\n");
        b.toFile().setExecutable(true);
    }
    String litertPreset(int p, String model, String args) {
        return "ROLE='chat'\nPORT='" + p + "'\nBUILD='litert'\nMODEL='" + home.resolve(model) + "'\nCTX='2048'\nTHREADS='2'\nCORES=''\nNGL='0'\nARGS='" + args + "'\nWAIT='20'\nLORA=''\nSPEC=''\n";
    }
    static String http(String method, String url, String body) throws Exception {
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        c.setRequestMethod(method); c.setConnectTimeout(3000); c.setReadTimeout(10000);
        if (body != null) { c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8)); }
        return new String((c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream()).readAllBytes(), StandardCharsets.UTF_8);
    }

    /** what the server costs is written while it works, by its holder, and stands still when it rests */
    @Test public void theServerTellsWhatItCosts() throws Exception {
        assumeTrue(Files.isReadable(Paths.get("/proc/self/io"))); Files.writeString(home.resolve("m.gguf"), "GGUF");
        Run r = start(preset(port, "m.gguf", "", "gpu")); assertEquals(r.out, 0, r.code);
        assertTrue(lastArgs(), lastArgs().contains("--path " + ports.resolve(port + "/www")));
        Path f = ports.resolve(port + "/www/numbers.json"); String n = "";
        for (int i = 0; i < 60 && !n.matches("(?s)\\{\"work\":[1-9].*\\}\\s*"); i++) { for (int k = 0; k < 40; k++) http("GET", "http://127.0.0.1:" + port + "/health", null); Thread.sleep(100); n = Files.exists(f) ? Files.readString(f) : ""; }
        assertTrue(n, n.matches("\\{\"work\":[1-9]\\d*,\"read\":\\d+,\"own\":[1-9]\\d*,\"held\":[1-9]\\d*,\"mhz\":\\d+,\"allowed\":\\d+,\"most\":\\d+\\}\\s*"));
    }

    @Test public void aLitertPortRunsALitertlmModelOnTheBackendThatLoadsIt() throws Exception {
        Files.writeString(home.resolve("q.litertlm"), "LITERTLM"); litertBuild(port);
        Files.createDirectories(ports.resolve(port + "/dispatch")); Files.writeString(ports.resolve(port + "/dispatch/libLiteRtDispatch_Qualcomm.so"), "so");
        Path log = fake.resolve("litert.log");
        ProcessBuilder pb = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), home.resolve("p.env").toString()).redirectErrorStream(true);
        Files.writeString(home.resolve("p.env"), litertPreset(port, "q.litertlm", "--backends auto"));
        pb.environment().put("HOME", home.toString()); pb.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        pb.environment().put("FAKE_LOG", log.toString()); pb.environment().put("FAKE_FAIL", "npu");
        Process pr = Programs.quiet(pb, home).start(); String out = new String(pr.getInputStream().readAllBytes(), StandardCharsets.UTF_8); assertTrue(pr.waitFor(60, TimeUnit.SECONDS));
        String[] lines = out.trim().split("\n");
        assertEquals(out, 0, pr.exitValue()); assertEquals(out, "READY " + port + " 2048", lines[lines.length - 1]);
        assertTrue("the NPU refused, the GPU loaded it: " + out, out.contains("BACKEND gpu"));
        String srv = Files.readString(ports.resolve(port + "/server.log"));
        assertTrue(srv, srv.contains("NOBACKEND npu") && srv.contains("BACKEND gpu"));
        String models = http("GET", "http://127.0.0.1:" + port + "/v1/models", null);
        assertTrue(models, models.contains("q.litertlm") && models.contains("\"gpu\""));
        String chat = http("POST", "http://127.0.0.1:" + port + "/v1/chat/completions",
            "{\"model\":\"anything\",\"temperature\":0.2,\"max_tokens\":64,\"messages\":[{\"role\":\"system\",\"content\":\"Be brief.\"},{\"role\":\"user\",\"content\":\"Hi\"},{\"role\":\"assistant\",\"content\":\"Hello\"},{\"role\":\"user\",\"content\":[{\"type\":\"text\",\"text\":\"Capital of France?\"}]}]}");
        assertTrue(chat, chat.contains("\"Paris is the capital.\"") && chat.contains("\"chat.completion\"") && chat.contains("completion_tokens"));
        String stream = http("POST", "http://127.0.0.1:" + port + "/v1/chat/completions", "{\"stream\":true,\"messages\":[{\"role\":\"user\",\"content\":\"Capital?\"}]}");
        assertTrue(stream, stream.contains("\"role\": \"assistant\"") && stream.contains("\"content\": \"Paris \"") && stream.contains("\"finish_reason\": \"stop\"") && stream.trim().endsWith("data: [DONE]"));
        String rec = Files.readString(log);
        assertTrue(rec, rec.contains("\"ctx\": 2048") && rec.contains("\"system\": \"Be brief.\"") && rec.contains("\"max\": 64") && rec.contains("\"temperature\": 0.2"));
        assertTrue("the earlier turns are the context, the last user turn is sent: " + rec, rec.contains("\"context\": [{\"role\": \"user\", \"content\": [{\"type\": \"text\", \"text\": \"Hi\"}]}, {\"role\": \"assistant\""));
        String bad = http("POST", "http://127.0.0.1:" + port + "/v1/chat/completions", "{\"messages\":[{\"role\":\"assistant\",\"content\":\"x\"}]}");
        assertTrue(bad, bad.contains("invalid_request_error"));
        // the same preset again is UP (found by its own name, litert-server); another backend order is a new start
        Files.writeString(home.resolve("p.env"), litertPreset(port, "q.litertlm", "--backends auto"));
        Process again = Programs.quiet(pb, home).start(); String o2 = new String(again.getInputStream().readAllBytes(), StandardCharsets.UTF_8); again.waitFor(60, TimeUnit.SECONDS);
        assertEquals(o2, "UP " + port, o2.trim().substring(o2.trim().lastIndexOf('\n') + 1));
        Files.writeString(home.resolve("p.env"), litertPreset(port, "q.litertlm", "--backends cpu"));
        Process third = Programs.quiet(pb, home).start(); String o3 = new String(third.getInputStream().readAllBytes(), StandardCharsets.UTF_8); third.waitFor(60, TimeUnit.SECONDS);
        assertTrue(o3, o3.contains("BACKEND cpu") && o3.trim().endsWith("READY " + port + " 2048"));
    }

    @Test public void aLitertPortWithoutItsRuntimeOrWithNoBackendDoesNotStart() throws Exception {
        Files.writeString(home.resolve("q.litertlm"), "LITERTLM");
        Run r = start(litertPreset(port, "q.litertlm", "--backends gpu"));
        assertEquals(r.out, "NOBUILD " + port, r.last()); assertEquals(5, r.code);
        litertBuild(port);
        Path f = home.resolve("preset.env"); Files.writeString(f, litertPreset(port, "q.litertlm", "--backends npu,gpu"));
        ProcessBuilder b = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), f.toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString()); b.environment().put("FAKE_FAIL", "gpu");
        Process p = Programs.quiet(b, home).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); assertTrue(p.waitFor(60, TimeUnit.SECONDS));
        assertTrue("no dispatch library: the NPU is not tried; the GPU refused; nothing else was asked for: " + out, out.contains("NOBACKEND npu no dispatch library") && out.contains("NOBACKEND gpu") && out.contains("FAILED no backend loaded the model"));
        assertEquals(out, 1, p.exitValue());
        assertEquals("a .gguf is not a LiteRT-LM model", "BADPRESET MODEL", start(litertPreset(port, "model.gguf", "--backends gpu")).last());
    }

    @Test public void aPortStartsFromItsPreset() throws Exception {
        Run r = start(preset(port, "model.gguf", "-np 1 --jinja -lm mmap --cpu-moe", "gpu"));
        assertEquals(r.out, 0, r.code); assertEquals("READY " + port + " 4096", r.last());
        assertEquals("-m " + home.resolve("model.gguf") + " -c 4096 -t 2 -ngl 99 --cache-ram 2048 -np 1 --jinja -lm mmap --cpu-moe --path " + ports.resolve(port + "/www") + " --host 127.0.0.1 --port " + port, lastArgs());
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

    /** Tweaks › Drivers writes ~/.meridian/env and vk_icd for all ports; until 28 December 2026 no port read them */
    @Test public void theSwitchesForAllPortsReachTheServerAndThePortsOwnWin() throws Exception {
        model("a.gguf"); build(port);
        Files.createDirectories(home.resolve(".meridian")); Files.writeString(home.resolve(".meridian/env"), "export GGML_VK_DISABLE_F16=1\nexport GGML_MOE_PREFETCH=1\n");
        Files.writeString(home.resolve(".meridian/vk_icd"), "/data/radv.json\n"); Files.writeString(ports.resolve(port + "/env"), "export GGML_MOE_PREFETCH=0\n");
        Run r = start(preset(port, "a.gguf", "", "gpu")); assertEquals(r.out, 0, r.code);
        List<String> pids = Files.readAllLines(fake.resolve("pids")); String env = Files.readString(Paths.get("/proc/" + pids.get(pids.size() - 1).trim() + "/environ"));
        assertTrue(env, env.contains("GGML_VK_DISABLE_F16=1\0") && env.contains("VK_ICD_FILENAMES=/data/radv.json\0") && env.contains("GGML_MOE_PREFETCH=0\0"));
    }

    /** ik_llama.cpp (port 8080) has other names: what it does not know is left out or translated, the rest stays word for word */
    @Test public void theEngineForLargeMixturesIsToldInItsOwnWords() throws Exception {
        build(port); Path b = ports.resolve(port + "/bin/llama-server"); String was = preset(port, "model.gguf", "-np 1 --jinja -lm mmap --poll 100 --no-repack --prio 2 -fit off --cache-ram 256 -rea off", "moe");
        Run r = start(was); assertEquals(r.out, 0, r.code); assertTrue("llama.cpp gets every word: " + lastArgs(), lastArgs().contains("-lm mmap --poll 100 --no-repack --prio 2 -fit off"));
        Files.writeString(b, Files.readString(b) + "\n# --prefetch-experts\n");
        r = start(was.replace("CTX='4096'", "CTX='2048'")); assertEquals(r.out, 0, r.code); String a = lastArgs();
        for (String no : new String[] { "-lm", "mmap", "--poll", "--no-repack", "--prio", "-fit" }) assertFalse(no + " in " + a, (" " + a + " ").contains(" " + no + " "));
        assertTrue(a, a.contains("-np 1 --jinja --cache-ram 256 -rea off --path " + ports.resolve(port + "/www") + " --host 127.0.0.1 --port " + port));
        r = start(was.replace("-lm mmap", "-lm mlock")); assertEquals(r.out, 0, r.code); assertTrue(lastArgs(), lastArgs().contains("--mlock --no-mmap"));
        r = start(was.replace("CTX='4096'", "CTX='2048'")); r = start(was.replace("CTX='4096'", "CTX='2048'")); assertEquals("the same preset again is the same server", "UP " + port, r.last());
    }

    /** our own engine for large mixtures: what is free now, less what the phone needs, and only for a model far larger than the memory */
    @Test public void theExpertsOfALargeMixtureGetTheMemoryThatIsFree() throws Exception {
        build(port); Path b = ports.resolve(port + "/bin/llama-server"); Files.writeString(b, Files.readString(b) + "\n# --prefetch-experts --expert-cache\n");
        String was = preset(port, "large.gguf", "-np 1 --jinja", "moe").replaceAll("NGL='[^']*'", "NGL='0'"); Path model = Paths.get(was.replaceAll("(?s).*MODEL='([^']*)'.*", "$1"));
        Files.writeString(model, "GGUF blk.0.ffn_gate_exps.weight"); try (java.io.RandomAccessFile f = new java.io.RandomAccessFile(model.toFile(), "rw")) { f.setLength(12L << 30); }
        Path mem = home.resolve("meminfo"); more.put("MERIDIAN_MEMINFO", mem.toString());
        Files.writeString(mem, "MemTotal: 11534336 kB\nMemAvailable: 6144000 kB\n");
        Run r = start(was); assertEquals(r.out, 0, r.code); assertTrue(lastArgs(), lastArgs().endsWith("--port " + port + " --expert-cache 4300")); assertTrue(r.out, r.out.contains("get 4300 MB of memory"));
        Files.writeString(mem, "MemTotal: 11534336 kB\nMemAvailable: 5144000 kB\n");
        assertEquals("less is free now, but it is the same server", "UP " + port, start(was).last());
        r = start(was.replace("--jinja", "--jinja --expert-cache 0")); assertEquals(r.out, 0, r.code); assertTrue("the owner's own word wins: " + lastArgs(), lastArgs().endsWith("--port " + port) && lastArgs().contains("--expert-cache 0"));
        Files.writeString(mem, "MemTotal: 11534336 kB\nMemAvailable: 3000000 kB\n");
        r = start(was); assertEquals(r.out, 0, r.code); assertFalse("too little is free: " + lastArgs(), lastArgs().contains("--expert-cache"));
        try (java.io.RandomAccessFile f = new java.io.RandomAccessFile(model.toFile(), "rw")) { f.setLength(8L << 30); }
        Files.writeString(mem, "MemTotal: 11534336 kB\nMemAvailable: 9344000 kB\n");
        r = start(was.replace("CTX='4096'", "CTX='1024'")); assertEquals(r.out, 0, r.code); assertFalse("all of it fits in what is free: " + lastArgs(), lastArgs().contains("--expert-cache"));
        Files.writeString(mem, "MemTotal: 11534336 kB\nMemAvailable: 4000000 kB\n");
        r = start(was); assertEquals(r.out, 0, r.code); assertTrue("little is free: " + lastArgs(), lastArgs().endsWith(" --expert-cache 2206"));
        Files.writeString(mem, "MemTotal: 24534336 kB\nMemAvailable: 20000000 kB\n");
        r = start(was.replace("CTX='4096'", "CTX='2048'")); assertEquals(r.out, 0, r.code); assertFalse("it fits as it is: " + lastArgs(), lastArgs().contains("--expert-cache"));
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
        Process p = Programs.quiet(b, home).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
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

    /** what a file is made of is remembered, and read again when the file behind the name (a link, too) is another one */
    @Test public void aModelsFactsAreReadOncePerFile() throws Exception {
        Path real = Files.writeString(home.resolve("real.gguf"), "GGUF general.architecture qwen3 blk.0.ffn_up_exps.weight");
        Files.createSymbolicLink(home.resolve("linked.gguf"), real);
        assertTrue(start(preset(port, "linked.gguf", "-np 1 --jinja", "gpu")).out.contains("NOTE a MoE"));
        Path kept = home.resolve(".meridian/cache/model-facts");
        try (var l = Files.list(kept)) { assertEquals(java.util.List.of("linked.gguf." + Files.size(real) + "." + Files.getLastModifiedTime(real).toMillis() / 1000), l.map(x -> x.getFileName().toString()).collect(java.util.stream.Collectors.toList())); }
        Files.writeString(real, "GGUF general.architecture qwen3 blk.0.ffn_up.weight and longer than before");
        Run r = start(preset(port, "linked.gguf", "-np 1", "gpu"));
        assertEquals(r.out, 0, r.code); assertFalse("another file now: no mixture of experts", r.out.contains("NOTE a MoE"));
        try (var l = Files.list(kept)) { assertEquals("the old line is gone", 1, l.count()); }
    }

    /* Android keeps the fastest core for what is on the screen: four threads on three cores were the MiniCPM's quarter speed */
    @Test public void neverMoreThreadsThanCores() throws Exception {
        assumeTrue(Programs.has("taskset"));
        String p = preset(port, "model.gguf", "-np 1", "gpu").replace("THREADS='2'", "THREADS='4'").replace("CORES=''", "CORES='0'");
        Run r = start(p);
        assertEquals(r.out, 0, r.code); assertTrue(lastArgs(), lastArgs().contains(" -t 1 ")); assertTrue(r.out, r.out.contains("1 threads instead of 4"));
        int n = Files.readAllLines(fake.resolve("args")).size();
        r = start(p); assertEquals("UP " + port, r.last());
        assertEquals("the same preset is up: not started again because of its threads", n, Files.readAllLines(fake.resolve("args")).size());
    }

    @Test public void aMoeIsSeenInItsFileAndMapped() throws Exception {
        Files.writeString(home.resolve("moe.gguf"), "GGUF general.architecture qwen3 blk.0.ffn_up_exps.weight blk.0.ffn_gate_exps.weight");
        Run r = start(preset(port, "moe.gguf", "-np 1 --jinja", "gpu"));
        assertEquals(r.out, 0, r.code); assertTrue(r.out, r.out.contains("NOTE a MoE: mapped from its file"));
        assertTrue(lastArgs(), lastArgs().contains(" -ngl 99 -lm mmap --cpu-moe --no-warmup --cache-ram 256 -np 1 --jinja "));
        /* an engine which can copy the experts into another form in memory (all 8.5 GB of a MiniCPM: every app was closed) is told not to */
        Path exe = home.resolve(".meridian/ports/" + port + "/bin/llama-server"); byte[] plain = Files.readAllBytes(exe);
        Files.write(exe, "\n# --no-repack --no-op-offload\n".getBytes(StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.APPEND);
        r = start(preset(port, "moe.gguf", "-np 1", "gpu")); assertTrue(lastArgs(), lastArgs().contains(" --cpu-moe --no-repack --no-warmup "));
        r = start(preset(port, "moe.gguf", "-np 1 ", "cpu").replace("NGL='99'", "NGL='0'")); assertTrue(lastArgs(), lastArgs().contains(" -ngl 0 -lm mmap --cpu-moe --no-repack --no-op-offload --no-warmup "));
        Files.write(exe, plain);
        r = start(preset(port, "moe.gguf", "-np 1 --n-cpu-moe 20", "gpu"));   // the owner placed the experts himself
        assertEquals(r.out, 0, r.code); assertFalse(lastArgs(), lastArgs().contains("--cpu-moe"));
        r = start(preset(port, "moe.gguf", "-np 1", "gpu").replace("NGL='99'", "NGL='0'"));   // on the CPU too, or an engine without a graphics part copies it all
        assertEquals(r.out, 0, r.code); assertTrue(lastArgs(), lastArgs().contains(" -ngl 0 -lm mmap --cpu-moe --no-warmup "));
        r = start(preset(port, "model.gguf", "-np 1", "gpu"));   // a dense model: nothing added
        assertFalse(lastArgs(), lastArgs().contains("-lm"));
    }

    /** llama-server's own default for the prompt cache is 8192 MiB (tools/server/README.md): never left to it on a phone */
    @Test public void thePromptCacheHasAPhoneSizeUnlessTheOwnerSetsIt() throws Exception {
        start(preset(port, "model.gguf", "-np 1", "gpu")); assertTrue(lastArgs(), lastArgs().contains(" --cache-ram 2048 "));
        start(preset(port, "model.gguf", "-np 1 --cache-ram 512", "gpu")); assertTrue(lastArgs(), lastArgs().contains(" --cache-ram 512 ") && !lastArgs().contains("2048"));
        start(preset(port, "model.gguf", "-np 1", "gpu", "embedding")); assertFalse(lastArgs(), lastArgs().contains("--cache-ram"));
    }

    @Test public void sameOnlyAsksAndChangesNothing() throws Exception {
        start(preset(port, "model.gguf", "-np 1", "gpu")); int starts = Files.readAllLines(fake.resolve("args")).size();
        for (String[] c : new String[][] { { "-np 1", "UP " + port }, { "-np 2", "OTHER " + port } }) {
            Path f = home.resolve("ask.env"); Files.writeString(f, preset(port, "model.gguf", c[0], "gpu"));
            ProcessBuilder b = new ProcessBuilder("sh", Paths.get("script/start.sh").toAbsolutePath().toString(), f.toString(), "same").redirectErrorStream(true);
            b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
            Process p = Programs.quiet(b, home).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); assertTrue(p.waitFor(20, TimeUnit.SECONDS));
            assertTrue(out, out.trim().endsWith(c[1]));
        }
        assertEquals("nothing was started", starts, Files.readAllLines(fake.resolve("args")).size());
        assertTrue(http("GET", "http://127.0.0.1:" + port + "/health", null).contains("ok"));
    }

    @Test public void chatsOnDiskHaveTheirFolderAndTheOwnersSize() throws Exception {
        Path d = home.resolve(".meridian/slots"); String args = "-np 1 --slot-save-path " + d;
        assertEquals("READY " + port + " 4096", start(preset(port, "model.gguf", args, "gpu")).last()); assertTrue(Files.isDirectory(d));
        Files.writeString(d.resolve("cap"), "2\n"); byte[] mb = new byte[1 << 20];
        for (int i = 0; i < 4; i++) { Path f = d.resolve("c" + i + ".bin"); Files.write(f, mb); f.toFile().setLastModified(1_700_000_000_000L + i * 60_000L); }
        start(preset(port, "model.gguf", args + " -n 5", "gpu"));
        assertFalse("the oldest go", Files.exists(d.resolve("c0.bin")) || Files.exists(d.resolve("c1.bin")));
        assertTrue("the newest stay", Files.exists(d.resolve("c2.bin")) && Files.exists(d.resolve("c3.bin")));
        // its oldest files are deleted: only a folder of Meridian's own is taken
        for (String bad : new String[] { home.resolve("photos").toString(), home.resolve(".meridian") + "/../photos" })
            assertEquals("BADPRESET ARGS", start(preset(port, "model.gguf", "-np 1 --slot-save-path " + bad, "gpu")).last());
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
        assertTrue(r.out, r.out.contains("SPEC draft-mtp") && r.out.contains("MTP 1"));
        assertTrue(lastArgs(), lastArgs().contains("--spec-type draft-mtp --spec-draft-n-max 3"));
        Run n = start(preset(port, "model.gguf", "-np 1", "gpu") + "SPEC='mtp'\n");
        assertTrue(n.out, n.out.contains("NOTE this model file has no MTP head") && n.out.contains("SPEC off"));
    }
}
