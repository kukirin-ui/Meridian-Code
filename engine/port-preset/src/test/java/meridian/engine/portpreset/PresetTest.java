package meridian.engine.portpreset;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Random;
import org.junit.Test;

/** The preset format: the shipped presets, check.sh and Preset.java agreeing, and set.sh changing one key safely. */
public final class PresetTest {
    static String[] sh(String... a) throws Exception {
        Process p = new ProcessBuilder(a).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        p.waitFor(); String[] l = out.split("\n"); return new String[] { l[l.length - 1], String.valueOf(p.exitValue()) };
    }
    static String script(String n) { return Paths.get("script/" + n).toAbsolutePath().toString(); }

    static Path presetWithRole(String role) throws Exception {
        try (DirectoryStream<Path> s = Files.newDirectoryStream(Paths.get("../../ports"))) {
            for (Path d : s) {
                Path f = d.resolve("conf/preset.env");
                if (!Files.isRegularFile(f)) continue;
                Preset x = Preset.read(Files.readString(f));
                if (role.equals(x.role())) return f;
            }
        }
        throw new AssertionError("no preset for " + role);
    }

    @Test public void theShippedPresetsAreValidOnePerPort() throws Exception {
        int n = 0; boolean embed = false, rerank = false;
        try (DirectoryStream<Path> s = Files.newDirectoryStream(Paths.get("../../ports"))) {
            for (Path d : s) {
                if (!d.getFileName().toString().matches("\\d+")) continue;
                Path f = d.resolve("conf/preset.env");
                if (!Files.isRegularFile(f)) continue;
                int p = Integer.parseInt(d.getFileName().toString());
                Preset x = Preset.read(Files.readString(f));
                assertNull(p + "", x.problem()); assertEquals(p, x.port());
                assertEquals("OK " + p + " " + x.role(), sh("sh", script("check.sh"), f.toString())[0]);
                assertEquals(Preset.read(x.text()).values, x.values);
                if ("embedding".equals(x.role())) embed = true;
                if ("rerank".equals(x.role())) rerank = true;
                n++;
            }
        }
        assertTrue(n >= 6); assertTrue(embed); assertTrue(rerank);
    }

    /** any model for any role: a preset names no model-specific flag, and a role's own flag is not the owner's to set */
    @Test public void anyModelForAnyRole() throws Exception {
        for (String role : new String[] { "chat", "embedding", "rerank" })
            for (String model : new String[] { "/m/bge-m3.gguf", "/m/nomic-embed-text-v1.5.Q8_0.gguf", "/m/jina-reranker-v2.gguf", "/m/whatever-I-like.gguf" }) {
                Preset p = Preset.read(Files.readString(presetWithRole("rerank"))).with("ROLE", role).with("MODEL", model);
                assertNull(role + " " + model, p.problem());
                assertEquals("ARGS", p.with("ARGS", "-np 1 --reranking").problem());
            }
    }

    /** 1,000 presets with one or two values changed: the script and the Java name the same problem, or none */
    @Test public void theScriptAndTheJavaAgree() throws Exception {
        String base = Files.readString(presetWithRole("rerank"));
        String[][] vals = { { "ROLE", "chat", "embedding", "rerank", "vision", "" }, { "PORT", "8070", "80", "1024", "1025", "65535", "65536", "008070", "x", "" },
            { "BUILD", "cpu", "gpu", "package", "vulkan" }, { "MODEL", "/m.gguf", "m.gguf", "" }, { "CTX", "2048", "2k", "" }, { "THREADS", "2", "-1" },
            { "CORES", "0-5", "", "0,1", "a" }, { "NGL", "0", "99", "x" }, { "WAIT", "60", "" },
            { "ARGS", "-np 1 -b 2048", "--embedding", "--pooling last", "--reranking", "-np 1 --rerank", "--embeddings -np 1", "-np 1; ls", "-np 1 $(x)", "", "-ot blk\\.(1[0-9])\\.ffn_.*_exps=CPU", "-ot blk.(1[0-9]).ffn_.*_exps=CPU", "--chat-template-kwargs {\"enable_thinking\":false}", "-np 1 | ls", "-np 1 `id`", "a&b", "x>y" },
            { "SPEC", "", "off", "auto", "mtp", "ngram", "draft", "on" },
            { "LORA", "", "/a.gguf", "/a.gguf,/b.gguf", "a.gguf", "/a.bin", "/a.gguf,", ",/a.gguf", "/a.gguf,,/b.gguf", "/a.gguf;rm", "/x y.gguf" } };
        Random r = new Random(7); Path f = Files.createTempFile("preset", ".env");
        for (int i = 0; i < 1000; i++) {
            Preset p = Preset.read(base);
            for (int n = 0; n < 1 + r.nextInt(2); n++) { String[] v = vals[r.nextInt(vals.length)]; p = p.with(v[0], v[1 + r.nextInt(v.length - 1)]); }
            Files.writeString(f, p.text());
            String got = sh("sh", script("check.sh"), f.toString())[0], want = p.problem() == null ? "OK " + p.get("PORT") + " " + p.role() : "BADPRESET " + p.problem();
            assertEquals(p.text(), want, got);
        }
    }

    /** a LiteRT-LM port: a chat model in a .litertlm file, no adapters or speculative decoding, ARGS only --backends;
     *  500 changed presets, the script and the Java name the same problem */
    @Test public void aLitertPresetIsAChatModelInALitertlmFileWithItsBackends() throws Exception {
        Preset ok = Preset.read(Files.readString(presetWithRole("chat"))).with("BUILD", "litert").with("MODEL", "/m/Qwen3-0.6B.litertlm").with("ARGS", "--backends auto").with("LORA", "").with("SPEC", "");
        assertNull(ok.problem());
        assertEquals("MODEL", ok.with("MODEL", "/m/q.gguf").problem());
        assertEquals("ROLE", ok.with("ROLE", "embedding").problem());
        assertEquals("ARGS", ok.with("ARGS", "-np 1").problem());
        assertNull(ok.with("ARGS", "--backends npu,gpu,cpu").problem());
        String[][] vals = { { "ROLE", "chat", "embedding", "rerank" }, { "MODEL", "/m/a.litertlm", "/m/a.gguf", "a.litertlm", "/m/a.litertlm.part" },
            { "ARGS", "", "--backends auto", "--backends npu", "--backends gpu,cpu", "--backends npu,gpu,cpu", "--backends", "--backends tpu", "--backends gpu,", "--backends gpu,,cpu", "-np 1", "--backends gpu --backends cpu", "--backends GPU" },
            { "LORA", "", "/a.gguf" }, { "SPEC", "", "off", "auto" }, { "BUILD", "litert", "cpu" } };
        Random r = new Random(11); Path f = Files.createTempFile("preset", ".env");
        for (int i = 0; i < 500; i++) {
            Preset p = ok;
            for (int n = 0; n < 1 + r.nextInt(2); n++) { String[] v = vals[r.nextInt(vals.length)]; p = p.with(v[0], v[1 + r.nextInt(v.length - 1)]); }
            Files.writeString(f, p.text());
            String got = sh("sh", script("check.sh"), f.toString())[0], want = p.problem() == null ? "OK " + p.get("PORT") + " " + p.role() : "BADPRESET " + p.problem();
            assertEquals(p.text(), want, got);
        }
    }

    @Test public void setChangesOneKeyAndRefusesWhatWouldBreakThePreset() throws Exception {
        Path f = Files.createTempFile("preset", ".env"); Files.copy(presetWithRole("rerank"), f, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        String before = Files.readString(f);
        assertEquals("SET THREADS", sh("sh", script("set.sh"), f.toString(), "THREADS", "4")[0]);
        assertEquals("4", Preset.read(Files.readString(f)).get("THREADS"));
        assertEquals(before.replace("THREADS='2'", "THREADS='4'"), Files.readString(f));          // comments and order kept
        String now = Files.readString(f);
        for (String[] bad : new String[][] { { "ARGS", "-np 1 --reranking", "BADPRESET ARGS" }, { "ARGS", "x'; rm -rf ~; '", "BADPRESET ARGS" },
                { "CTX", "big", "BADPRESET CTX" }, { "COLOR", "red", "BADKEY COLOR" }, { "ROLE", "vision", "BADPRESET ROLE" } }) {
            String[] r = sh("sh", script("set.sh"), f.toString(), bad[0], bad[1]);
            assertEquals(bad[1], bad[2], r[0]); assertEquals("4", r[1]);
            assertEquals("left as it was", now, Files.readString(f));
        }
        assertEquals(List.of(), List.of(f.getParent().toFile().list((d, n) -> n.startsWith(f.getFileName() + ".new"))));   // no copy left behind
    }
}
