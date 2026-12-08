package meridian.fetch.page;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

/** The old meshReadPage and webGet against a local server (the host rule is checked on its own). */
public final class PageReaderTest {
    static HttpServer serve() throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/page", x -> reply(x, 200, "text/html", "<html><head><style>p{}</style><script>var a='<b>';</script></head><body><p>Hello</p>\n\n<b>world</b></body></html>"));
        s.createContext("/bin", x -> reply(x, 200, "image/png", "PNG"));
        s.createContext("/gone", x -> reply(x, 404, "text/plain", "no"));
        s.createContext("/empty", x -> reply(x, 200, "text/html", "<p> </p>"));
        s.createContext("/q", x -> reply(x, 200, "application/json", "{\"h\":\"" + x.getRequestHeaders().getFirst("X-Key") + "\"}"));
        s.start(); return s;
    }
    static void reply(com.sun.net.httpserver.HttpExchange x, int code, String ct, String body) throws java.io.IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8); x.getResponseHeaders().set("Content-Type", ct); x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close();
    }

    @Test public void readsTextAsTheOldShell() throws Exception {
        HttpServer s = serve(); String base = "http://127.0.0.1:" + s.getAddress().getPort();
        try {
            assertEquals("Hello world", PageReader.read(base + "/page", h -> true));
            assertEquals("That page is not text.", PageReader.read(base + "/bin", h -> true));
            assertEquals("That page returned 404.", PageReader.read(base + "/gone", h -> true));
            assertEquals("The page was empty.", PageReader.read(base + "/empty", h -> true));
            assertEquals(PageReader.CANNOT, PageReader.read(base + "/page"));
            assertEquals(PageReader.CANNOT, PageReader.read("ftp://x.org/"));
            assertEquals(PageReader.CANNOT, PageReader.read("https://" + "a".repeat(300) + ".org/"));
            assertEquals("{\"h\":\"k1\"}", WebGet.get(base + "/q", "X-Key", "k1", new String[] { base + "/" }));
            assertEquals("ERR HTTP 404", WebGet.get(base + "/gone", "", "", new String[] { base + "/" }));
            assertEquals("ERR host not allowed", WebGet.get(base + "/q", "", ""));
            assertEquals("ERR no url", WebGet.get(null, "", ""));
        } finally { s.stop(0); }
    }

    @Test public void onlyPublicHosts() {
        for (String h : new String[] { "example.org", "172.32.0.1", "8.8.8.8", "a.b" }) assertTrue(h, PageReader.publicHost(h));
        for (String h : new String[] { null, "", "localhost", "intranet", "printer.local", "0.0.0.0", "127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.1.1", "172.16.0.1", "172.31.9.9" })
            assertFalse(h, PageReader.publicHost(h));
    }

    @Test public void textKeepsAtMost4000() { assertEquals(4000, PageReader.text("x".repeat(5000)).length()); }
}
