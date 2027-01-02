package meridian.core.google;

import static org.junit.Assert.*;

import java.util.Map;

import org.junit.Test;

import meridian.kernel.json.Json;

public class GoogleFamilyTest {
    private static Map<?, ?> j(String s) { return (Map<?, ?>) Json.parse(s); }
    @Test public void everyToolAsksOneEngine() {
        Map<String, Object> q = GoogleFamily.request("fix_code", j("{\"lang\":\"c\",\"code\":\"int main(){\",\"error\":\"expected }\"}")); assertEquals("repair", q.get("engine")); assertEquals("fix", q.get("ask"));
        assertEquals("{\"cmd\":\"./main\",\"build\":\"clang main.c -o main -lm\"}", Json.json(((Map<?, ?>) q.get("input")).get("run")));
        assertEquals("code", GoogleFamily.request("run_code", j("{\"lang\":\"python\",\"code\":\"print(1)\"}")).get("ask")); assertEquals("case", GoogleFamily.request("lab_case", j("{\"text\":\"boot loop\"}")).get("ask"));
        assertNotNull(GoogleFamily.request("run_code", j("{\"lang\":\"bash\",\"code\":\"rm -rf /\"}")).get("why")); assertNotNull(GoogleFamily.request("run_command", j("{}")).get("why")); assertNotNull(GoogleFamily.request("find_cause", j("{}")).get("why"));
    }
    @Test public void aRepairThatDidNotRunIsNeverCalledOne() {
        String files = "\"files\":[{\"path\":\"main.py\",\"text\":\"print(2)\"}]";
        assertTrue(String.valueOf(GoogleFamily.answer("fix_code", j("{\"state\":\"done\",\"verdict\":\"pass\",\"output\":{" + files + "}}")).get("text")).contains("print(2)"));
        String no = String.valueOf(GoogleFamily.answer("fix_code", j("{\"state\":\"done\",\"verdict\":\"fail\",\"output\":{" + files + "}}")).get("text")); assertTrue(no.startsWith("Not repaired")); assertFalse(no.contains("print(2)"));
        assertEquals("Parallel is closed", GoogleFamily.answer("run_code", j("{\"state\":\"failed\",\"output\":null,\"why\":\"Parallel is closed\"}")).get("why"));
        assertTrue(String.valueOf(GoogleFamily.answer("find_cause", j("{\"state\":\"done\",\"output\":{\"summary\":\"A null.\",\"fixes\":[{\"title\":\"Check it\"}]}}")).get("text")).contains("To do: Check it"));
        assertEquals("AAAA", GoogleFamily.answer("make_picture", j("{\"state\":\"done\",\"output\":{\"png\":\"AAAA\"}}")).get("png"));
    }
}
