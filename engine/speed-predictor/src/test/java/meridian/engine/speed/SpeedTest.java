package meridian.engine.speed;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.engine.composer.Composer;
import meridian.engine.flags.Flags;
import meridian.engine.gguf.Gguf;
import meridian.kernel.jscompat.Js;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old Chat speed-predict.js (run whole and unchanged in node) on random phones: points, figures, predictions. */
public final class SpeedTest {
    @SuppressWarnings("unchecked")
    static Gguf.Meta meta(Object o) {
        if (!(o instanceof Map)) return null;
        Map<String, Object> m = (Map<String, Object>) o; Gguf.Meta g = new Gguf.Meta(); g.sizeLabel = m.get("sizeLabel") instanceof String ? (String) m.get("sizeLabel") : ""; g.fname = "";
        for (java.lang.reflect.Field f : Gguf.Meta.class.getFields()) if (f.getType() == double.class && m.get(f.getName()) instanceof Double) try { f.setDouble(g, (Double) m.get(f.getName())); } catch (IllegalAccessException e) { throw new AssertionError(e); }
        return g;
    }
    static double params(Map<String, Object> m) { return Gguf.paramsOf(m.get("params"), meta(m.get("meta")), Js.truthy(m.get("bytes")) ? Js.number(m.get("bytes")) : 0, (String) m.get("name"), (String) m.get("file")); }
    @SuppressWarnings("unchecked")
    static double ngl(Map<String, Object> m) { return Js.number(Flags.ngl(m, Composer.forModel((Map<String, Object>) m.get("tune"), null, false))); }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-speed.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int n = 0, said = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) o; String at = "case " + n;
            Speed.Phone ph = new Speed.Phone();
            for (Object x : (List<Object>) c.get("models")) ph.models.add((Map<String, Object>) x);
            for (Object x : (List<Object>) c.get("fits")) ph.fits.add((Map<String, Object>) x);
            if (c.get("last") != null) ph.autotune = (Map<String, Object>) c.get("last");
            ph.dir = c.get("dir"); ph.params = SpeedTest::params;
            for (int i = 0; i < ph.models.size(); i++) {
                Map<String, Object> m = ph.models.get(i);
                assertEquals(at + " bpt " + i, (Double) ((List<Object>) c.get("bpt")).get(i), Speed.bytesPerToken(m, params(m)), 0);
                assertEquals(at + " current " + i, ((List<Object>) c.get("current")).get(i), Speed.current(m, ngl(m)));
            }
            List<Speed.Point> pts = Speed.points(ph); List<Object> want = (List<Object>) c.get("points");
            assertEquals(at, want.size(), pts.size());
            for (int i = 0; i < pts.size(); i++) {
                Map<String, Object> w = (Map<String, Object>) want.get(i); Speed.Point p = pts.get(i);
                assertEquals(at, ((Double) w.get("mi")).intValue(), ph.models.indexOf(p.m)); assertEquals(at, (Double) w.get("tg"), p.tg, 0);
                assertEquals(at, w.get("backend"), p.backend); assertEquals(at, (Double) w.get("at"), p.at, 0); assertEquals(at, w.get("src"), p.src);
            }
            String[] bks = { "cpu", "gpu", "hybrid" };
            for (int b = 0; b < 3; b++) {
                Map<String, Object> w = (Map<String, Object>) ((List<Object>) c.get("figure")).get(b); Speed.Figure f = Speed.figure(bks[b], pts, ph);
                if (w == null) { assertNull(at, f); continue; }
                assertEquals(at, (Double) w.get("bps"), f.bps, 0); List<Object> from = new ArrayList<>(); for (Speed.Point p : f.from) from.add((double) ph.models.indexOf(p.m));
                assertEquals(at, w.get("from"), from);
            }
            Map<String, Object> m = ph.models.get(((Double) c.get("mi")).intValue());
            Speed.Prediction p = Speed.predict(m, (String) c.get("backend"), ngl(m), ph); Map<String, Object> w = (Map<String, Object>) c.get("predict");
            if (w == null) assertNull(at, p);
            else { said++; assertEquals(at, (Double) w.get("tg"), p.tg, 0); assertEquals(at, w.get("measured"), p.measured); assertEquals(at, w.get("basis"), p.basis); assertEquals(at, w.get("backend"), p.backend); }
            n++;
        }
        assertEquals(2000, n); assertTrue(said > 300);
        for (Object o : (List<Object>) g.get("cls")) { List<Object> x = (List<Object>) o; assertEquals(String.valueOf(x.get(0)), x.get(1), Speed.cls(x.get(0))); }
    }
}
