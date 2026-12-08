package meridian.engine.flags;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old Chat start-script settings code (cut from chat.js and ports-page.js unchanged, run in node) on composed settings. */
public final class FlagsTest {
    /** the golden's stand-ins for JavaScript's own values: NaN and undefined (a missing key) */
    @SuppressWarnings("unchecked")
    static Object js(Object v) {
        if ("__NaN__".equals(v)) return Double.NaN;
        if (v instanceof Map) { Map<String, Object> o = new LinkedHashMap<>(); for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) if (!"__undef__".equals(e.getValue())) o.put(e.getKey(), js(e.getValue())); return o; }
        if (v instanceof List) { List<Object> o = new ArrayList<>(); for (Object x : (List<Object>) v) o.add(js(x)); return o; }
        return v;
    }
    @SuppressWarnings("unchecked")
    static Map<String, Object> golden() throws Exception {
        try (InputStream in = new GZIPInputStream(FlagsTest.class.getResourceAsStream("/golden-flags.json.gz"))) { return (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
    }
    static void same(String at, Object want, Object got) {
        if (want instanceof Double && got instanceof Double && ((Double) want).isNaN()) { assertTrue(at, ((Double) got).isNaN()); return; }
        assertEquals(at, want, got);
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g = golden(); int n = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) js(o); String at = "case " + n;
            Map<String, Object> tu = (Map<String, Object>) c.get("tu");
            List<Map<String, Object>> models = new ArrayList<>();
            Map<String, Object> m = (Map<String, Object>) c.get("m");
            for (Object x : (List<Object>) c.get("models")) models.add(x.equals(m) ? m : (Map<String, Object>) x);   // the model itself, when it is in the list
            Spec.Known k = new Spec.Known(); k.models = models; k.dir = c.get("dir");
            Object scan = c.get("scan"); if (scan instanceof Map) for (Object x : (List<Object>) ((Map<String, Object>) scan).get("list")) k.scan.add((Map<String, Object>) x);
            Integer port = c.get("port") == null ? null : ((Double) c.get("port")).intValue();

            same(at + " ngl", c.get("ngl"), Flags.ngl(m, tu));
            Map<String, Object> sp = (Map<String, Object>) c.get("split"); Flags.Split s = Flags.split(m, tu);
            assertEquals(at, sp.get("ot"), s.ot); assertEquals(at, sp.get("text"), s.text); assertEquals(at, Boolean.TRUE.equals(sp.get("warn")), s.warn);
            assertEquals(at, c.get("ts"), Flags.ts(tu));
            assertEquals(at, c.get("llamaEnv"), Flags.llamaEnv(tu, port, (String) c.get("env")));
            Map<String, Object> spec = (Map<String, Object>) c.get("spec"); Spec.Opts so = Spec.opts(m, tu, k);
            assertEquals(at, spec.get("mode"), so.mode); assertEquals(at, spec.get("sh"), so.sh);
            if (so.asked) { assertTrue(at, spec.containsKey("draft")); assertEquals(at, spec.get("draft"), so.draft); } else assertFalse(at, spec.containsKey("draft"));
            assertEquals(at, c.get("mem"), Flags.memOpts(m, tu));
            Map<String, Object> lm = (Map<String, Object>) c.get("load"); String[] l = Flags.loadMode(tu, m);
            assertEquals(at, lm.get("now"), l[0]); assertEquals(at, lm.get("old"), l[1]);
            assertEquals(at, c.get("think"), new ArrayList<Object>(Flags.thinkFlags(tu)));
            assertEquals(at, c.get("opts"), Flags.opts(tu, m));
            Object[] f = Spec.familyOf(m.get("file")); Map<String, Object> fam = (Map<String, Object>) c.get("family");
            if (fam == null) assertNull(at, f); else { assertEquals(at, fam.get("fam"), f[0]); assertEquals(at, fam.get("size"), f[1]); }
            assertEquals(at, c.get("base"), Spec.baseKey(m.get("file")));
            assertEquals(at, c.get("path"), Spec.path(m.get("file"), k.dir));
            assertEquals(at, c.get("draftFind"), Spec.draftFind(m, k.dir));
            n++;
        }
        assertEquals(2500, n);
        for (Object o : (List<Object>) g.get("masks")) { List<Object> x = (List<Object>) o; assertEquals((String) x.get(0), x.get(1), Flags.maskCores(x.get(0))); }
        for (Object o : (List<Object>) g.get("sq")) { List<Object> x = (List<Object>) o; assertEquals(String.valueOf(x.get(0)), x.get(1), Flags.sq(x.get(0))); }
    }

    @SuppressWarnings("unchecked")
    @Test public void theDraftModelSameAsOld() throws Exception {
        int n = 0, found = 0;
        for (Object o : (List<Object>) golden().get("drafts")) {
            Map<String, Object> c = (Map<String, Object>) js(o); Spec.Known k = new Spec.Known();
            for (Object x : (List<Object>) c.get("models")) k.models.add((Map<String, Object>) x);
            Object scan = c.get("scan"); if (scan instanceof Map) for (Object x : (List<Object>) ((Map<String, Object>) scan).get("list")) k.scan.add((Map<String, Object>) x);
            k.dir = c.get("dir");
            Map<String, Object> d = Spec.draftFor(k.models.get(0), k);
            assertEquals("draft " + n, c.get("draft"), d);
            if (d != null) found++;
            n++;
        }
        assertEquals(600, n); assertTrue(found > 200);
    }

    @Test public void theOldSettingsMoveOnceAndANegativeMaskIsNone() {
        Map<String, Object> t = new LinkedHashMap<>(Map.of("cpumask", "0x3C0", "ropes", "8", "creuse", 1.0, "temp", "0.7"));
        Flags.tuneMigrate(t);
        assertEquals("6-9", t.get("cores")); assertFalse(t.containsKey("cpumask")); assertFalse(t.containsKey("ropes")); assertFalse(t.containsKey("creuse"));
        assertEquals("0.7", t.get("temp")); assertEquals(1.0, t.get("v37"));
        t.put("cores", "1"); t.put("cpumask", "f"); Flags.tuneMigrate(t); assertEquals("f", t.get("cpumask"));   // once only
        assertEquals("", Flags.maskCores("-1"));   // the old loop never ended on this
    }

    @Test public void theOwnersExtraOptionsCannotReachTheShell() {
        Map<String, Object> tu = new LinkedHashMap<>(Map.of("extra", "-c 4096; rm -rf $HOME `x` | y\nz \\ w", "backend", "gpu-ffn"));
        String o = Flags.opts(tu, null);
        assertEquals("-np 1 -ot ffn_=CPU -c 4096  rm -rf  HOME  x    y z   w", o);
        tu.put("backend", "gpu-attn"); assertEquals("-np 1 -ot attn_=CPU -c 4096  rm -rf  HOME  x    y z   w", Flags.opts(tu, null));
        tu.put("extra", " "); assertEquals("-np 1 -ot attn_=CPU", Flags.opts(tu, null));
        for (char ch : ";&|`$<>\\\n\r".toCharArray()) assertTrue("no " + ch, o.indexOf(ch) < 0);
    }
}
