package meridian.engine.memory;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.engine.gguf.Gguf;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old Chat estimate and context fitting (cut from chat.js and speed-predict.js unchanged, run in node). */
public final class MemoryTest {
    @SuppressWarnings("unchecked")
    static Map<String, Object> golden() throws Exception {
        try (InputStream in = new GZIPInputStream(MemoryTest.class.getResourceAsStream("/golden-memory.json.gz"))) { return (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
    }
    static double d(Object o) { return o == null ? 0 : (Double) o; }
    @SuppressWarnings("unchecked")
    static Gguf.Meta meta(Object o) {
        if (o == null) return null;
        Map<String, Object> m = (Map<String, Object>) o; Gguf.Meta g = new Gguf.Meta();
        g.arch = (String) m.get("arch"); g.sizeLabel = m.containsKey("sizeLabel") ? (String) m.get("sizeLabel") : ""; g.fname = "";
        g.layers = d(m.get("layers")); g.nEmb = d(m.get("nEmb")); g.nHead = d(m.get("nHead")); g.nKv = d(m.get("nKv")); g.kDim = d(m.get("kDim")); g.vDim = d(m.get("vDim"));
        g.trainCtx = d(m.get("trainCtx")); g.ffn = d(m.get("ffn")); g.experts = d(m.get("experts")); g.expertsUsed = d(m.get("expertsUsed")); g.expFfn = d(m.get("expFfn"));
        g.vocab = d(m.get("vocab")); g.fullAttn = d(m.get("fullAttn")); g.nextn = d(m.get("nextn")); g.ssmConv = d(m.get("ssmConv")); g.ssmState = d(m.get("ssmState"));
        g.ssmGroups = d(m.get("ssmGroups")); g.ssmInner = d(m.get("ssmInner")); g.ssmRank = d(m.get("ssmRank"));
        return g;
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        int n = 0;
        for (Object o : (List<Object>) golden().get("cases")) {
            Map<String, Object> c = (Map<String, Object>) o, mm = (Map<String, Object>) c.get("m"); String at = "case " + n;
            Gguf.Meta meta = meta(mm.get("meta"));
            double params = Gguf.paramsOf(mm.get("params"), meta, d(mm.get("bytes")), (String) mm.get("name"), (String) mm.get("file"));
            assertEquals(at, d(c.get("paramsOf")), params, 0);
            Memory.Model m = new Memory.Model(); m.bytes = d(mm.get("bytes")); m.meta = meta; m.params = params; m.mtp = mm.get("mtp") == null ? Double.NaN : d(mm.get("mtp"));
            Memory.Run r = new Memory.Run(); r.ctx = d(c.get("ctx")); r.ctk = (String) c.get("ctk"); r.spec = (String) c.get("spec");
            r.mmapOff = (Boolean) c.get("mmapOff"); r.mlockOn = (Boolean) c.get("mlockOn"); r.bytesPerToken = (Double) c.get("bpt");
            Map<String, Object> dr = (Map<String, Object>) mm.get("draft");
            if (dr != null) { r.draft = new Memory.Model(); r.draft.bytes = d(dr.get("bytes")); r.draft.meta = meta(dr.get("meta")); }
            Memory.Estimate e = Memory.estimate(m, r); Map<String, Object> x = (Map<String, Object>) c.get("est");
            assertEquals(at, d(x.get("need")), e.need, 0); assertEquals(at, d(x.get("stream")), e.stream, 0); assertEquals(at, d(x.get("kv")), e.kv, 0);
            assertEquals(at, d(x.get("rec")), e.rec, 0); assertEquals(at, d(x.get("spec")), e.spec, 0); assertEquals(at, x.get("exact"), e.exact);
            n++;
        }
        assertEquals(3000, n);
    }

    @SuppressWarnings("unchecked")
    @Test public void contextFitSameAsOld() throws Exception {
        int n = 0;
        for (Object o : (List<Object>) golden().get("fits")) {
            Map<String, Object> f = (Map<String, Object>) o; String at = "fit " + n;
            List<Map<String, Object>> msgs = new ArrayList<>();
            for (Object x : (List<Object>) f.get("before")) msgs.add(new LinkedHashMap<>((Map<String, Object>) x));
            double ctx = d(f.get("nctx")) != 0 ? d(f.get("nctx")) : d(f.get("tctx"));
            Object ov = f.get("overhead"); Double over = "none".equals(ov) || ov == null ? null : (Double) ov;
            Context.Fit r = Context.fit(msgs, ctx, f.get("n"), over);
            assertEquals(at, f.get("after"), msgs);
            Map<String, Object> x = (Map<String, Object>) f.get("r");
            assertEquals(at, d(x.get("est")), r.est, 0); assertEquals(at, d(x.get("room")), r.room, 0); assertEquals(at, d(x.get("ctx")), r.ctx, 0);
            assertEquals(at, d(x.get("reply")), r.reply, 0); assertEquals(at, x.get("cut"), r.cut);
            n++;
        }
        assertEquals(1500, n);
    }

    @Test public void sizeFromTheNameThenTheFile() {
        assertEquals(1.7, Gguf.paramsOf(null, null, 0, "Qwen3 1_7b", ""), 0);
        assertEquals(4, Gguf.paramsOf(null, null, 0, "E4B", ""), 0);
        assertEquals(0.1, Gguf.paramsOf(null, null, 1e7, "model", "/sdcard/m.gguf"), 0);   // a tiny file is still 0.1 B
        assertEquals(7.9, Gguf.paramsOf(null, null, 4.9e9, "model", "m.gguf"), 0);
        assertEquals(4, Gguf.paramsOf(null, null, 0, "", ""), 0);
        assertEquals(0, Gguf.paramsOf("0", null, 4.9e9, "", ""), 0);   // as before: "0" set by hand is text, so it counts
    }

    /** Qwen3-30B-A3B Q4_K_M as its header says (48 layers, 4 KV heads of 128, 128 experts, 8 used) at 8K, f16 KV */
    public static Memory.Model qwen30() {
        Gguf.Meta g = new Gguf.Meta(); g.layers = 48; g.nEmb = 2048; g.nHead = 32; g.nKv = 4; g.kDim = 128; g.vDim = 128; g.experts = 128; g.expertsUsed = 8; g.expFfn = 768; g.vocab = 151936;
        Memory.Model m = new Memory.Model(); m.bytes = 18.6e9; m.meta = g; m.params = 30.5; return m;
    }

    @Test public void aMappedMoeNeedsItsSharedWeightsInRamNotItsExperts() {
        Memory.Model m = qwen30(); Memory.Run r = new Memory.Run(); r.ctx = 8192; r.spec = "off"; r.bytesPerToken = 2.9e9;
        double gpu = Memory.resident(m, r, 1, true);
        assertTrue("about 2 GB, was " + gpu / 1e9, gpu > 1.5e9 && gpu < 3.6e9);
        assertTrue("the old rule said 1.2 x the file", 1.2 * 18.6e9 > 6 * gpu);
        assertEquals("on the CPU, mapped: only KV and buffers", Memory.estimate(m, r).kv + Memory.estimate(m, r).work, Memory.resident(m, r, 0, false), 1);
        r.mlockOn = true; assertEquals("locked: the whole file", Memory.estimate(m, r).need, Memory.resident(m, r, 1, true), 0);
        r.mlockOn = false; r.mmapOff = true; assertEquals("not mapped: the whole file", Memory.estimate(m, r).need, Memory.resident(m, r, 1, true), 0);
        r.mmapOff = false; r.bytesPerToken = null;
        assertEquals("the shape alone is enough", gpu, Memory.resident(m, r, 1, true), 1);
        m.meta.expFfn = 0; r.bytesPerToken = 2.9e9;
        assertTrue("no shape: from the bytes a token reads", Memory.resident(m, r, 1, true) > 2.6e9);
        r.bytesPerToken = null;
        assertTrue("neither: not known, never a guess", Double.isNaN(Memory.resident(m, r, 1, true)));
        assertEquals("on the CPU it does not matter", Memory.estimate(m, r).kv + Memory.estimate(m, r).work, Memory.resident(m, r, 0, true), 1);
    }

    @Test public void aDenseModelOnTheGpuNeedsItsWeightsInRam() {
        Memory.Model m = new Memory.Model(); m.bytes = 8e9; m.params = 8; Memory.Run r = new Memory.Run(); r.ctx = 4096; r.spec = "off";
        Memory.Estimate e = Memory.estimate(m, r);
        assertEquals(e.need, Memory.resident(m, r, 1, false), 1);                              // all layers on the GPU: copied
        assertEquals(4e9 + e.kv + e.work, Memory.resident(m, r, 0.5, false), 1);              // half: half copied
        assertEquals(e.need, Memory.resident(m, r, 1, true), 1);                               // --cpu-moe means nothing for a dense model
    }

    @Test public void aHybridModelKeepsKvOnlyOnItsAttentionLayers() {
        Gguf.Meta m = new Gguf.Meta(); m.layers = 48; m.fullAttn = 4; m.ssmInner = 4096; m.ssmState = 128; m.ssmGroups = 16; m.ssmConv = 4;
        assertEquals(12, Memory.kvLayers(m), 0);
        assertEquals(36 * (4096 * 128 + 3 * (4096 + 2 * 16 * 128)) * 4.0, Memory.recurrentBytes(m), 0);
        m.fullAttn = 0; assertEquals(48, Memory.kvLayers(m), 0); assertEquals(0, Memory.recurrentBytes(m), 0);
    }
}
