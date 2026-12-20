package com.meridian.nullcloud;

import com.meridian.port.PinnedHttps;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.function.LongConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared resumable HTTP downloader for pinned files (RFC 9110 Range / 206 / Content-Range / 416)
 * using {@link PinnedHttps} for public HTTPS hosts and loopback-only cleartext HTTP for local tests.
 * Keeps partial downloads in {@code <name>.part} across network drops, validates {@code Content-Range}
 * strictly before appending, falls back to byte-0 overwrite on {@code 200}, recovers from {@code 416},
 * and verifies full-file size + SHA-256 before atomically renaming {@code .part} into place.
 */
public final class NcRangeDownload {
    private static final int MAX_REDIRECTS = 6;
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 60000;
    private static final Pattern CONTENT_RANGE_RE = Pattern.compile("(?i)bytes\\s+(\\d+)-(\\d+)/(\\d+|\\*)");

    private NcRangeDownload() { }

    public interface NetGate {
        boolean allowed(String url);
    }

    /** Parsed RFC 9110 §14.4 byte Content-Range header ({@code bytes start-end/total}). */
    public static final class ContentRange {
        public final long start;
        public final long end;
        /** Total representation length in bytes, or {@code -1} when {@code *}. */
        public final long total;

        ContentRange(long start, long end, long total) {
            this.start = start;
            this.end = end;
            this.total = total;
        }

        public static ContentRange parse(String header) {
            if (header == null) return null;
            Matcher m = CONTENT_RANGE_RE.matcher(header.trim());
            if (!m.matches()) return null;
            try {
                long start = Long.parseLong(m.group(1));
                long end = Long.parseLong(m.group(2));
                if (start < 0 || end < start) return null;
                String totalStr = m.group(3);
                long total = "*".equals(totalStr) ? -1L : Long.parseLong(totalStr);
                if (total != -1L && (total <= 0 || end >= total)) return null;
                return new ContentRange(start, end, total);
            } catch (NumberFormatException e) {
                return null;
            }
        }

        public boolean matchesResume(long expectedStart, long expectedSize) {
            if (start != expectedStart) return false;
            if (expectedSize > 0) {
                if (total >= 0 && total != expectedSize) return false;
                if (end >= expectedSize) return false;
            }
            return true;
        }
    }

    static boolean isLocal(URL url) {
        String host = url.getHost();
        return "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host)
            || "::1".equals(host) || "[::1]".equals(host);
    }

    public static HttpURLConnection open(String u, int connectMs, int readMs) throws Exception {
        URL url = java.net.URI.create(u).toURL();
        if (!"http".equalsIgnoreCase(url.getProtocol()) && !"https".equalsIgnoreCase(url.getProtocol()))
            throw new IOException("Only http and https links.");
        boolean local = isLocal(url);
        if (!local && !"https".equalsIgnoreCase(url.getProtocol()))
            throw new IOException("Public links must use HTTPS; cleartext HTTP is allowed only for loopback.");
        if (local) {
            HttpURLConnection c = (HttpURLConnection) url.openConnection(java.net.Proxy.NO_PROXY);
            c.setConnectTimeout(connectMs);
            c.setReadTimeout(readMs);
            c.setInstanceFollowRedirects(false);
            return c;
        }
        return PinnedHttps.open(url, connectMs, readMs);
    }

    public static void download(
        String url,
        File dir,
        String name,
        long expectedSize,
        String expectedSha,
        NetGate netGate,
        LongConsumer onProgress
    ) throws Exception {
        if (url == null || url.isEmpty()) throw new IOException("empty url");
        boolean allowLoopbackHttp = isLoopbackHttp(url);
        if (!allowLoopbackHttp && !url.startsWith("https://")) throw new IOException("https required");
        dir.mkdirs();

        File dest = new File(dir, name);
        File tmp = new File(dir, name + ".part");
        long existing = tmp.isFile() ? tmp.length() : 0L;

        if (expectedSize > 0 && existing > expectedSize) {
            tmp.delete();
            existing = 0L;
        } else if (expectedSize > 0 && existing == expectedSize) {
            if (shaMatches(tmp, expectedSha)) {
                if (onProgress != null) onProgress.accept(expectedSize);
                promote(tmp, dest, name);
                return;
            }
            tmp.delete();
            existing = 0L;
        }

        boolean retriedAfter416 = false;
        while (true) {
            String u = url;
            boolean restartFromZero = false;
            for (int hop = 0; hop < MAX_REDIRECTS; hop++) {
                if (netGate != null && !netGate.allowed(u)) throw new IOException("the internet is off for Core");
                HttpURLConnection k = open(u, CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS);
                k.setRequestProperty("User-Agent", "MeridianCore");
                k.setRequestProperty("Accept-Encoding", "identity");

                boolean sentRange = existing > 0 && (expectedSize <= 0 || existing < expectedSize);
                if (sentRange) k.setRequestProperty("Range", "bytes=" + existing + "-");

                int code = k.getResponseCode();
                if (code >= 300 && code <= 399) {
                    String to = k.getHeaderField("Location");
                    k.disconnect();
                    if (to == null) throw new IOException("bad redirect");
                    u = new URL(new URL(u), to).toString();
                    if (!u.startsWith("https://") && !(allowLoopbackHttp && isLoopbackHttp(u))) {
                        throw new IOException("bad redirect");
                    }
                    continue;
                }

                if (code == 416) {
                    k.disconnect();
                    if (expectedSize > 0 && tmp.isFile() && tmp.length() == expectedSize && shaMatches(tmp, expectedSha)) {
                        if (onProgress != null) onProgress.accept(expectedSize);
                        promote(tmp, dest, name);
                        return;
                    }
                    tmp.delete();
                    if (retriedAfter416 || !sentRange) throw new IOException("HTTP 416");
                    retriedAfter416 = true;
                    existing = 0L;
                    restartFromZero = true;
                    break;
                }

                if (code == 206) {
                    if (!sentRange) {
                        k.disconnect();
                        throw new IOException("unexpected HTTP 206");
                    }
                    String crHeader = k.getHeaderField("Content-Range");
                    ContentRange cr = ContentRange.parse(crHeader);
                    if (cr == null || !cr.matchesResume(existing, expectedSize)) {
                        k.disconnect();
                        throw new IOException("invalid Content-Range: " + crHeader);
                    }
                    streamAndVerify(k, tmp, dest, name, existing, expectedSize, expectedSha, true, onProgress);
                    return;
                }

                if (code == 200) {
                    streamAndVerify(k, tmp, dest, name, 0L, expectedSize, expectedSha, false, onProgress);
                    return;
                }

                k.disconnect();
                throw new IOException("HTTP " + code);
            }

            if (!restartFromZero) throw new IOException("too many redirects");
        }
    }

    private static void streamAndVerify(
        HttpURLConnection k,
        File tmp,
        File dest,
        String name,
        long startOffset,
        long expectedSize,
        String expectedSha,
        boolean append,
        LongConsumer onProgress
    ) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        long n = 0L;
        if (append && startOffset > 0) {
            long hashed = hashFile(tmp, md);
            if (hashed != startOffset) {
                k.disconnect();
                throw new IOException("partial file size changed");
            }
            n = startOffset;
            if (onProgress != null) onProgress.accept(n);
        }

        try (InputStream input = k.getInputStream(); FileOutputStream out = new FileOutputStream(tmp, append)) {
            byte[] buf = new byte[1 << 16];
            while (expectedSize <= 0 || n < expectedSize) {
                int maxRead = expectedSize > 0 ? (int) Math.min(buf.length, expectedSize - n) : buf.length;
                int r = input.read(buf, 0, maxRead);
                if (r <= 0) break;
                md.update(buf, 0, r);
                out.write(buf, 0, r);
                n += r;
                if (onProgress != null) onProgress.accept(n);
            }
        } finally {
            k.disconnect();
        }

        if (expectedSize > 0 && n < expectedSize) {
            throw new IOException("short read: " + n + " of " + expectedSize + " bytes");
        }
        if (expectedSha != null && !hex(md.digest()).equals(expectedSha)) {
            tmp.delete();
            throw new IOException(name + " did not match its checksum, so it was not used");
        }
        promote(tmp, dest, name);
    }

    private static boolean shaMatches(File file, String expectedSha) throws Exception {
        if (expectedSha == null) return true;
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        hashFile(file, md);
        return hex(md.digest()).equals(expectedSha);
    }

    private static long hashFile(File file, MessageDigest md) throws IOException {
        long total = 0L;
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[1 << 16];
            int r;
            while ((r = in.read(buf)) > 0) {
                md.update(buf, 0, r);
                total += r;
            }
        }
        return total;
    }

    private static void promote(File tmp, File dest, String name) throws IOException {
        if (!tmp.renameTo(dest)) {
            if (dest.exists() && dest.delete() && tmp.renameTo(dest)) return;
            throw new IOException("could not keep " + name);
        }
    }

    private static String hex(byte[] digest) {
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }

    private static boolean isLoopbackHttp(String url) {
        try {
            URL u = java.net.URI.create(url).toURL();
            return "http".equalsIgnoreCase(u.getProtocol()) && isLocal(u);
        } catch (Exception e) {
            return false;
        }
    }

    /** True when a response body is not the whole resource. A 206 is partial unless its Content-Range is the entire
     *  representation (RFC 9110 §15.3.7: Content-Length on a 206 is the part, not the whole). A Content-Length that is
     *  still present and larger than the bytes read is a short body. Android's HttpURLConnection clears Content-Length
     *  when it decompresses gzip, so a missing length is not treated as a short body. Reads Content-Range with
     *  {@link ContentRange#parse}, the one parser (NcNet's pages and NcStudio's reads use it). */
    public static boolean bodyShort(int code, String range, long expect, long got) {
        if (code == 206) {
            ContentRange r = ContentRange.parse(range);
            return r == null || !(r.start == 0 && r.total > 0 && r.end + 1 == r.total && got >= r.total);
        }
        return expect > 0 && got < expect;
    }
}
