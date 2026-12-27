package meridian.core.work;

import static org.junit.Assert.*;

import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;
import org.junit.Test;

@SuppressWarnings("unchecked")
public final class StreamFoldTest {
    /* llama-server's own events (tools/server/README.md): a role first, the words, the reason it stops, then usage and timings */
    static final String STREAM =
        "data: {\"choices\":[{\"finish_reason\":null,\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":null}}],\"created\":1,\"id\":\"c1\",\"model\":\"qwen\",\"object\":\"chat.completion.chunk\"}\n\n"
        + "data: {\"choices\":[{\"finish_reason\":null,\"index\":0,\"delta\":{\"reasoning_content\":\"hm\"}}],\"id\":\"c1\"}\r\n\r\n"
        + ": keep-alive\n\n"
        + "data: {\"choices\":[{\"finish_reason\":null,\"index\":0,\"delta\":{\"content\":\"Glavni grad \"}}],\"id\":\"c1\"}\n\n"
        + "data: {\"choices\":[{\"finish_reason\":null,\"index\":0,\"delta\":{\"content\":\"je Zagreb. \u0160to jo\u0161?\"}}],\"id\":\"c1\"}\n\n"
        + "data: {\"choices\":[{\"finish_reason\":\"stop\",\"index\":0,\"delta\":{}}],\"id\":\"c1\"}\n\n"
        + "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":30,\"completion_tokens\":9,\"total_tokens\":39},\"timings\":{\"predicted_per_second\":12.5}}\n\n"
        + "data: [DONE]\n\n";

    static StreamFold read(String s, int step) {
        StreamFold f = new StreamFold();
        for (int i = 0; i < s.length(); i += step) { char[] c = s.substring(i, Math.min(s.length(), i + step)).toCharArray(); f.feed(c, c.length); }
        return f;
    }
    static Map<String, Object> message(String whole) {
        return (Map<String, Object>) ((Map<String, Object>) ((List<Object>) ((Map<String, Object>) Json.parse(whole)).get("choices")).get(0)).get("message");
    }

    @Test public void theSameAnswerHoweverTheWireCutsIt() {
        String one = read(STREAM, STREAM.length()).whole();
        for (int step = 1; step < 90; step++) { StreamFold f = read(STREAM, step); assertTrue(f.ended()); assertEquals("cut every " + step, one, f.whole()); }
        assertEquals("Glavni grad je Zagreb. \u0160to jo\u0161?", message(one).get("content")); assertEquals("hm", message(one).get("reasoning_content"));
        Map<String, Object> o = (Map<String, Object>) Json.parse(one);
        assertEquals("chat.completion", o.get("object")); assertEquals("qwen", o.get("model"));
        assertEquals(30, ((Number) ((Map<String, Object>) o.get("usage")).get("prompt_tokens")).intValue());
        assertEquals(12.5, ((Number) ((Map<String, Object>) o.get("timings")).get("predicted_per_second")).doubleValue(), 0);
    }
    @Test public void theWordsGrowWhileItAnswers() {
        StreamFold f = new StreamFold(); int half = STREAM.indexOf("je Zagreb");
        assertTrue(f.feed(STREAM.substring(0, half).toCharArray(), half)); assertEquals("Glavni grad ", f.words()); assertFalse(f.ended());
        char[] rest = STREAM.substring(half).toCharArray(); f.feed(rest, rest.length);
        assertEquals("only new words are worth a paint", false, f.feed(": x\n".toCharArray(), 4));
    }
    @Test public void aToolCallInPiecesIsOneCall() {
        String s = "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"a1\",\"type\":\"function\",\"function\":{\"name\":\"look_up\",\"arguments\":\"\"}}]}}]}\n"
            + "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"{\\\"q\\\":\"}}]}}]}\n"
            + "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"\\\"rust\\\"}\"}}]}}]}\n"
            + "data: {\"choices\":[{\"index\":0,\"finish_reason\":\"tool_calls\",\"delta\":{}}]}\ndata: [DONE]\n";
        List<Object> calls = (List<Object>) message(read(s, 7).whole()).get("tool_calls");
        assertEquals(1, calls.size());
        Map<String, Object> c = (Map<String, Object>) calls.get(0), fn = (Map<String, Object>) c.get("function");
        assertEquals("a1", c.get("id")); assertEquals("look_up", fn.get("name")); assertEquals("{\"q\":\"rust\"}", fn.get("arguments"));
    }
    @Test public void whatIsNotAStreamComesBackAsItWas() {
        String j = "{\"choices\":[{\"message\":{\"content\":\"x\"}}]}";
        StreamFold f = read(j, 5); assertTrue(f.ended()); assertEquals(j, f.whole());
    }
    @Test public void aServerThatStopsHalfWaySaysSo() {
        assertFalse(read(STREAM.substring(0, STREAM.indexOf("data: {\"choices\":[{\"finish_reason\":\"stop\"")), 11).ended());
        assertTrue(read("data: {\"error\":{\"message\":\"context size\"}}\n", 9).error().contains("context size"));
    }
    @Test public void onlyAChatRequestIsStreamed() {
        Map<String, Object> o = (Map<String, Object>) Json.parse(StreamFold.asked("{\"messages\":[],\"stream\":false,\"max_tokens\":5}"));
        assertEquals(Boolean.TRUE, o.get("stream")); assertEquals(5, ((Number) o.get("max_tokens")).intValue());
        assertNull(StreamFold.asked("{\"prompt\":\"x\"}")); assertNull(StreamFold.asked("not json")); assertNull(StreamFold.asked("{\"messages\":[],\"n\":2}"));
    }
}
