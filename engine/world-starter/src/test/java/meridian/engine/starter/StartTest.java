package meridian.engine.starter;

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

/** The old Chat start script (meshScript and everything it calls, cut unchanged, run in node), character for character. */
public final class StartTest {
    @SuppressWarnings("unchecked")
    static Object js(Object v) {
        if ("__NaN__".equals(v)) return Double.NaN;
        if (v instanceof Map) { Map<String, Object> o = new LinkedHashMap<>(); for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) if (!"__undef__".equals(e.getValue())) o.put(e.getKey(), js(e.getValue())); return o; }
        if (v instanceof List) { List<Object> o = new ArrayList<>(); for (Object x : (List<Object>) v) o.add(js(x)); return o; }
        return v;
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-starter.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int n = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) js(o), m = (Map<String, Object>) c.get("m"), set = (Map<String, Object>) c.get("set"), op = (Map<String, Object>) c.get("o");
            Map<String, Object> mesh = (Map<String, Object>) ((Map<String, Object>) set.get("X")).get("mesh");
            Start.Ask a = new Start.Ask();
            if (op.get("port") != null) a.port = ((Double) op.get("port")).intValue();
            a.log = (String) op.get("log"); a.kill = (String) op.get("kill");
            for (Object x : (List<Object>) set.get("EXTRA")) a.keep.add(((Double) ((Map<String, Object>) x).get("port")).intValue());
            a.slotSave = (String) set.get("SLOT"); a.portEnv = (String) set.get("ENV");
            if (!Boolean.TRUE.equals(op.get("noLora"))) for (Object x : (List<Object>) set.get("ADS")) a.adapters.add((String) ((Map<String, Object>) x).get("file"));
            a.known.models.add(m); a.known.dir = mesh.get("dir");   // the model itself is the catalogue's one model
            assertEquals("case " + n, c.get("script"), Start.script(m, (Map<String, Object>) c.get("tu"), a));
            n++;
        }
        assertEquals(1500, n);
        for (Object o : (List<Object>) g.get("kills")) {
            List<Object> x = (List<Object>) o; List<Integer> keep = new ArrayList<>(); for (Object p : (List<Object>) x.get(0)) keep.add(((Double) p).intValue());
            assertEquals(x.get(1), Start.killMain(keep));
            assertEquals(x.get(2), Start.killPort(keep.isEmpty() ? 8080 : keep.get(0), null));
            assertEquals(x.get(3), Start.killPort(8081, "-9"));
        }
    }
}
