package meridian.engine.residency;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

import org.junit.Test;

import meridian.engine.memory.Fit;

/** The wake's Fit is made from the port's own preset and model file, with the run start.sh really makes. */
public class PortFitTest {
    /** a GGUF header with string and uint32 keys, as llama.cpp writes it (v3) */
    static String header(Object... kv) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        ByteBuffer b = ByteBuffer.allocate(1 << 16).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0x46554747).putInt(3).putLong(0).putLong(kv.length / 2);
        for (int i = 0; i < kv.length; i += 2) {
            byte[] k = ((String) kv[i]).getBytes(StandardCharsets.UTF_8); b.putLong(k.length).put(k);
            if (kv[i + 1] instanceof String) { byte[] v = ((String) kv[i + 1]).getBytes(StandardCharsets.UTF_8); b.putInt(8).putLong(v.length).put(v); }
            else b.putInt(4).putInt((Integer) kv[i + 1]);
        }
        o.write(b.array(), 0, b.position());
        return Base64.getEncoder().encodeToString(o.toByteArray());
    }
    static final String MOE = header("general.architecture", "qwen3moe", "qwen3moe.block_count", 48, "qwen3moe.embedding_length", 2048,
        "qwen3moe.attention.head_count", 32, "qwen3moe.attention.head_count_kv", 4, "qwen3moe.attention.key_length", 128,
        "qwen3moe.attention.value_length", 128, "qwen3moe.expert_count", 128, "qwen3moe.expert_used_count", 8,
        "qwen3moe.expert_feed_forward_length", 768, "qwen3moe.context_length", 40960);
    /** a draft model in ARGS is loaded beside the main one: its size is read on the phone and counted */
    @Test public void aDraftModelIsCounted() throws Exception {
        java.nio.file.Path home = java.nio.file.Files.createTempDirectory("drafthome"), d = java.nio.file.Files.createDirectories(home.resolve(".meridian/ports/8080"));
        java.nio.file.Files.write(home.resolve("m.gguf"), new byte[2000]); java.nio.file.Files.write(home.resolve("d.gguf"), new byte[1234]);
        java.nio.file.Files.writeString(d.resolve("preset.env"), "ROLE='chat'\nMODEL='" + home.resolve("m.gguf") + "'\nARGS='-np 1 --spec-type draft-simple -md " + home.resolve("d.gguf") + " -ngld 99'\nLORA=''\n");
        ProcessBuilder b = new ProcessBuilder("sh", "-c", PortFit.factsScript(8080)).redirectErrorStream(true); b.environment().put("HOME", home.toString());
        String out = new String(b.start().getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(out, out.contains("\nDRAFT_BYTES 1234\n") && out.contains("\nSIZE 2000\n"));
        long none = Fit.evaluate(PortFit.request(facts("-np 1", "99", "off"), 60000, null)).needMb, with = Fit.evaluate(PortFit.request(facts("-np 1", "99", "off") + "DRAFT_BYTES 734003200\n", 60000, null)).needMb;
        assertTrue(none + " " + with, with >= none + 700);
    }

    static String facts(String args, String ngl, String spec) {
        return "PRESET\nROLE='chat'\nPORT='8080'\nBUILD='gpu'\nMODEL='/m/Qwen3-30B-A3B-Q4_K_M.gguf'\nCTX='8192'\nTHREADS='4'\nCORES='6-9'\nNGL='" + ngl
            + "'\nARGS='" + args + "'\nWAIT='300'\nLORA=''\nSPEC='" + spec + "'\n\nEND\nSIZE 18600000000\nB64 " + MOE + "\n";
    }

    /** the adapters the port loads (Qwen3.5-4B and its 14) are read whole into memory: the Fit counts them */
    @Test public void adaptersCountInTheNeed() throws Exception {
        Fit.Result none = Fit.evaluate(PortFit.request(facts("-np 1", "99", ""), 60000, null));
        Fit.Result with = Fit.evaluate(PortFit.request(facts("-np 1", "99", "") + "LORA_BYTES 734003200\n", 60000, null));
        assertEquals(700, with.needMb - none.needMb, 1);
        assertEquals("no LORA_BYTES line: nothing added", 0, PortFit.request(facts("", "99", ""), 6000, null).loraBytes, 0);
        /* the probe really sums the files LORA names (a missing one adds nothing), in a real shell */
        java.nio.file.Path d = java.nio.file.Files.createTempDirectory("fitlora"), m = d.resolve("m.gguf"), a = d.resolve("a.gguf"), b = d.resolve("b.gguf");
        java.nio.file.Files.write(m, new byte[64]); java.nio.file.Files.write(a, new byte[1000]); java.nio.file.Files.write(b, new byte[234]);
        java.nio.file.Path home = d.resolve("home"), pd = home.resolve(".meridian/ports/8081"); java.nio.file.Files.createDirectories(pd);
        java.nio.file.Files.writeString(pd.resolve("preset.env"), "MODEL='" + m + "'\nLORA='" + a + "," + b + "," + d.resolve("gone.gguf") + "'\n");
        ProcessBuilder pr = new ProcessBuilder("sh", "-c", PortFit.factsScript(8081)).redirectErrorStream(true);
        pr.environment().put("HOME", home.toString());
        String out = new String(pr.start().getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(out, out.contains("LORA_BYTES 1234"));
    }

    @Test public void readsThePresetAndTheHeader() {
        Fit.Request q = PortFit.request(facts("-np 1 -ctk q8_0", "99", "auto"), 6000, null);
        assertEquals(8192, q.run.ctx, 0);
        assertEquals("q8_0", q.run.ctk);
        assertEquals("auto", q.run.spec);
        assertEquals(48, q.model.meta.layers, 0);
        assertEquals(1, q.gpuShare, 0);
        assertTrue("start.sh maps a MoE on the GPU with its experts on the CPU", q.cpuMoe);
        assertEquals(18600000000.0, q.model.bytes, 0);
    }

    @Test public void theRunStartShMakes() {
        assertFalse("ARGS says how to load it", PortFit.request(facts("--no-mmap", "99", ""), 6000, null).cpuMoe);
        assertTrue(PortFit.request(facts("--no-mmap", "99", ""), 6000, null).run.mmapOff);
        for (String lm : new String[] { "none", "mlock" }) assertTrue(lm, PortFit.request(facts("-lm " + lm, "99", ""), 6000, null).run.mmapOff);
        assertFalse(PortFit.request(facts("-lm mmap+mlock", "99", ""), 6000, null).run.mmapOff);
        assertTrue(PortFit.request(facts("-lm mmap+mlock", "99", ""), 6000, null).run.mlockOn);
        assertFalse("on the CPU only, no --cpu-moe", PortFit.request(facts("", "0", ""), 6000, null).cpuMoe);
        assertEquals(0, PortFit.request(facts("", "0", ""), 6000, null).gpuShare, 0);
        assertEquals(0.5, PortFit.request(facts("", "24", ""), 6000, null).gpuShare, 0);
        assertEquals("off", PortFit.request(facts("", "0", ""), 6000, null).run.spec);
        assertEquals("f16", PortFit.request(facts("--cache-type-k", "0", ""), 6000, null).run.ctk);
    }

    @Test public void noPresetNoFit() {
        assertNull(PortFit.fit("NOPRESET\n", 6000, null));
        assertNull(PortFit.preset(null));
    }

    @Test public void theWakeGetsAnAnswer() {
        Fit.Result r = PortFit.fit(facts("", "99", "auto"), 6087, null);
        assertTrue(r.needMb > 0);
        assertTrue(ResidencyTest.RES.wakeScript(8080, null, r).contains("NEED=" + r.needMb));
    }

    /** factsScript in a real shell: what it prints is what fit() reads */
    @Test public void theScriptPrintsWhatFitReads() throws Exception {
        java.nio.file.Path home = java.nio.file.Files.createTempDirectory("pf"), m = home.resolve("m.gguf");
        java.nio.file.Files.write(m, Base64.getDecoder().decode(MOE));
        java.nio.file.Path d = home.resolve(".meridian/ports/8080"); java.nio.file.Files.createDirectories(d);
        java.nio.file.Files.writeString(d.resolve("preset.env"), facts("", "99", "auto").split("\nEND\n")[0].substring(7).replace("/m/Qwen3-30B-A3B-Q4_K_M.gguf", m.toString()));
        ProcessBuilder b = new ProcessBuilder("sh", "-c", PortFit.factsScript(8080)).redirectErrorStream(true);
        b.environment().put("HOME", home.toString());
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); p.waitFor();
        Fit.Request q = PortFit.request(out, 6000, null);
        assertEquals(48, q.model.meta.layers, 0);
        assertEquals(java.nio.file.Files.size(m), q.model.bytes, 0);
        java.nio.file.Files.delete(d.resolve("preset.env"));
        Process p2 = b.start(); String none = new String(p2.getInputStream().readAllBytes(), StandardCharsets.UTF_8); p2.waitFor();
        assertEquals("NOPRESET\n", none);
    }

    /** the prompt cache (--cache-ram): the size the start really uses, said beside the need and never a refusal */
    @Test public void thePromptCacheIsSaidNotCounted() throws Exception {
        assertEquals("a MoE chat port", 256, PortFit.request(facts("-np 1", "99", ""), 60000, null).cacheMb);
        assertEquals(2048, PortFit.cacheMb("chat", false, " -np 1 "));
        assertEquals(0, PortFit.cacheMb("embedding", false, " ")); assertEquals(0, PortFit.cacheMb("rerank", true, " "));
        assertEquals("ARGS decide", 512, PortFit.cacheMb("chat", true, " --cache-ram 512 ")); assertEquals(0, PortFit.cacheMb("chat", false, " -cram 0 "));
        assertEquals(-1, PortFit.cacheMb("chat", false, " -cram -1 "));
        assertEquals("a LiteRT port has none", 0, PortFit.request(facts("", "99", "").replace("BUILD='gpu'", "BUILD='litert'"), 60000, null).cacheMb);
        Fit.Request q = PortFit.request(facts("-np 1 --cache-ram 2048", "99", ""), 60000, null);
        long need = Fit.evaluate(q).needMb;
        for (long spare : new long[] { 1024, 1500, 2047, 2048, 4096 }) {
            q.availMb = need + spare; Fit.Result r = Fit.evaluate(q);
            assertEquals("the cache changes no answer: " + spare, Fit.Status.FIT, r.status); assertTrue(r.canStart); assertEquals(need, r.needMb);
            assertEquals(spare >= 2048, r.cacheFits());
            assertEquals(r.why, spare < 2048, r.why.contains("earlier prompts may grow to 2048 MB in RAM and only " + spare + " MB is left"));
        }
        q.cacheMb = -1; Fit.Result r = Fit.evaluate(q);
        assertTrue(r.why, r.why.contains("without a limit") && !r.cacheFits() && r.json().contains("\"cacheMb\":-1,\"cacheFits\":false"));
        q.cacheMb = 0; r = Fit.evaluate(q); assertTrue(r.cacheFits()); assertFalse(r.why.contains("earlier prompts"));
    }

    /** the two sizes above are the ones start.sh adds */
    @Test public void theCacheSizesAreStartShsOwn() throws Exception {
        String sh = null;
        for (java.nio.file.Path d = java.nio.file.Paths.get("").toAbsolutePath(); d != null && sh == null; d = d.getParent()) {
            java.nio.file.Path f = d.resolve("engine/start-port/script/start.sh");
            if (java.nio.file.Files.isRegularFile(f)) sh = java.nio.file.Files.readString(f);
        }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("ROLE\" = chat \\][^\\n]*CR=\"--cache-ram (\\d+)\"; \\[ -n \"\\$MOEF\" \\] && CR=\"--cache-ram (\\d+)\"").matcher(sh);
        assertTrue("start.sh still sets the prompt cache of a chat port", m.find());
        assertEquals(PortFit.CACHE_MB, Long.parseLong(m.group(1))); assertEquals(PortFit.CACHE_MOE_MB, Long.parseLong(m.group(2)));
    }
}
