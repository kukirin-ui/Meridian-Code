package meridian.checks.health;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.Test;

public class PortProbeTest {
    static HttpServer serve(int code, String body) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/health", x -> { byte[] b = body.getBytes(StandardCharsets.UTF_8); x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close(); });
        s.start(); return s;
    }

    @Test public void readyLoadingAndBroken() throws Exception {
        HttpServer ok = serve(200, "{\"status\":\"ok\"}"), loading = serve(503, "{\"error\":{\"code\":503,\"message\":\"Loading model\"}}"), bad = serve(500, "boom\nllama: out of memory");
        try {
            SelfCheck.Port a = PortProbe.probe(PortProbe.JDK, ok.getAddress().getPort(), "Main model", true);
            assertTrue(a.up);
            SelfCheck.Port b = PortProbe.probe(PortProbe.JDK, loading.getAddress().getPort(), "Helper model", true);
            assertFalse(b.up); assertTrue(b.loading);
            SelfCheck.Port c = PortProbe.probe(PortProbe.JDK, bad.getAddress().getPort(), "Judge model", true);
            assertFalse(c.up); assertFalse(c.loading); assertEquals("HTTP 500: llama: out of memory", c.err);
            SelfCheck.Facts f = SelfCheckTest.healthy(); f.ports = List.of(a, b, c);
            List<SelfCheck.Finding> out = SelfCheck.look(f);
            assertEquals("loading is not down; the broken one is", 1, out.size());
            assertEquals("world:" + c.port, out.get(0).id);
        } finally { ok.stop(0); loading.stop(0); bad.stop(0); }
    }

    @Test public void nobodyListening() throws Exception {
        int free; try (ServerSocket s = new ServerSocket(0)) { free = s.getLocalPort(); }
        SelfCheck.Port p = PortProbe.probe(PortProbe.JDK, free, "Spare", true);
        assertFalse(p.up); assertTrue(p.err, p.err.startsWith("ConnectException"));
    }
}
