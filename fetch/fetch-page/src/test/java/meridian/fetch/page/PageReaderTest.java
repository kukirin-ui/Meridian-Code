package meridian.fetch.page;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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
        s.createContext("/redirect-ok", x -> { x.getResponseHeaders().set("Location", "/page"); x.sendResponseHeaders(302, -1); x.close(); });
        s.createContext("/redirect-private", x -> { x.getResponseHeaders().set("Location", "http://10.0.0.1/"); x.sendResponseHeaders(302, -1); x.close(); });
        s.createContext("/redirect-search", x -> { x.getResponseHeaders().set("Location", "https://evil.example/"); x.sendResponseHeaders(302, -1); x.close(); });
        s.start(); return s;
    }
    static void reply(com.sun.net.httpserver.HttpExchange x, int code, String ct, String body) throws java.io.IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8); x.getResponseHeaders().set("Content-Type", ct); x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close();
    }

    @Test public void readsThePageAndSaysWhyNot() throws Exception {
        HttpServer s = serve(); String base = "http://127.0.0.1:" + s.getAddress().getPort();
        try {
            assertEquals("<html><head></head><body><p>Hello</p>\n\n<b>world</b></body></html>", PageReader.read(base + "/page", h -> true));
            assertEquals("That page is not text.", PageReader.read(base + "/bin", h -> true));
            assertEquals("That page returned 404.", PageReader.read(base + "/gone", h -> true));
            assertEquals("The page was empty.", PageReader.read(base + "/empty", h -> true));
            assertTrue(PageReader.read(base + "/redirect-ok", h -> true).contains("<p>Hello</p>"));
            assertEquals(PageReader.CANNOT, PageReader.read(base + "/redirect-private", h -> !"10.0.0.1".equals(h)));
            assertEquals(PageReader.CANNOT, PageReader.read(base + "/page"));
            assertEquals(PageReader.CANNOT, PageReader.read("ftp://x.org/"));
            assertEquals(PageReader.CANNOT, PageReader.read("https://" + "a".repeat(300) + ".org/"));
            assertEquals("{\"h\":\"k1\"}", WebGet.get(base + "/q", "X-Key", "k1", new String[] { base + "/" }));
            assertEquals("ERR HTTP 404", WebGet.get(base + "/gone", "", "", new String[] { base + "/" }));
            assertEquals("ERR host not allowed", WebGet.get(base + "/q", "", ""));
            assertEquals("ERR host not allowed", WebGet.get(base + "/redirect-search", "", "", new String[] { base + "/" }));
            assertTrue(WebGet.get(base + "/q", "X-Key", "configured", new String[0], base).contains("configured"));
            assertTrue(WebGet.get(base + "/q", "X-Key", "template", new String[0], base + "/search?q={q}").contains("template"));
            assertEquals("ERR host not allowed", WebGet.get(base + "/redirect-search", "", "", new String[0], base));
            assertEquals("ERR host not allowed", WebGet.get(base + "/q", "", "", new String[0], base.replace("127.0.0.1", "localhost")));
            assertEquals("ERR no url", WebGet.get(null, "", ""));
        } finally { s.stop(0); }
    }

    @Test public void aPageKeepsItsLettersAndLosesItsPrograms() {
        String jp = "\u7f85\u751f\u9580", h = "<html><head><meta http-equiv=\"Content-Type\" content=\"text/html;charset=Shift_JIS\"></head><p>" + jp + "</p></html>"; byte[] b = h.getBytes(java.nio.charset.Charset.forName("Shift_JIS"));
        assertTrue(new String(b, PageReader.charset("text/html", b)).contains(jp));
        assertEquals("windows-1250", PageReader.charset("text/html; charset=windows-1250", b).name()); assertEquals(StandardCharsets.UTF_8, PageReader.charset("text/html; charset=nobody-knows", b)); assertEquals(StandardCharsets.UTF_8, PageReader.charset(null, new byte[0]));
        assertEquals("<p>a</p><script type=\"application/ld+json\">{\"@type\":\"Recipe\"}</script><styled>b</styled>", PageReader.page("<p>a</p><!-- c > d --><script>if (1 < 2) x('</p>')</script><SVG><path/></SVG><script type=\"application/ld+json\">{\"@type\":\"Recipe\"}</script><styled>b</styled>"));
        assertEquals("", PageReader.page("<p> </p><script>x()</script>")); assertEquals("1 < 2 and more", PageReader.page("1 < 2 and more"));
    }
    @Test public void onlyPublicHosts() {
        for (String h : new String[] { "example.org", "172.32.0.1", "8.8.8.8", "a.b" }) assertTrue(h, PageReader.publicHost(h));
        assertTrue("2606:4700:4700::1111", PageReader.publicHost("2606:4700:4700::1111"));
        assertTrue("[2606:4700:4700::1111]", PageReader.publicHost("[2606:4700:4700::1111]"));
        for (String h : new String[] { null, "", "localhost", "intranet", "printer.local", "0.0.0.0", "127.0.0.1", "10.1.2.3", "100.64.0.1", "192.0.2.1", "192.168.1.1", "169.254.1.1", "172.16.0.1", "172.31.9.9", "198.18.0.1", "203.0.113.1", "::1" })
            assertFalse(h, PageReader.publicHost(h));
    }


    private static void slow(com.sun.net.httpserver.HttpExchange x, CountDownLatch entered) throws java.io.IOException {
        x.getResponseHeaders().set("Content-Type", "text/plain");
        x.sendResponseHeaders(200, 0);
        try {
            x.getResponseBody().write("start".getBytes(StandardCharsets.UTF_8));
            x.getResponseBody().flush();
            entered.countDown();
            while (true) {
                try { Thread.sleep(100); } catch (InterruptedException ignored) { }
                x.getResponseBody().write("still-reading".getBytes(StandardCharsets.UTF_8));
                x.getResponseBody().flush();
            }
        } catch (java.io.IOException closed) {
        } finally { x.close(); }
    }

    @Test public void pageReaderCancellationClosesActiveRead() throws Exception {
        CountDownLatch entered = new CountDownLatch(1);
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/slow", x -> slow(x, entered)); s.start();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        FetchCancellation cancellation = new FetchCancellation();
        try {
            String url = "http://127.0.0.1:" + s.getAddress().getPort() + "/slow";
            Future<String> result = pool.submit(() -> PageReader.read(url, h -> true, cancellation));
            assertTrue("server received request", entered.await(3, TimeUnit.SECONDS));
            cancellation.cancel();
            assertEquals(PageReader.CANNOT, result.get(3, TimeUnit.SECONDS));
            assertTrue(cancellation.isCancelled());
        } finally { cancellation.cancel(); pool.shutdownNow(); s.stop(0); }
    }

    @Test public void webGetCancellationClosesActiveRead() throws Exception {
        CountDownLatch entered = new CountDownLatch(1);
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/slow", x -> slow(x, entered)); s.start();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        FetchCancellation cancellation = new FetchCancellation();
        try {
            String base = "http://127.0.0.1:" + s.getAddress().getPort() + "/";
            Future<String> result = pool.submit(() -> WebGet.get(base + "slow", "", "", new String[] { base }, cancellation));
            assertTrue("server received request", entered.await(3, TimeUnit.SECONDS));
            cancellation.cancel();
            assertEquals("ERR cancelled", result.get(3, TimeUnit.SECONDS));
            assertTrue(cancellation.isCancelled());
        } finally { cancellation.cancel(); pool.shutdownNow(); s.stop(0); }
    }

    @Test public void preCancelledOperationsDoNotStart() {
        FetchCancellation cancellation = new FetchCancellation();
        cancellation.cancel();
        assertEquals(PageReader.CANNOT, PageReader.read("not a url", h -> true, cancellation));
        assertEquals("ERR cancelled", WebGet.get("https://api.search.brave.com/", "", "", cancellation));
    }

    @Test public void aLongPageComesWhole() { assertEquals(300007, PageReader.page("<p>" + "x".repeat(300000) + "</p>").length()); }
}
