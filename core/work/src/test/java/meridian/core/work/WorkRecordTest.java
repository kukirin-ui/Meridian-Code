package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Map;

import org.junit.Test;

import meridian.kernel.json.Json;

/** The tlm.work record as the port's schema wants it. */
public class WorkRecordTest {
    @SuppressWarnings("unchecked")
    @Test public void recordTrimsWhatThePortLimits() {
        StringBuilder err = new StringBuilder("START"); for (int i = 0; i < 5000; i++) err.append('e');
        String w = "why".repeat(200);
        Map<String, Object> r = (Map<String, Object>) Json.parse(WorkRecord.json("error", "http", null, 500, err.toString(), 12, 34,
            WorkRecord.gate(8080, "waiting", "main model"), WorkRecord.route("chat", 8081, w, Arrays.asList("x".repeat(100), "8080 failed"))));
        assertEquals("error", r.get("state")); assertEquals("", r.get("text")); assertEquals(500.0, r.get("code"));
        assertEquals(WorkRecord.ERR, ((String) r.get("err")).length()); assertTrue(((String) r.get("err")).endsWith("e"));
        Map<String, Object> route = (Map<String, Object>) r.get("route");
        assertEquals(WorkRecord.WHY, ((String) route.get("why")).length());
        assertEquals(WorkRecord.TRIED, ((String) ((java.util.List<Object>) route.get("tried")).get(0)).length());
        assertEquals("waiting", ((Map<String, Object>) r.get("gate")).get("state"));
    }
    @Test public void aRefusedRecordSaysWhy() {
        assertTrue(WorkRecord.refused("termux", 0, 1, 2, "value over 900000 bytes").contains("Core could not keep the result: value over 900000 bytes"));
    }
}
