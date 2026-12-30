package meridian.core.work;

import static org.junit.Assert.*;
import org.junit.Test;

public class SuitedTest {
    @Test public void miniCpmAlwaysThinksAndNobodyElseIsTouched() {
        String b = "{\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":40,\"chat_template_kwargs\":{\"enable_thinking\": false},\"reasoning_effort\":\"none\"}";
        assertEquals("{\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":640,\"chat_template_kwargs\":{\"enable_thinking\":true}}", ModelFacts.suited(b, "MiniCPM5-15B-A2.5B-Q4_K_M.gguf"));
        assertEquals("{\"chat_template_kwargs\":{\"enable_thinking\":true},\"messages\":[]}", ModelFacts.suited("{\"messages\":[]}", "minicpm5-1b"));
        assertEquals(b, ModelFacts.suited(b, "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"));
        String g = b.replace("\"max_tokens\"", "\"grammar\":\"root\",\"max_tokens\""); assertEquals(g, ModelFacts.suited(g, "MiniCPM5-15B"));
    }
}
