package meridian.cloud.complete;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import javax.crypto.KeyGenerator;
import meridian.core.secrets.Secrets;
import org.json.JSONObject;
import org.junit.Test;

/** The old ChatClient against a stand-in provider on this machine ("custom" with an http://127.0.0.1 base). */
public final class ChatClientTest {
    static Secrets keys() throws Exception {
        Map<String, String> m = new HashMap<>();
        KeyGenerator g = KeyGenerator.getInstance("AES"); g.init(256);
        Secrets s = new Secrets(new Secrets.Slots() { public String get(String k) { return m.get(k); } public void put(String k, String v) { m.put(k, v); } public void remove(String k) { m.remove(k); } }, g.generateKey());
        s.putProviderKey("custom", "sk-test-1234567890abc");
        return s;
    }

    @Test public void answersAsTheOldShell() throws Exception {
        String[] got = new String[2];
        HttpServer srv = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        srv.createContext("/v1/chat/completions", x -> {
            got[0] = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8); got[1] = x.getRequestHeaders().getFirst("Authorization");
            String body = got[0].contains("\"bad\"") ? "{\"error\":\"key sk-test-1234567890abc refused\"}"
                : "{\"choices\":[{\"message\":{\"content\":null,\"tool_calls\":[{\"function\":{\"name\":\"calculate\",\"arguments\":\"{\\\"e\\\":1}\"}}]}}],\"usage\":{\"prompt_tokens\":1000000,\"completion_tokens\":1000000}}";
            byte[] b = body.getBytes(StandardCharsets.UTF_8); x.sendResponseHeaders(got[0].contains("\"bad\"") ? 403 : 200, b.length); x.getResponseBody().write(b); x.close();
        });
        srv.start();
        try {
            ChatClient c = new ChatClient(keys(), () -> false);
            String base = "http://127.0.0.1:" + srv.getAddress().getPort() + "/v1/";
            JSONObject r = new JSONObject(c.completeWithTools("{\"provider\":\"custom\",\"baseUrl\":\"" + base + "chat/completions\",\"model\":\"m\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"tools\":[]}"));
            assertTrue(r.toString(), r.getBoolean("ok")); assertEquals("", r.getString("content"));
            assertEquals("call_0", r.getJSONArray("tool_calls").getJSONObject(0).getString("id")); assertEquals("{\"e\":1}", r.getJSONArray("tool_calls").getJSONObject(0).getString("arguments"));
            assertEquals(0.75, r.getDouble("costUsd"), 1e-9); assertEquals("Bearer sk-test-1234567890abc", got[1]);
            assertEquals(0.4, new JSONObject(got[0]).getDouble("temperature"), 0);
            JSONObject e = new JSONObject(c.complete("{\"provider\":\"custom\",\"baseUrl\":\"" + base + "\",\"model\":\"bad\",\"messages\":[{\"role\":\"user\",\"content\":\"x\"}]}"));
            assertEquals("http-403", e.getString("error")); assertEquals("{\"error\":\"key [redacted] refused\"}", e.getString("message"));
            JSONObject cap = new JSONObject(c.complete("{\"provider\":\"custom\",\"baseUrl\":\"" + base + "\",\"model\":\"m\",\"maxUsdPerTurn\":0.5,\"messages\":[{\"role\":\"user\",\"content\":\"x\"}]}"));
            assertTrue(cap.getBoolean("capExceeded")); assertEquals("This turn exceeded your per-turn cost cap ($0.5). Reply kept; raise the cap or use a cheaper model.", cap.getString("warning"));
        } finally { srv.stop(0); }
    }

    @Test public void productionNetworkAndOnlinePoliciesApplyToDirectAgentRequests() throws Exception {
        String external = "{\\"provider\\":\\"custom\\",\\"baseUrl\\":\\"https://api.example.com/v1\\",\\"model\\":\\"m\\",\\"messages\\":[{\\"role\\":\\"user\\",\\"content\\":\\"hi\\"}]}";
        ChatClient networkOff = new ChatClient(keys(), () -> false, url -> false, url -> false, () -> true);
        assertEquals("offline", new JSONObject(networkOff.complete(external)).getString("error"));
        ChatClient onlineOff = new ChatClient(keys(), () -> false, url -> true, url -> false, () -> false);
        assertEquals("online-off", new JSONObject(onlineOff.complete(external)).getString("error"));
        String local = "{\\"provider\\":\\"custom\\",\\"baseUrl\\":\\"http://127.0.0.1:8080/v1\\",\\"model\\":\\"m\\",\\"messages\\":[]}";
        ChatClient localAllowed = new ChatClient(keys(), () -> false, url -> true, url -> true, () -> false);
        assertEquals("bad-messages", new JSONObject(localAllowed.complete(local)).getString("error"));
    }

    @Test public void refusalsAsTheOldShell() throws Exception {
        ChatClient c = new ChatClient(keys(), () -> false);
        assertEquals("vpn-required", new JSONObject(c.complete("{\"vpnOnly\":true}")).getString("error"));
        assertEquals("bad-provider", new JSONObject(c.complete("{\"provider\":\"anthropic\"}")).getString("error"));
        assertEquals("no-key", new JSONObject(c.complete("{\"provider\":\"groq\"}")).getString("error"));
        assertEquals("bad-url", new JSONObject(c.complete("{\"provider\":\"custom\",\"baseUrl\":\"http://evil.example/v1\"}")).getString("error"));
        assertEquals("bad-messages", new JSONObject(c.complete("{\"provider\":\"custom\",\"baseUrl\":\"https://x.org/v1\",\"model\":\"m\",\"messages\":[]}")).getString("error"));
        assertEquals("fail", new JSONObject(c.complete("not json")).getString("error"));
        assertEquals("openai/gpt-oss-120b", meridian.cloud.platforms.Providers.model("groq", "qwen/qwen3-32b"));
        assertEquals("mistral-small-2603", meridian.cloud.platforms.Providers.model("mistral", " "));
    }
}
