package meridian.update.release;

import java.io.Closeable;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Loop-based resumable file fetcher.
 * - Uses a loop (never recursion) when paused by CoreGovernor.
 * - Tracks release identity in a sidecar file so partial bytes from an older release are never mixed with a new one.
 * - Keeps already-completed files of the same release without re-downloading.
 * - Resets and retries once from byte 0 on HTTP 416 Range Not Satisfiable.
 * - Closes output, input, and disconnects HTTP independently even if one close throws.
 * - Refuses concurrent downloads of the same file via DownloadGate.
 */
public final class ResumableFetch {
    private ResumableFetch() {}

    public interface NetCheck { void check(String url) throws Exception; }
    public interface GovernorPause { boolean paused() throws InterruptedException; }
    public interface Progress { void at(long done, long total); }
    public interface Response {
        int statusCode() throws Exception;
        InputStream body() throws Exception;
        void disconnect();
    }
    public interface HttpTransport { Response open(String url, long rangeFrom) throws Exception; }
    public interface OutputFactory { OutputStream open(File target, boolean append) throws IOException; }

    public static void fetch(String url, String releaseKey, File target, long expectedSize,
                             NetCheck netCheck, GovernorPause governor, Progress progress,
                             HttpTransport transport) throws Exception {
        fetch(url, releaseKey, target, expectedSize, netCheck, governor, progress, transport,
            (f, append) -> new FileOutputStream(f, append), new DownloadGate());
    }

    public static void fetch(String url, String releaseKey, File target, long expectedSize,
                             NetCheck netCheck, GovernorPause governor, Progress progress,
                             HttpTransport transport, OutputFactory outputFactory, DownloadGate gate) throws Exception {
        String key = DownloadGate.keyFor(target);
        if (gate != null && !gate.tryAcquire(key)) {
            throw new IllegalStateException("Download already in progress for " + target.getName());
        }
        try {
            String effectiveKey = (releaseKey != null && !releaseKey.isEmpty()) ? releaseKey : url;
            File meta = metaFile(target);
            long have = initialOffset(target, meta, effectiveKey, expectedSize);
            if (expectedSize > 0 && have == expectedSize) return;

            boolean retried416 = false;
            long done = have;
            while (true) {
                netCheck.check(url);
                Response resp = transport.open(url, have);
                InputStream in = null;
                OutputStream out = null;
                boolean paused = false;
                boolean reset416 = false;
                Throwable primary = null;
                try {
                    int code = resp.statusCode();
                    if (code == 416 && have > 0 && !retried416) {
                        retried416 = true;
                        have = 0;
                        done = 0;
                        reset416 = true;
                    } else if (code == 200) {
                        have = 0;
                        done = 0;
                    } else if (code != 206) {
                        throw new IOException("HTTP " + code);
                    }

                    if (!reset416) {
                        if (have == 0) {   /* the old bytes go before the new name is written: stopped in between, they would be continued as the new release's */
                            if (target.exists() && !target.delete()) throw new IOException("the old file could not be replaced");
                            writeMeta(meta, effectiveKey);
                        }
                        in = resp.body();
                        out = outputFactory.open(target, have > 0);
                        byte[] buf = new byte[1 << 16];
                        int n;
                        long last = done;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            done += n;
                            if (done - last > (1 << 20)) {
                                last = done;
                                if (progress != null) progress.at(done, expectedSize);
                            }
                            if (governor != null && governor.paused()) {
                                paused = true;
                                break;
                            }
                        }
                    }
                } catch (Throwable t) {
                    primary = t;
                } finally {
                    primary = closeSafely(out, primary);
                    primary = closeSafely(in, primary);
                    try { resp.disconnect(); } catch (Throwable ignored) {}
                }
                if (primary != null) {
                    if (primary instanceof Exception) throw (Exception) primary;
                    if (primary instanceof Error) throw (Error) primary;
                    throw new RuntimeException(primary);
                }
                if (reset416) continue;
                if (paused && (expectedSize <= 0 || done < expectedSize)) {
                    have = done;
                    continue;
                }
                if (progress != null) progress.at(done, expectedSize);
                return;
            }
        } finally {
            if (gate != null) gate.release(key);
        }
    }

    static File metaFile(File target) {
        return new File(target.getParentFile(), target.getName() + ".meta");
    }

    private static long initialOffset(File target, File meta, String effectiveKey, long expectedSize) {
        if (!target.exists()) return 0;
        long len = target.length();
        if (len <= 0) return 0;
        String saved = readMeta(meta);
        if (effectiveKey.equals(saved)) {
            if (expectedSize > 0 && len > expectedSize) return 0;
            return len;
        }
        // Adopt an already-complete file whose SHA-256 matches effectiveKey (e.g. downloaded before sidecars existed)
        if (expectedSize > 0 && len == expectedSize && effectiveKey.matches("[0-9a-fA-F]{64}")
            && ReleasePolicy.sha256FileMatches(target, effectiveKey)) {
            writeMeta(meta, effectiveKey);
            return len;
        }
        return 0;
    }

    private static String readMeta(File meta) {
        if (!meta.isFile()) return null;
        try { return new String(Files.readAllBytes(meta.toPath()), StandardCharsets.UTF_8).trim(); }
        catch (IOException e) { return null; }
    }

    private static void writeMeta(File meta, String key) {
        try { Files.write(meta.toPath(), key.getBytes(StandardCharsets.UTF_8)); }
        catch (IOException ignored) {}
    }

    private static Throwable closeSafely(Closeable c, Throwable primary) {
        if (c == null) return primary;
        try {
            c.close();
        } catch (Throwable t) {
            if (primary == null) return t;
            primary.addSuppressed(t);
        }
        return primary;
    }
}
