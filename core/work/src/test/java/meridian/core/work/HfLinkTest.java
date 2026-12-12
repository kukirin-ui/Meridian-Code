package meridian.core.work;

import static org.junit.Assert.*;

import java.util.Map;
import org.junit.Test;

public class HfLinkTest {
    @Test public void aLinkToOneModelFileBecomesItsDownloadAddress() {
        HfLink h = HfLink.parse("https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/Qwen3.5-4B-Q4_K_M.gguf?download=true");
        assertEquals("unsloth/Qwen3.5-4B-GGUF", h.repo);
        assertEquals("https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf", h.url);
        assertEquals("Qwen3.5-4B-Q4_K_M.gguf", h.name); assertEquals("gguf", h.kind);
        HfLink l = HfLink.parse("https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm");
        assertEquals("litertlm", l.kind);
        assertEquals("q8.gguf", HfLink.parse("https://huggingface.co/a/b/resolve/0123abcd/sub/dir/q8.gguf").name);
    }

    @Test public void anythingElseIsRefusedWithTheReason() {
        String[][] bad = {
            { "http://huggingface.co/a/b/resolve/main/x.gguf", "huggingface.co" },
            { "https://huggingface.co.evil.com/a/b/resolve/main/x.gguf", "huggingface.co" },
            { "https://huggingface.co/a/b", "huggingface.co" },
            { "https://huggingface.co/a/b/resolve/main/x.safetensors", ".gguf" },
            { "https://huggingface.co/a/b/resolve/main/../x.gguf", "path" },
            { "https://huggingface.co/a/b/resolve/main/m-00001-of-00003.gguf", "parts" },
            { "https://huggingface.co/a/b/resolve/main/mmproj-F16.gguf", "projector" },
            { "https://huggingface.co/a/b/resolve/main/x.gguf'; rm -rf ~;'", "huggingface.co" },
            { null, "huggingface.co" } };
        for (String[] b : bad) {
            try { HfLink.parse(b[0]); fail("accepted " + b[0]); }
            catch (IllegalArgumentException e) { assertTrue(b[0] + ": " + e.getMessage(), e.getMessage().contains(b[1])); }
        }
    }

    @Test public void hfsHeadAnswerPinsTheDownload() {
        Map<String, String> h = Map.of("X-Linked-Size", "2740937888", "X-Linked-ETag", "\"00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4\"");
        assertEquals(2740937888L, HfLink.sizeOf(h)[0]);
        assertEquals("00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4", HfLink.shaOf(h));
        assertNull("a git object id is not a SHA-256", HfLink.shaOf(Map.of("x-linked-etag", "\"3b9a3e4c1f9b\"")));
        assertNull(HfLink.sizeOf(Map.of("Content-Length", "1234")));
        assertNull(HfLink.sizeOf(null));
    }
}
