package meridian.engine.gguf;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old Chat header reader's answers (cut from chat.js unchanged, run in node) and the cases that matter on the phone. */
public final class GgufTest {
    @SuppressWarnings("unchecked")
    static Map<String, Object> golden() throws Exception {
        try (InputStream in = new GZIPInputStream(GgufTest.class.getResourceAsStream("/golden-gguf.json.gz"))) { return (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g = golden(); int n = 0, read = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) o; String at = "case " + n;
            Gguf.Meta m = Gguf.readBase64((String) c.get("b64"));
            assertEquals(at, c.get("meta"), m == null ? null : m.map());
            if (m != null) read++;
            Map<String, Object> f = (Map<String, Object>) c.get("m");
            double bytes = f == null ? 0 : (Double) f.get("bytes"); String file = f == null ? null : (String) f.get("file");
            assertEquals(at, c.get("params"), params(Gguf.params(m, bytes, file)));
            assertEquals(at, c.get("noMeta"), params(Gguf.params(null, bytes, file)));
            n++;
        }
        assertEquals(4000, n); assertTrue(read > 1500);
        for (Object o : (List<Object>) g.get("bpw")) { List<Object> x = (List<Object>) o; assertEquals((String) x.get(0), (Double) x.get(1), Gguf.bpwOf((String) x.get(0)), 0); }
    }
    static Map<String, Object> params(Gguf.Params p) { return p == null ? null : Map.of("p", p.p, "src", p.src); }

    @SuppressWarnings("unchecked")
    @Test public void textAsTheBrowserDecodedIt() throws Exception {
        int n = 0;
        for (Object o : (List<Object>) golden().get("utf8")) {
            List<Object> x = (List<Object>) o; byte[] b = Base64.getDecoder().decode((String) x.get(0));
            assertEquals((String) x.get(0), x.get(1), Utf8.decode(b, 0, b.length)); n++;
        }
        assertEquals(3000, n);
    }

    @Test public void numbersAndTextAsJavaScriptMadeThem() {
        assertEquals(16, Js.number(" 0x10 "), 0); assertEquals(1000, Js.number("1e3"), 0); assertEquals(0, Js.number(""), 0);
        assertTrue(Double.isNaN(Js.number("1d"))); assertTrue(Double.isNaN(Js.number("abc"))); assertEquals(7, Js.number(" 7\n"), 0);
        assertEquals("5", Js.string(5.0)); assertEquals("0.5", Js.string(0.5)); assertEquals("1e+21", Js.numberText(1e21));
        assertEquals("123456789012345680000", Js.numberText(123456789012345680000.0)); assertEquals("0.000001", Js.numberText(1e-6)); assertEquals("1e-7", Js.numberText(1e-7));
        assertEquals("1.5e-7", Js.numberText(1.5e-7)); assertEquals("true", Js.string(true));
        assertNull(Base64Forgiving.decode("a")); assertNull(Base64Forgiving.decode("a=bc")); assertNull(Base64Forgiving.decode("abc=="));
        assertArrayEquals(new byte[] { 'a' }, Base64Forgiving.decode("YQ")); assertArrayEquals(new byte[] { 'a' }, Base64Forgiving.decode("YQ=="));
    }

    @Test public void aRealHeaderIsReadAndAWrongFileIsNot() {
        assertNull(Gguf.read(new byte[] { 'G', 'G', 'U' }));
        assertNull(Gguf.read("PK\u0003\u0004 not a model".getBytes(StandardCharsets.ISO_8859_1)));
        assertEquals(4.9, Gguf.bpwOf("model.gguf"), 0);
        assertEquals(1.8, Gguf.bpwOf("x-IQ1_M.gguf"), 0);        // IQ1_M, not Q4_K_M: the first match wins
        assertEquals(30.4, Gguf.params(null, 18.6e9, "Qwen3-30B-A3B-Q4_K_M.gguf").p, 0);   // 18.6 GB at 4.9 bits a weight
    }
}
