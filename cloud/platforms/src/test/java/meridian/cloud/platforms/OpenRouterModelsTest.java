package meridian.cloud.platforms;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

/** The old openRouterModels' answers, against a local server standing in for OpenRouter. */
public final class OpenRouterModelsTest {
    static HttpServer serve(int code, String body, String[] auth) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/", x -> { auth[0] = x.getRequestHeaders().getFirst("Authorization"); byte[] b = body.getBytes(StandardCharsets.UTF_8); x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close(); });
        s.start(); return s;
    }

    @Test public void answersAsTheOldShell() throws Exception {
        assertEquals("{\"ok\":false,\"error\":\"no-key\"}", OpenRouterModels.fetch(""));
        String[] auth = new String[1];
        StringBuilder many = new StringBuilder("{\"data\":[{\"id\":\"\"},{\"name\":\"x\"},");
        for (int i = 0; i < 100; i++) many.append(i > 0 ? "," : "").append("{\"id\":\"m").append(i).append("\"").append(i == 1 ? ",\"name\":\"Model One\"" : "").append("}");
        many.append("]}");
        HttpServer s = serve(200, many.toString(), auth);
        try {
            String r = OpenRouterModels.fetch("http://127.0.0.1:" + s.getAddress().getPort() + "/", "sk-or");
            assertEquals("Bearer sk-or", auth[0]);
            assertTrue(r, r.startsWith("{\"ok\":true,\"models\":[{\"id\":\"m0\",\"name\":\"m0\"},{\"id\":\"m1\",\"name\":\"Model One\"}"));
            assertTrue(r.contains("\"m79\"")); assertFalse(r.contains("\"m80\""));
        } finally { s.stop(0); }
        s = serve(401, "{\"error\":\"bad key\"}", auth);
        try { assertEquals("{\"ok\":false,\"error\":\"http\"}", OpenRouterModels.fetch("http://127.0.0.1:" + s.getAddress().getPort() + "/", "k")); } finally { s.stop(0); }
        s = serve(200, "<html>", auth);
        try { assertEquals("{\"ok\":false,\"error\":\"fail\"}", OpenRouterModels.fetch("http://127.0.0.1:" + s.getAddress().getPort() + "/", "k")); } finally { s.stop(0); }
    }
}
