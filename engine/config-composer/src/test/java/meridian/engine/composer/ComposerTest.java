package meridian.engine.composer;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.engine.flags.Flags;
import meridian.engine.flags.Spec;
import meridian.engine.gguf.Gguf;
import meridian.engine.memory.Memory;
import meridian.kernel.jscompat.Js;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old Chat composer, role presets, sampling, presets' run part and Auto-tune's helpers (cut unchanged, run in node). */
public final class ComposerTest {
    @SuppressWarnings("unchecked")
    static Object js(Object v) {
        if ("__NaN__".equals(v)) return Double.NaN;
        if (v instanceof Map) { Map<String, Object> o = new LinkedHashMap<>(); for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) if (!"__undef__".equals(e.getValue())) o.put(e.getKey(), js(e.getValue())); return o; }
        if (v instanceof List) { List<Object> o = new ArrayList<>(); for (Object x : (List<Object>) v) o.add(js(x)); return o; }
        return v;
    }
    @SuppressWarnings("unchecked")
    static Map<String, Object> golden() throws Exception {
        try (InputStream in = new GZIPInputStream(ComposerTest.class.getResourceAsStream("/golden-composer.json.gz"))) { return (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
    }
    /** maps equal, NaN equal to NaN */
    static void same(String at, Object want, Object got) { assertEquals(at, Json.json(nan(want)), Json.json(nan(got))); }
    @SuppressWarnings("unchecked")
    static Object nan(Object v) {
        if (v instanceof Double && ((Double) v).isNaN()) return "NaN";
        if (v instanceof Map) { Map<String, Object> o = new java.util.TreeMap<>(); for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) o.put(e.getKey(), nan(e.getValue())); return o; }
        return v;
    }
    @SuppressWarnings("unchecked")
    static Gguf.Meta meta(Object o) {
        if (!(o instanceof Map)) return null;
        Map<String, Object> m = (Map<String, Object>) o; Gguf.Meta g = new Gguf.Meta(); g.sizeLabel = ""; g.fname = "";
        for (java.lang.reflect.Field f : Gguf.Meta.class.getFields()) if (f.getType() == double.class && m.get(f.getName()) instanceof Double) try { f.setDouble(g, (Double) m.get(f.getName())); } catch (IllegalAccessException e) { throw new AssertionError(e); }
        return g;
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g = golden(); int n = 0, fits = 0;
        Composer.Cards cards = new Composer.Cards((Map<String, Object>) Json.parse(Files.readString(Paths.get("conf/model-cards.json"))));
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) js(o); String at = "case " + n;
            Map<String, Object> m = (Map<String, Object>) c.get("m"), raw = (Map<String, Object>) c.get("meshTune"), tune = new LinkedHashMap<>((Map<String, Object>) m.get("tune"));
            boolean xcl = (Boolean) c.get("xcl"); int cores = ((Double) c.get("cores")).intValue(), port = ((Double) c.get("port")).intValue();
            same(at + " defaults", c.get("mt"), Composer.defaults(raw));
            Map<String, Object> tu0 = Composer.forModel(tune, raw, xcl);
            same(at + " forModel", c.get("tu0"), tu0);
            same(at + " migrated", c.get("migrated"), tune);
            Map<String, Object> tu = Composer.forPort(tu0, tune, port, xcl, cores);
            same(at + " forPort", c.get("tu"), tu);
            m.put("tune", tune);
            same(at + " sampling", c.get("samp"), Composer.sampling(cards, m, tu0, (Boolean) c.get("think")));
            /* the estimate as fitEstimate made it: the model's own settings (meshTuneFor), its size, its draft */
            Gguf.Meta meta = meta(m.get("meta"));
            Memory.Model mm = new Memory.Model(); mm.bytes = (Double) m.get("bytes"); mm.meta = meta; mm.params = Gguf.paramsOf(m.get("params"), meta, mm.bytes, (String) m.get("name"), (String) m.get("file"));
            Spec.Known k = new Spec.Known(); k.models.add(m); k.dir = "/sdcard/models";
            double fit = Composer.fitCtx(meta == null ? 0 : meta.trainCtx, (Double) c.get("memAvail"), tu, (ctx, ctk) -> {
                Memory.Run r = new Memory.Run(); r.ctx = ctx; r.ctk = ctk; r.spec = Flags.advOk(tu0, "spec") ? Js.string(((Map<String, Object>) tu0.get("adv")).get("spec")) : "auto";
                r.mmapOff = Flags.advOk(tu0, "mmap"); r.mlockOn = Flags.advOk(tu0, "mlock");
                if ("draft".equals(r.spec)) { Map<String, Object> d = Spec.draftFor(m, k); if (d != null) { r.draft = new Memory.Model(); r.draft.bytes = (Double) d.get("bytes"); r.draft.meta = meta(d.get("meta")); } }
                return Memory.estimate(mm, r).need;
            });
            assertEquals(at + " fitCtx", (Double) c.get("fit"), fit, 0);
            if (fit > 0) fits++;
            assertEquals(at + " ngl", (Double) c.get("ngl"), Composer.benchNgl(meta == null ? 0 : meta.layers, (Map<String, Object>) c.get("s")), 0);
            Map<String, Object> preset = (Map<String, Object>) ((Map<String, Object>) c.get("preset")).get("run");
            same(at + " capture", c.get("captured"), Composer.captureRun(tune));
            same(at + " clean", c.get("cleaned"), Composer.cleanRun(preset));
            same(at + " apply", c.get("applied"), Composer.applyRun(preset, tune));
            n++;
        }
        assertEquals(2500, n); assertTrue(fits > 50);
        for (Object o : (List<Object>) g.get("masks")) { List<Object> x = (List<Object>) o; assertEquals(String.valueOf(x.get(0)), x.get(1), Composer.coresMask(x.get(0))); }
        assertEquals(g.get("runKeys"), new ArrayList<Object>(Composer.RUN_KEYS));
    }
}
