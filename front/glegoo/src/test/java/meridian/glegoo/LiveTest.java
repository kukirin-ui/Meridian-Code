package meridian.glegoo;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.Test;

/** The lines are those of Google's own manual (aistudio.google.com/docs/streaming). */
public class LiveTest {
    private final List<String> shown = new ArrayList<>();
    private Map<String, Object> read(String... lines) { Live l = new Live(shown::add); for (String s : lines) l.line(s); return Gemini.read(200, l.body()); }
    private static String ev(String json) { return "data: " + json; }
    private static final String DONE = "data: {\"interaction\":{\"id\":\"v1_a\",\"status\":\"completed\",\"usage\":{\"total_tokens\":3}},\"event_type\":\"interaction.completed\"}";

    @Test public void textIsShownWhileItComesAndIsWholeAtTheEnd() {
        Map<String, Object> m = read("event: step.start", ev("{\"index\":0,\"step\":{\"type\":\"thought\"},\"event_type\":\"step.start\"}"), ev("{\"index\":0,\"delta\":{\"signature\":\"SIG\",\"type\":\"thought_signature\"},\"event_type\":\"step.delta\"}"),
            ev("{\"index\":1,\"step\":{\"type\":\"model_output\"},\"event_type\":\"step.start\"}"), ev("{\"index\":1,\"delta\":{\"text\":\"1, 2\",\"type\":\"text\"},\"event_type\":\"step.delta\"}"), "", ev("{\"index\":1,\"delta\":{\"text\":\", 3\",\"type\":\"text\"},\"event_type\":\"step.delta\"}"),
            ev("{\"index\":1,\"delta\":{\"type\":\"text_annotation_delta\",\"annotations\":[{\"type\":\"url_citation\",\"url\":\"https://a.dev/\",\"title\":\"A\"}]},\"event_type\":\"step.delta\"}"), DONE, "data: [DONE]");
        assertEquals("[1, 2, 1, 2, 3]", shown.toString()); assertNull(m.get("why")); Map<?, ?> t = (Map<?, ?>) ((List<?>) m.get("show")).get(0);
        assertEquals("1, 2, 3", t.get("text")); assertEquals(1, ((List<?>) t.get("from")).size()); assertEquals("SIG", ((Map<?, ?>) ((List<?>) m.get("steps")).get(0)).get("signature"));
    }
    @Test public void aWishComesInPiecesAndIsPutTogether() {
        Map<String, Object> m = read(ev("{\"index\":0,\"step\":{\"type\":\"function_call\",\"id\":\"u1\",\"name\":\"open_service\",\"arguments\":{}},\"event_type\":\"step.start\"}"), ev("{\"index\":0,\"delta\":{\"type\":\"arguments_delta\",\"arguments\":\"{\\\"service\\\":\"},\"event_type\":\"step.delta\"}"),
            ev("{\"index\":0,\"delta\":{\"type\":\"arguments_delta\",\"arguments\":\"\\\"gmail\\\"}\"},\"event_type\":\"step.delta\"}"), ev("{\"index\":0,\"event_type\":\"step.stop\"}"), DONE.replace("completed\",\"usage", "requires_action\",\"usage"));
        Map<?, ?> c = (Map<?, ?>) ((List<?>) m.get("calls")).get(0); assertEquals("open_service", c.get("name")); assertEquals("gmail", ((Map<?, ?>) c.get("args")).get("service"));
    }
    @Test public void aToolOfGooglesOwnKeepsItsQuestion() {
        Map<String, Object> m = read(ev("{\"index\":0,\"step\":{\"id\":\"m\",\"signature\":\"\",\"type\":\"google_search_call\"},\"event_type\":\"step.start\"}"), ev("{\"index\":0,\"delta\":{\"signature\":\"S\",\"type\":\"google_search_call\",\"arguments\":{\"queries\":[\"largest mountain\"]}},\"event_type\":\"step.delta\"}"), DONE);
        assertTrue(((List<?>) m.get("show")).toString().contains("largest mountain")); assertEquals("google_search_call", ((Map<?, ?>) ((List<?>) m.get("steps")).get(0)).get("type"));
    }
    @Test public void whatBrokeOffSaysSoAndHalfAWishIsNotCarriedOut() {
        assertTrue(String.valueOf(read(ev("{\"index\":0,\"step\":{\"type\":\"model_output\"},\"event_type\":\"step.start\"}"), ev("{\"index\":0,\"delta\":{\"text\":\"Hel\",\"type\":\"text\"},\"event_type\":\"step.delta\"}")).get("why")).contains("broke off"));
        assertTrue(String.valueOf(read(ev("{\"error\":{\"message\":\"Deadline expired.\",\"code\":\"gateway_timeout\"},\"event_type\":\"error\"}")).get("why")).contains("Deadline expired"));
        assertNotNull(read(ev("{\"index\":0,\"step\":{\"type\":\"function_call\",\"id\":\"u\",\"name\":\"x\",\"arguments\":{}},\"event_type\":\"step.start\"}"), ev("{\"index\":0,\"delta\":{\"type\":\"arguments_delta\",\"arguments\":\"{\\\"a\\\":\"},\"event_type\":\"step.delta\"}"), DONE).get("why"));
    }
}
