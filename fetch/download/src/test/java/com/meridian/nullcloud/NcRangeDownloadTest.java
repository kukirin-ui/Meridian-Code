package com.meridian.nullcloud;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public final class NcRangeDownloadTest {
    private HttpServer server;
    private File tempDir;
    private byte[] payload;
    private String payloadSha;

    @Before
    public void setUp() throws Exception {
        tempDir = Files.createTempDirectory("nc-range-test").toFile();
        payload = new byte[128 * 1024 + 321];
        for (int i = 0; i < payload.length; i++) payload[i] = (byte) ((i * 31 + 17) & 0xff);
        payloadSha = sha256(payload);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
    }

    @After
    public void tearDown() {
        if (server != null) server.stop(0);
        deleteTree(tempDir);
    }

    private String url(String path) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + path;
    }

    private static String sha256(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        md.update(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    @Test
    public void resumesPartialFileWith206AndVerifiesSha256() throws Exception {
        int prefixLen = 40960;
        File part = new File(tempDir, "model.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            fos.write(payload, 0, prefixLen);
        }

        AtomicReference<String> seenRange = new AtomicReference<>();
        server.createContext("/model.onnx", exchange -> {
            String range = exchange.getRequestHeaders().getFirst("Range");
            seenRange.set(range);
            if (("bytes=" + prefixLen + "-").equals(range)) {
                byte[] rest = Arrays.copyOfRange(payload, prefixLen, payload.length);
                exchange.getResponseHeaders().add("Content-Range",
                    "bytes " + prefixLen + "-" + (payload.length - 1) + "/" + payload.length);
                exchange.sendResponseHeaders(206, rest.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(rest); }
            } else {
                exchange.sendResponseHeaders(500, -1);
            }
        });

        List<Long> progress = new ArrayList<>();
        NcRangeDownload.download(url("/model.onnx"), tempDir, "model.onnx", payload.length, payloadSha, u -> true, progress::add);

        assertEquals("bytes=" + prefixLen + "-", seenRange.get());
        File dest = new File(tempDir, "model.onnx");
        assertTrue("final file must exist", dest.isFile());
        assertFalse(".part must be gone after rename", part.exists());
        assertArrayEquals(payload, Files.readAllBytes(dest.toPath()));
        assertFalse("progress must be reported", progress.isEmpty());
        assertTrue("first progress must include existing bytes", progress.get(0) >= prefixLen);
        assertEquals(Long.valueOf(payload.length), progress.get(progress.size() - 1));
    }

    @Test
    public void interruptedDownloadPreservesPartAndSecondAttemptResumesToCompletion() throws Exception {
        int cutAt = 32768;
        AtomicInteger calls = new AtomicInteger();
        AtomicReference<String> secondRange = new AtomicReference<>();

        server.createContext("/flaky.onnx", exchange -> {
            int n = calls.incrementAndGet();
            if (n == 1) {
                exchange.sendResponseHeaders(200, payload.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(payload, 0, cutAt);
                    os.flush();
                }
            } else {
                String range = exchange.getRequestHeaders().getFirst("Range");
                secondRange.set(range);
                byte[] rest = Arrays.copyOfRange(payload, cutAt, payload.length);
                exchange.getResponseHeaders().add("Content-Range",
                    "bytes " + cutAt + "-" + (payload.length - 1) + "/" + payload.length);
                exchange.sendResponseHeaders(206, rest.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(rest); }
            }
        });

        try {
            NcRangeDownload.download(url("/flaky.onnx"), tempDir, "flaky.onnx", payload.length, payloadSha, u -> true, null);
            fail("first interrupted download should fail");
        } catch (IOException expected) {
            // expected
        }

        File part = new File(tempDir, "flaky.onnx.part");
        assertTrue(".part must be preserved after mid-stream drop", part.isFile());
        assertEquals(cutAt, part.length());

        NcRangeDownload.download(url("/flaky.onnx"), tempDir, "flaky.onnx", payload.length, payloadSha, u -> true, null);
        assertEquals("bytes=" + cutAt + "-", secondRange.get());
        File dest = new File(tempDir, "flaky.onnx");
        assertTrue(dest.isFile());
        assertArrayEquals(payload, Files.readAllBytes(dest.toPath()));
    }

    @Test
    public void fallsBackTo200OverwriteWhenServerIgnoresRange() throws Exception {
        int prefixLen = 12345;
        File part = new File(tempDir, "fallback.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            byte[] garbage = new byte[prefixLen];
            Arrays.fill(garbage, (byte) 0xAA);
            fos.write(garbage);
        }

        AtomicReference<String> seenRange = new AtomicReference<>();
        server.createContext("/fallback.onnx", exchange -> {
            seenRange.set(exchange.getRequestHeaders().getFirst("Range"));
            exchange.sendResponseHeaders(200, payload.length);
            try (OutputStream os = exchange.getResponseBody()) { os.write(payload); }
        });

        List<Long> progress = new ArrayList<>();
        NcRangeDownload.download(url("/fallback.onnx"), tempDir, "fallback.onnx", payload.length, payloadSha, u -> true, progress::add);

        assertEquals("bytes=" + prefixLen + "-", seenRange.get());
        File dest = new File(tempDir, "fallback.onnx");
        assertTrue(dest.isFile());
        assertArrayEquals(payload, Files.readAllBytes(dest.toPath()));
        assertEquals(Long.valueOf(payload.length), progress.get(progress.size() - 1));
    }

    @Test
    public void recoversFrom416ByDeletingStalePartAndRestartingOnce() throws Exception {
        int prefixLen = 10000;
        File part = new File(tempDir, "r416.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            fos.write(payload, 0, prefixLen);
        }

        AtomicInteger calls = new AtomicInteger();
        List<String> ranges = new ArrayList<>();
        server.createContext("/r416.onnx", exchange -> {
            int n = calls.incrementAndGet();
            ranges.add(exchange.getRequestHeaders().getFirst("Range"));
            if (n == 1) {
                exchange.getResponseHeaders().add("Content-Range", "bytes */" + payload.length);
                exchange.sendResponseHeaders(416, -1);
            } else {
                exchange.sendResponseHeaders(200, payload.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(payload); }
            }
        });

        NcRangeDownload.download(url("/r416.onnx"), tempDir, "r416.onnx", payload.length, payloadSha, u -> true, null);

        assertEquals(2, calls.get());
        assertEquals("bytes=" + prefixLen + "-", ranges.get(0));
        assertNull("retry after 416 must not send Range", ranges.get(1));
        File dest = new File(tempDir, "r416.onnx");
        assertTrue(dest.isFile());
        assertArrayEquals(payload, Files.readAllBytes(dest.toPath()));
    }

    @Test
    public void promotesAlreadyCompleteValidPartWithoutRedownloading() throws Exception {
        File part = new File(tempDir, "complete.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            fos.write(payload);
        }

        AtomicInteger calls = new AtomicInteger();
        server.createContext("/complete.onnx", exchange -> {
            calls.incrementAndGet();
            exchange.sendResponseHeaders(416, -1);
        });

        NcRangeDownload.download(url("/complete.onnx"), tempDir, "complete.onnx", payload.length, payloadSha, u -> true, null);

        assertEquals("should not re-download valid complete .part", 0, calls.get());
        File dest = new File(tempDir, "complete.onnx");
        assertTrue(dest.isFile());
        assertFalse(part.exists());
        assertArrayEquals(payload, Files.readAllBytes(dest.toPath()));
    }

    @Test
    public void rejectsCorruptedContentRangeOn206() throws Exception {
        int prefixLen = 8192;
        String[] badHeaders = {
            null,
            "bytes 0-" + (payload.length - 1) + "/" + payload.length,
            "bytes " + (prefixLen + 1) + "-" + (payload.length - 1) + "/" + payload.length,
            "bytes " + prefixLen + "-" + (prefixLen - 1) + "/" + payload.length,
            "bytes " + prefixLen + "-" + (payload.length - 1) + "/" + (payload.length + 10),
            "bytes */" + payload.length,
            "items " + prefixLen + "-" + (payload.length - 1) + "/" + payload.length
        };

        for (int i = 0; i < badHeaders.length; i++) {
            final String bad = badHeaders[i];
            String fname = "badcr-" + i + ".onnx";
            File part = new File(tempDir, fname + ".part");
            try (FileOutputStream fos = new FileOutputStream(part)) {
                fos.write(payload, 0, prefixLen);
            }
            server.createContext("/" + fname, exchange -> {
                if (bad != null) exchange.getResponseHeaders().add("Content-Range", bad);
                byte[] rest = Arrays.copyOfRange(payload, prefixLen, payload.length);
                exchange.sendResponseHeaders(206, rest.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(rest); }
            });

            try {
                NcRangeDownload.download(url("/" + fname), tempDir, fname, payload.length, payloadSha, u -> true, null);
                fail("must reject bad Content-Range: " + bad);
            } catch (IOException expected) {
                assertFalse("dest must not exist for bad Content-Range: " + bad, new File(tempDir, fname).exists());
                assertEquals("existing .part must remain unmodified", prefixLen, part.length());
            }
        }
    }

    @Test
    public void preservesRangeHeaderAcrossRedirect() throws Exception {
        int prefixLen = 16384;
        File part = new File(tempDir, "redir.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            fos.write(payload, 0, prefixLen);
        }

        AtomicReference<String> targetRange = new AtomicReference<>();
        server.createContext("/redir-start", exchange -> {
            exchange.getResponseHeaders().add("Location", url("/redir-target"));
            exchange.sendResponseHeaders(302, -1);
        });
        server.createContext("/redir-target", exchange -> {
            String range = exchange.getRequestHeaders().getFirst("Range");
            targetRange.set(range);
            byte[] rest = Arrays.copyOfRange(payload, prefixLen, payload.length);
            exchange.getResponseHeaders().add("Content-Range",
                "bytes " + prefixLen + "-" + (payload.length - 1) + "/" + payload.length);
            exchange.sendResponseHeaders(206, rest.length);
            try (OutputStream os = exchange.getResponseBody()) { os.write(rest); }
        });

        NcRangeDownload.download(url("/redir-start"), tempDir, "redir.onnx", payload.length, payloadSha, u -> true, null);

        assertEquals("bytes=" + prefixLen + "-", targetRange.get());
        assertArrayEquals(payload, Files.readAllBytes(new File(tempDir, "redir.onnx").toPath()));
    }

    @Test
    public void stopsAfterSingleRetryWhenServerKeepsReturning416() throws Exception {
        File part = new File(tempDir, "loop416.onnx.part");
        try (FileOutputStream fos = new FileOutputStream(part)) {
            fos.write(payload, 0, 4096);
        }

        AtomicInteger calls = new AtomicInteger();
        server.createContext("/loop416.onnx", exchange -> {
            calls.incrementAndGet();
            exchange.sendResponseHeaders(416, -1);
        });

        try {
            NcRangeDownload.download(url("/loop416.onnx"), tempDir, "loop416.onnx", payload.length, payloadSha, u -> true, null);
            fail("must fail after single 416 retry");
        } catch (IOException expected) {
            assertEquals("must attempt only once with Range and once without", 2, calls.get());
            assertFalse(".part must be deleted on 416", part.exists());
        }
    }

    @Test
    public void deletesPartOnSha256Mismatch() throws Exception {
        byte[] corrupted = Arrays.copyOf(payload, payload.length);
        corrupted[corrupted.length - 1] ^= 0x55;
        server.createContext("/corrupt.onnx", exchange -> {
            exchange.sendResponseHeaders(200, corrupted.length);
            try (OutputStream os = exchange.getResponseBody()) { os.write(corrupted); }
        });

        try {
            NcRangeDownload.download(url("/corrupt.onnx"), tempDir, "corrupt.onnx", payload.length, payloadSha, u -> true, null);
            fail("must reject SHA-256 mismatch");
        } catch (IOException expected) {
            assertFalse("dest must not exist", new File(tempDir, "corrupt.onnx").exists());
            assertFalse("corrupt .part must be deleted", new File(tempDir, "corrupt.onnx.part").exists());
        }
    }

    @Test
    public void respectsNetGateBlock() throws Exception {
        try {
            NcRangeDownload.download(url("/blocked.onnx"), tempDir, "blocked.onnx", payload.length, payloadSha, u -> false, null);
            fail("must refuse when NetGate denies");
        } catch (IOException expected) {
            assertTrue(expected.getMessage().contains("internet is off"));
        }
    }

    @Test
    public void parsesValidAndInvalidContentRangeHeaders() {
        NcRangeDownload.ContentRange cr = NcRangeDownload.ContentRange.parse("bytes 100-199/200");
        assertNotNull(cr);
        assertEquals(100, cr.start);
        assertEquals(199, cr.end);
        assertEquals(200, cr.total);
        assertTrue(cr.matchesResume(100, 200));
        assertFalse(cr.matchesResume(99, 200));
        assertFalse(cr.matchesResume(100, 201));

        assertNull(NcRangeDownload.ContentRange.parse(null));
        assertNull(NcRangeDownload.ContentRange.parse("bytes */200"));
        assertNull(NcRangeDownload.ContentRange.parse("bytes 200-199/300"));
        assertNull(NcRangeDownload.ContentRange.parse("bytes 0-200/200"));
        assertNull(NcRangeDownload.ContentRange.parse("items 0-10/20"));
    }

    @Test
    public void aBodyIsShortUnlessItIsTheWholeResource() {
        assertFalse("200 with all the bytes", NcRangeDownload.bodyShort(200, null, 100, 100));
        assertTrue("200 with fewer bytes than Content-Length", NcRangeDownload.bodyShort(200, null, 100, 60));
        assertFalse("200 without a length (gzip) is not short", NcRangeDownload.bodyShort(200, null, -1, 60));
        assertFalse("206 that is the whole resource", NcRangeDownload.bodyShort(206, "bytes 0-99/100", 100, 100));
        assertTrue("206 that is a part", NcRangeDownload.bodyShort(206, "bytes 0-49/100", 50, 50));
        assertTrue("206 from the middle", NcRangeDownload.bodyShort(206, "bytes 50-99/100", 50, 50));
        assertTrue("206 whole range but fewer bytes read", NcRangeDownload.bodyShort(206, "bytes 0-99/100", 100, 99));
        assertTrue("206 without Content-Range", NcRangeDownload.bodyShort(206, null, 100, 100));
        assertTrue("206 with an unknown total", NcRangeDownload.bodyShort(206, "bytes 0-99/*", 100, 100));
        assertTrue("206 with a broken range", NcRangeDownload.bodyShort(206, "bytes 9-3/100", 100, 100));
    }
}
