package meridian.engine.modelstore;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import java.io.File;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old shell's Hugging Face search and file list, against a stand-in server. */
public final class HfClientTest {
    static final String SHA = "a".repeat(64);

    static HttpServer serve(String[] seen) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/api/models", x -> {
            String p = x.getRequestURI().toString(); seen[0] = p; seen[1] = x.getRequestHeaders().getFirst("Authorization");
            String body;
            if (p.startsWith("/api/models?")) body = "[{\"id\":\"org/Model-GGUF\",\"downloads\":9,\"likes\":2,\"gated\":\"auto\"},{\"modelId\":\"org/Other\",\"private\":true},{\"id\":\"bad name\"},{\"id\":\"org/Free\",\"gated\":false}]";
            else if (p.startsWith("/api/models/org/Model-GGUF/tree")) body = "["
                + "{\"type\":\"file\",\"path\":\"m-Q8_0.gguf\",\"size\":10,\"lfs\":{\"size\":8000000000,\"oid\":\"" + SHA + "\"}},"
                + "{\"type\":\"file\",\"path\":\"m-Q4_K_M.gguf\",\"lfs\":{\"size\":2000000000,\"oid\":\"" + SHA + "\"}},"
                + "{\"type\":\"file\",\"path\":\"mmproj-F16.gguf\",\"lfs\":{\"size\":5}},"
                + "{\"type\":\"file\",\"path\":\"README.md\",\"size\":5},"
                + "{\"type\":\"directory\",\"path\":\"x.gguf\"},"
                + "{\"type\":\"file\",\"path\":\"big/m-F16-00002-of-00002.gguf\",\"lfs\":{\"size\":300}},"
                + "{\"type\":\"file\",\"path\":\"big/m-F16-00001-of-00002.gguf\",\"lfs\":{\"size\":200}}]";
            else { x.sendResponseHeaders(401, -1); x.close(); return; }
            byte[] b = body.getBytes(StandardCharsets.UTF_8); x.sendResponseHeaders(200, b.length); x.getResponseBody().write(b); x.close();
        });
        s.start(); return s;
    }

    @Test public void searchAndFilesAsTheOldShell() throws Exception {
        HfClient.TEST_HTTP = true; String[] seen = new String[2];
        HttpServer s = serve(seen); String base = "http://127.0.0.1:" + s.getAddress().getPort() + "/";
        try {
            List<Map<String, Object>> r = HfClient.search(base, " qwen 3 ", "tok");
            assertEquals("/api/models?filter=gguf&sort=downloads&direction=-1&limit=30&search=qwen+3", seen[0]);
            assertNull("the token goes only to huggingface.co", seen[1]);
            assertEquals(2, r.size());
            assertEquals("{\"id\":\"org/Model-GGUF\",\"downloads\":9,\"likes\":2,\"gated\":true,\"page\":\"https://huggingface.co/org/Model-GGUF\"}", Json.json(r.get(0)));
            assertEquals(Boolean.FALSE, r.get(1).get("gated"));

            List<HfClient.File1> f = HfClient.files(base, "org/Model-GGUF", "", 8L << 30);
            assertEquals(3, f.size());
            assertEquals("big/m-F16-00001-of-00002.gguf", f.get(0).path); assertEquals(500, f.get(0).bytes); assertEquals(2, f.get(0).parts);
            assertEquals("big/m-F16-00002-of-00002.gguf", f.get(0).partFiles.get(1).path); assertEquals("F16", f.get(0).quant);
            assertEquals("Q4_K_M", f.get(1).quant); assertEquals("fits", f.get(1).fit); assertTrue(f.get(1).recommended);
            assertEquals("too_big", f.get(2).fit); assertFalse(f.get(2).recommended);
            File dir = Files.createTempDirectory("hf").toFile();
            Files.write(new File(dir, "m-F16-00001-of-00002.gguf").toPath(), new byte[200]);
            Files.write(new File(dir, "m-F16-00002-of-00002.gguf.part").toPath(), new byte[50]);
            List<Object> j = HfClient.filesJson(base, f, dir);
            String s0 = Json.json(j.get(0));
            assertTrue(s0, s0.startsWith("{\"repo\":\"org/Model-GGUF\",\"path\":\"big/m-F16-00001-of-00002.gguf\",\"name\":\"m-F16-00001-of-00002.gguf\",\"bytes\":500,"));
            assertTrue(s0, s0.contains("\"partFiles\":[") && s0.endsWith("\"downloaded\":false,\"partialBytes\":250}"));
            try { HfClient.files(base, "org/Gated", "", 1); fail(); } catch (java.io.IOException e) { assertEquals("Gated or private model (HTTP 401): accept its licence on huggingface.co and add your token", e.getMessage()); }
            try { HfClient.files(base, "../x", "", 1); fail(); } catch (IllegalArgumentException e) { assertEquals("Bad repository name", e.getMessage()); }
        } finally { s.stop(0); HfClient.TEST_HTTP = false; }
    }

    @Test public void theSmallRules() {
        assertEquals("tight", HfClient.fit(1, 0));
        assertEquals("fits", HfClient.fit(1L << 30, 8L << 30)); assertEquals("tight", HfClient.fit(5L << 30, 8L << 30)); assertEquals("too_big", HfClient.fit(7L << 30, 8L << 30));
        assertEquals("IQ4_XS", HfClient.quant("x-iq4_xs.gguf")); assertEquals("F16", HfClient.quant("x.fp16.gguf")); assertEquals("unknown", HfClient.quant("x.gguf"));
        assertEquals("_.hidden.gguf", HfClient.fileName("a/.hidden.gguf")); assertEquals("a_b.gguf", HfClient.fileName("x/a b.gguf"));
        assertEquals("a%20b/c%2Bd.gguf", HfClient.encodePath("a b/c+d.gguf"));
        assertFalse(HfClient.ggufPath("a/../b.gguf")); assertFalse(HfClient.ggufPath("/a.gguf")); assertTrue(HfClient.ggufPath("a/B.GGUF"));
    }

    /** A dropped line, a body that changes, a server that ignores a range, a refused resume, and a body over 8 MiB. */
    @Test public void aServerThatDropsChangesIgnoresRangeOrSendsTooMuch() throws Exception {
        HfClient.TEST_HTTP = true;
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int[] flip = new int[1];
        String[] range = new String[1];
        s.createContext("/drop", x -> {
            x.sendResponseHeaders(200, 40);
            x.getResponseBody().write("hello".getBytes(StandardCharsets.UTF_8));
            x.close();
        });
        s.createContext("/flip", x -> {
            byte[] b = (flip[0]++ == 0 ? "aaaa" : "bbbb").getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(200, b.length);
            x.getResponseBody().write(b);
            x.close();
        });
        s.createContext("/range", x -> {
            range[0] = x.getRequestHeaders().getFirst("Range");
            byte[] b = "FULLBODY".getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(200, b.length);
            x.getResponseBody().write(b);
            x.close();
        });
        s.createContext("/refuse", x -> { x.sendResponseHeaders(416, -1); x.close(); });
        s.createContext("/huge", x -> {
            int n = 0x800000 + 1;
            x.sendResponseHeaders(200, n);
            byte[] b = new byte[65536];
            java.io.OutputStream o = x.getResponseBody();
            int left = n;
            while (left > 0) { int w = Math.min(b.length, left); o.write(b, 0, w); left -= w; }
            x.close();
        });
        s.start();
        String base = "http://127.0.0.1:" + s.getAddress().getPort();
        try {
            String drop = HfClient.get(base + "/drop", "");
            assertEquals("hello", drop);
            assertTrue(drop.length() < 40);
            assertEquals("aaaa", HfClient.get(base + "/flip", ""));
            assertEquals("bbbb", HfClient.get(base + "/flip", ""));
            HttpURLConnection c = HfClient.open(4, base + "/range", "", "GET");
            try (java.io.InputStream in = c.getInputStream()) {
                assertEquals("bytes=4-", range[0]);
                assertEquals("FULLBODY", new String(in.readAllBytes(), StandardCharsets.UTF_8));
            } finally { c.disconnect(); }
            try { HfClient.open(4, base + "/refuse", "", "GET"); fail(); }
            catch (java.io.IOException e) { assertEquals("Server refused resume; delete the partial file and retry", e.getMessage()); }
            try { HfClient.get(base + "/huge", ""); fail(); }
            catch (java.io.IOException e) { assertEquals("Response too large", e.getMessage()); }
        } finally { s.stop(0); HfClient.TEST_HTTP = false; }
    }
}
