package meridian.update.release;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.Test;

public class ResumableFetchTest {
    @Test public void olderReleasePartialFileStartsOverInsteadOfAppendingNewRelease() throws Exception {
        File dir = Files.createTempDirectory("resfetch-rel").toFile();
        File target = new File(dir, "meridian-chat.apk");
        // Half-finished bytes from release v1
        byte[] oldPartial = "OLD_V1_HALF".getBytes("UTF-8");
        Files.write(target.toPath(), oldPartial);

        byte[] newFull = "NEW_V2_COMPLETE_PAYLOAD_BYTES".getBytes("UTF-8");
        List<Long> ranges = new ArrayList<>();

        ResumableFetch.fetch(
            "https://example.invalid/v2/meridian-chat.apk",
            "release-v2-sha",
            target,
            newFull.length,
            url -> {},
            () -> false,
            null,
            (url, rangeFrom) -> {
                ranges.add(rangeFrom);
                return new ResumableFetch.Response() {
                    @Override public int statusCode() { return rangeFrom > 0 ? 206 : 200; }
                    @Override public InputStream body() {
                        int off = (int) Math.min(rangeFrom, newFull.length);
                        return new ByteArrayInputStream(newFull, off, newFull.length - off);
                    }
                    @Override public void disconnect() {}
                };
            }
        );

        assertEquals("must start from 0 for a different release", Arrays.asList(0L), ranges);
        assertArrayEquals("file must contain only v2 bytes", newFull, Files.readAllBytes(target.toPath()));
    }

    @Test public void http416ResetsAndRetriesFromZeroWithoutGettingStuck() throws Exception {
        File dir = Files.createTempDirectory("resfetch-416").toFile();
        File target = new File(dir, "meridian-chat.apk");
        Files.write(target.toPath(), "PARTIAL".getBytes("UTF-8"));
        // Write matching meta if fixed version expects it, or simulate same release
        File meta = new File(dir, "meridian-chat.apk.meta");
        Files.write(meta.toPath(), "rel-1".getBytes("UTF-8"));

        byte[] payload = "FRESH_BYTES".getBytes("UTF-8");
        List<Long> ranges = new ArrayList<>();
        AtomicInteger calls = new AtomicInteger();

        ResumableFetch.fetch(
            "https://example.invalid/meridian-chat.apk",
            "rel-1",
            target,
            0, // unknown size
            url -> {},
            () -> false,
            null,
            (url, rangeFrom) -> {
                ranges.add(rangeFrom);
                int c = calls.incrementAndGet();
                return new ResumableFetch.Response() {
                    @Override public int statusCode() { return (c == 1 && rangeFrom > 0) ? 416 : 200; }
                    @Override public InputStream body() { return new ByteArrayInputStream(payload); }
                    @Override public void disconnect() {}
                };
            }
        );

        assertEquals(Arrays.asList(7L, 0L), ranges);
        assertArrayEquals(payload, Files.readAllBytes(target.toPath()));
    }

    @Test public void closeFailureOnOutputStillClosesInputAndDisconnects() throws Exception {
        File dir = Files.createTempDirectory("resfetch-close").toFile();
        File target = new File(dir, "meridian-chat.apk");
        AtomicBoolean inClosed = new AtomicBoolean();
        AtomicBoolean disconnected = new AtomicBoolean();

        try {
            ResumableFetch.fetch(
                "https://example.invalid/meridian-chat.apk",
                "rel-1",
                target,
                4,
                url -> {},
                () -> false,
                null,
                (url, rangeFrom) -> new ResumableFetch.Response() {
                    @Override public int statusCode() { return 200; }
                    @Override public InputStream body() {
                        return new ByteArrayInputStream("ABCD".getBytes()) {
                            @Override public void close() throws IOException { inClosed.set(true); super.close(); }
                        };
                    }
                    @Override public void disconnect() { disconnected.set(true); }
                },
                (f, append) -> new FileOutputStream(f, append) {
                    @Override public void close() throws IOException { super.close(); throw new IOException("out close failed"); }
                },
                new DownloadGate()
            );
            fail("expected close IOException");
        } catch (IOException expected) {
            assertTrue(expected.getMessage().contains("out close failed"));
        }

        assertTrue("input stream must still be closed when output close throws", inClosed.get());
        assertTrue("HTTP connection must still be disconnected when output close throws", disconnected.get());
    }

    @Test public void governorPauseUsesLoopNotRecursionAndChecksNetEachTime() throws Exception {
        File dir = Files.createTempDirectory("resfetch-loop").toFile();
        File target = new File(dir, "meridian-chat.apk");
        // 300 chunks of 1 byte each with a pause after every chunk; recursive fetch would have stack depth > 300
        byte[] payload = new byte[300];
        for (int i = 0; i < payload.length; i++) payload[i] = (byte) (i & 0x7f);
        AtomicInteger netChecks = new AtomicInteger();
        AtomicInteger maxFetchFrames = new AtomicInteger();

        ResumableFetch.fetch(
            "https://example.invalid/meridian-chat.apk",
            "rel-loop",
            target,
            payload.length,
            url -> {
                netChecks.incrementAndGet();
                int depth = 0;
                for (StackTraceElement e : Thread.currentThread().getStackTrace()) {
                    if (e.getClassName().equals(ResumableFetch.class.getName()) && e.getMethodName().equals("fetch")) depth++;
                }
                final int d = depth; maxFetchFrames.updateAndGet(cur -> Math.max(cur, d));
            },
            () -> true,
            null,
            (url, rangeFrom) -> new ResumableFetch.Response() {
                @Override public int statusCode() { return rangeFrom > 0 ? 206 : 200; }
                @Override public InputStream body() {
                    int off = (int) rangeFrom;
                    return new ByteArrayInputStream(payload, off, 1);
                }
                @Override public void disconnect() {}
            }
        );

        assertEquals(300, netChecks.get());
        assertArrayEquals(payload, Files.readAllBytes(target.toPath()));
        assertTrue("fetch must loop, not recurse (saw " + maxFetchFrames.get() + " fetch frames)", maxFetchFrames.get() <= 2);
    }
    @Test public void alreadyDownloadedSameReleaseIsNotDownloadedAgain() throws Exception {
        File dir = Files.createTempDirectory("resfetch-skip").toFile();
        File target = new File(dir, "meridian-chat.apk");
        byte[] payload = "COMPLETE_APK_BYTES".getBytes("UTF-8");
        String sha = ReleasePolicy.sha256Hex(payload);
        Files.write(target.toPath(), payload);
        AtomicInteger netCalls = new AtomicInteger();

        ResumableFetch.fetch(
            "https://example.invalid/meridian-chat.apk",
            sha,
            target,
            payload.length,
            url -> netCalls.incrementAndGet(),
            () -> false,
            null,
            (url, rangeFrom) -> { throw new AssertionError("must not open network for already-downloaded file"); }
        );

        assertEquals(0, netCalls.get());
        assertArrayEquals(payload, Files.readAllBytes(target.toPath()));
    }

    @Test public void concurrentFetchOfSameFileIsRefusedByGate() throws Exception {
        File dir = Files.createTempDirectory("resfetch-gate").toFile();
        File target = new File(dir, "meridian-chat.apk");
        DownloadGate gate = new DownloadGate();
        String key = DownloadGate.keyFor(target);
        assertTrue(gate.tryAcquire(key));
        try {
            ResumableFetch.fetch(
                "https://example.invalid/meridian-chat.apk",
                "rel-1",
                target,
                4,
                url -> {},
                () -> false,
                null,
                (url, rangeFrom) -> { throw new AssertionError("must not open network when already downloading"); },
                (f, append) -> new FileOutputStream(f, append),
                gate
            );
            fail("expected IllegalStateException");
        } catch (IllegalStateException expected) {
            assertTrue(expected.getMessage().contains("already in progress"));
        } finally {
            gate.release(key);
        }
    }

    /** cut between the new release's name and its first byte: the old bytes are never continued as the new release's */
    @Test public void cutBeforeTheFirstByteLeavesNoOldBytesBehind() throws Exception {
        File target = new File(Files.createTempDirectory("resfetch-cut").toFile(), "meridian-chat.apk"); Files.write(target.toPath(), "OLD_V1_HALF".getBytes("UTF-8"));
        List<Long> ranges = new ArrayList<>(); byte[] full = "NEW_V2_COMPLETE_PAYLOAD_BYTES".getBytes("UTF-8");
        for (boolean cut : new boolean[] { true, false }) try {
            ResumableFetch.fetch("https://example.invalid/a", "v2", target, full.length, url -> {}, () -> false, null, (url, from) -> {
                ranges.add(from);
                return new ResumableFetch.Response() {
                    @Override public int statusCode() { return from > 0 ? 206 : 200; }
                    @Override public InputStream body() throws IOException { if (cut) throw new IOException("cut"); return new ByteArrayInputStream(full, (int) from, full.length - (int) from); }
                    @Override public void disconnect() { }
                };
            });
        } catch (IOException e) { assertTrue(cut); }
        assertEquals(Arrays.asList(0L, 0L), ranges); assertArrayEquals(full, Files.readAllBytes(target.toPath()));
    }
}
