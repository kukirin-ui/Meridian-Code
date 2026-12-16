package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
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
    @Test public void hugeResponseTextIsBoundedAndMarkedAsTruncated() {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < WorkRecord.MAX_TEXT + 1; i++) text.append((char) 1);
        String json = WorkRecord.json("done", "http", text.toString(), 200, "", 1, 2, null, null);
        @SuppressWarnings("unchecked") Map<String, Object> row = (Map<String, Object>) Json.parse(json);
        assertEquals("error", row.get("state"));
        assertEquals(WorkRecord.MAX_TEXT, ((String) row.get("text")).length());
        assertTrue(((String) row.get("err")).contains("truncated"));
        assertTrue(json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 900000);
    }

    @Test public void responseChunkLimitNeverSplitsSurrogatePairs() {
        StringBuilder full = new StringBuilder();
        char[] endsWithHigh = new char[WorkRecord.MAX_TEXT];
        java.util.Arrays.fill(endsWithHigh, 'x');
        endsWithHigh[endsWithHigh.length - 1] = (char) 0xD83D;
        assertTrue(WorkRecord.append(full, endsWithHigh, endsWithHigh.length));
        assertEquals(WorkRecord.MAX_TEXT - 1, full.length());
        assertFalse(Character.isHighSurrogate(full.charAt(full.length() - 1)));

        StringBuilder roomForOne = new StringBuilder();
        for (int i = 0; i < WorkRecord.MAX_TEXT - 2; i++) roomForOne.append('x');
        char[] pair = { (char) 0xD83D, (char) 0xDE00 };
        assertTrue(WorkRecord.append(roomForOne, pair, pair.length));
        assertEquals(WorkRecord.MAX_TEXT - 2, roomForOne.length());
    }

    @Test public void aRefusedRecordSaysWhy() {
        assertTrue(WorkRecord.refused("termux", 0, 1, 2, "value over 900000 bytes").contains("Core could not keep the result: value over 900000 bytes"));
    }
}
