package meridian.checks.pulse;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The new Pulse answers exactly as the old Beat.java did (golden/run.sh ran the old file unchanged). */
public class PulseSameAsOldTest {
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return (Map<String, Object>) o; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return (List<Object>) o; }
    static long n(Object o) { return ((Double) o).longValue(); }
    static String s(Object o) { return o == null ? null : (String) o; }

    static Map<String, Object> golden() throws Exception {
        try (InputStream in = new GZIPInputStream(PulseSameAsOldTest.class.getResourceAsStream("/golden-pulse.json.gz"))) {
            return map(Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)));
        }
    }

    /** an old beat (JSON) as a new Beat; absent fields as the old code read them (optBoolean, optLong, optString) */
    static Pulse.Beat beat(Object o) {
        if (o == null) return null;
        Map<String, Object> b = map(o);
        boolean ok = !b.containsKey("ok") || (Boolean) b.get("ok");
        return new Pulse.Beat(s(b.get("id")), b.containsKey("at") ? n(b.get("at")) : 0, ok, b.containsKey("ms") ? n(b.get("ms")) : 0,
            s(b.get("note")), s(b.get("err")), b.containsKey("errAt") ? n(b.get("errAt")) : 0, Boolean.TRUE.equals(b.get("off")));
    }

    @Test public void judgeAndSentence() throws Exception {
        Map<String, Object> g = golden();
        List<Object> judge = list(g.get("judge")), sentence = list(g.get("sentence"));
        for (int i = 0; i < judge.size(); i++) {
            Map<String, Object> c = map(judge.get(i));
            Pulse.State st = Pulse.judge(s(c.get("runs")), n(c.get("every")), beat(c.get("beat")), n(c.get("now")), n(c.get("up")));
            assertEquals("judge case " + i, c.get("state"), st.name());
            Map<String, Object> t = map(sentence.get(i));
            assertEquals("sentence case " + i, t.get("say"), Pulse.sentence(st, s(t.get("name")), n(t.get("every")), beat(t.get("beat")), n(t.get("now"))));
        }
        assertEquals(4000, judge.size());
    }

    @Test public void span() throws Exception {
        for (Object o : list(golden().get("span"))) assertEquals(map(o).get("span"), Pulse.span(n(map(o).get("ms"))));
    }

    @Test public void mark() throws Exception {
        List<Object> mark = list(golden().get("mark"));
        long now = 1_000_000_000L; int written = 0;
        for (int i = 0; i < mark.size(); i++) {
            Map<String, Object> c = map(mark.get(i));
            Pulse.Beat prev = beat(c.get("prev"));
            /* the old harness put prev at (its now - gap); here the same distance from a fixed now */
            if (prev != null) prev = new Pulse.Beat(prev.id, now - n(c.get("gap")), prev.ok, prev.ms, prev.note, prev.err,
                                                    prev.errAt == 0 ? 0 : now - n(c.get("gap")) - (prev.at - prev.errAt), prev.off);
            Pulse.Beat b = Pulse.next(prev, "s" + i, (Boolean) c.get("ok"), n(c.get("ms")), s(c.get("note")), s(c.get("err")), now);
            assertEquals("written case " + i, c.get("written"), b != null);
            if (b == null) continue;
            written++;
            assertEquals("ok " + i, c.get("b_ok"), b.ok);
            assertEquals("ms " + i, n(c.get("b_ms")), b.ms);
            assertEquals("note " + i, c.get("b_note"), b.note);
            assertEquals("err " + i, c.get("b_err"), b.err);
            assertEquals("last error kept " + i, c.get("b_err_kept"), prev != null && prev.errAt != 0 && b.errAt == prev.errAt);
        }
        assertTrue(written > 2000);
    }
}
