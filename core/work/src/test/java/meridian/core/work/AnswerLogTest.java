package meridian.core.work;

import static org.junit.Assert.*;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import meridian.kernel.json.Json;

public class AnswerLogTest {
    private static String said(double tps, int wrote) { return "{\"choices\":[],\"timings\":{\"predicted_per_second\":" + tps + ",\"predicted_n\":" + wrote + ",\"prompt_per_second\":145.26,\"prompt_n\":900}}"; }
    @SuppressWarnings("unchecked") private static List<Map<String, Object>> lines(String s) { return (List<Map<String, Object>>) ((Map<String, Object>) Json.parse(s)).get("answers"); }

    @Test public void theServersOwnTimingAndNothingElse() {
        String one = AnswerLog.add(null, said(17.184, 210), 8080, "MiniCPM5-15B", "chat", 5);
        Map<String, Object> l = lines(one).get(0);
        assertEquals(17.2, ((Number) l.get("tps")).doubleValue(), 0); assertEquals(145.3, ((Number) l.get("pps")).doubleValue(), 0); assertEquals("MiniCPM5-15B", l.get("model")); assertEquals("chat", l.get("app"));
        assertFalse("no word of the answer", one.contains("content"));
        assertEquals(2, lines(AnswerLog.add(one, said(14, 50), 8081, "Qwen3.5-4B", "parallel", 6)).size());
    }
    @Test public void whatSaysNothingAboutASpeedIsLeftOut() {
        assertNull(AnswerLog.add(null, said(90, 3), 8080, "m", "chat", 1)); assertNull(AnswerLog.add(null, "{\"error\":\"x\"}", 8080, "m", "chat", 1));
        assertNull(AnswerLog.add(null, "Loading model", 8080, "m", "chat", 1)); assertNull(AnswerLog.add(null, said(9, 90), 8080, "", "chat", 1));
        assertEquals("a broken record begins anew", 1, lines(AnswerLog.add("{oops", said(9, 90), 8080, "m", "chat", 1)).size());
    }
    @Test public void theOldestLeaves() {
        String s = null; for (int i = 0; i < AnswerLog.KEPT + 5; i++) s = AnswerLog.add(s, said(10, 20), 8080, "m", "chat", i);
        assertEquals(AnswerLog.KEPT, lines(s).size()); assertEquals(5, ((Number) lines(s).get(0).get("at")).intValue()); assertTrue(s.length() < 60000);
    }
}
