package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

public final class ModelPinTest {
    private static final String SHA = "c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108";
    private static final String URL = "https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B.litertlm";

    @Test public void aPinBecomesOneQuotedCommand() {
        String s = ModelPin.script("Qwen3-0.6B.litertlm", URL, SHA, 613722264L);
        assertEquals("sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/start-port/script/fetch-model.sh\" "
            + "'Qwen3-0.6B.litertlm' '" + URL + "' '" + SHA + "' 613722264 \"$HOME/models/Qwen3-0.6B.litertlm\"", s);
        assertTrue(s.indexOf("'$(") < 0);
    }

    @Test public void aQuoteOrAPathCannotBecomeACommand() {
        String[][] bad = {
            { "a'b", URL, SHA },
            { "../x.litertlm", URL, SHA },
            { "Qwen3-0.6B.litertlm", "https://example.com/a'b", SHA },
            { "Qwen3-0.6B.litertlm", "http://example.com/a", SHA },
            { "Qwen3-0.6B.litertlm", URL, "abc" },
        };
        for (String[] row : bad) {
            try { ModelPin.script(row[0], row[1], row[2], 10); fail(row[0]); }
            catch (IllegalArgumentException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        }
        try { ModelPin.script("Qwen3-0.6B.litertlm", URL, SHA, 0); fail("size"); }
        catch (IllegalArgumentException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
    }
}
