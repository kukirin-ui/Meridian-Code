package meridian.kernel.json;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;

public class JsonTest {
    @SuppressWarnings("unchecked")
    @Test public void writerEscapesUnpairedSurrogatesAndPreservesPairs() {
        char high = (char) 0xD800, low = (char) 0xDC00;
        String key = "before-" + high + "-after";
        String value = "left-" + low + "-emoji-" + new String(Character.toChars(0x1F600));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put(key, value);

        String json = Json.json(input);
        assertTrue(json.contains("\\ud800"));
        assertTrue(json.contains("\\udc00"));
        assertTrue(json.contains(new String(Character.toChars(0x1F600))));
        assertEquals(-1, json.indexOf(high));
        assertEquals(-1, json.indexOf(low));
        assertEquals(json, new String(json.getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8));
        assertEquals(input, Json.parse(json));
        assertEquals(json, Json.json(Json.parse(json)));
    }
}
