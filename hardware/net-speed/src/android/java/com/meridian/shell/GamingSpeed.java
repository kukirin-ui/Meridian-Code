package com.meridian.shell;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Random;
import org.json.JSONObject;

/**
 * Gaming's speed test (old smali J, and MainActivity.k / MainActivity.i). One warmup, then the lowest of three
 * 1000-byte downloads is the ping. A 2 MB download is the down figure. 256 KiB posted to Cloudflare is the up figure.
 */
public final class GamingSpeed {
    private GamingSpeed() { }

    /** [bytes, bodyMs, totalMs]. Stops after maxBytes. HTTP 200 only. */
    public static long[] down(String url, int maxBytes) throws Exception {
        return down(url, maxBytes, new SpeedTestCancellation());
    }

    public static long[] down(String url, int maxBytes, SpeedTestCancellation cancellation) throws Exception {
        HttpURLConnection c = null; InputStream in = null;
        try {
            cancellation.check();
            c = (HttpURLConnection) new URL(url).openConnection();
            cancellation.track(c);
            c.setConnectTimeout(8000); c.setReadTimeout(50000); c.setUseCaches(false);
            c.setRequestProperty("Cache-Control", "no-store");
            long t0 = System.nanoTime();
            cancellation.check();
            int code = c.getResponseCode();
            cancellation.check();
            if (code != 200) throw new Exception("HTTP " + code);
            in = c.getInputStream();
            long body0 = System.nanoTime();
            byte[] buf = new byte[16384]; long n = 0;
            while (n < maxBytes) {
                cancellation.check();
                int read = in.read(buf, 0, (int) Math.min(buf.length, maxBytes - n));
                cancellation.check();
                if (read <= 0) break;
                n += read;
            }
            long bodyMs = Math.max(1L, (System.nanoTime() - body0) / 1_000_000L);
            long totalMs = Math.max(1L, (System.nanoTime() - t0) / 1_000_000L);
            if (n <= 0) throw new Exception("no bytes");
            return new long[] { n, bodyMs, totalMs };
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            cancellation.clear(c);
            if (c != null) c.disconnect();
        }
    }

    /** milliseconds to POST the bytes, at least 1. HTTP 200..299. */
    public static long up(byte[] body) throws Exception {
        return up(body, new SpeedTestCancellation());
    }

    public static long up(byte[] body, SpeedTestCancellation cancellation) throws Exception {
        HttpURLConnection c = null; OutputStream out = null;
        try {
            cancellation.check();
            c = (HttpURLConnection) new URL("https://speed.cloudflare.com/__up").openConnection();
            cancellation.track(c);
            c.setConnectTimeout(8000); c.setReadTimeout(50000); c.setDoOutput(true);
            c.setRequestMethod("POST"); c.setFixedLengthStreamingMode(body.length);
            c.setRequestProperty("Content-Type", "application/octet-stream");
            long t0 = System.nanoTime();
            cancellation.check();
            out = c.getOutputStream();
            cancellation.check();
            out.write(body); out.flush(); out.close(); out = null;
            cancellation.check();
            int code = c.getResponseCode();
            cancellation.check();
            long ms = Math.max(1L, (System.nanoTime() - t0) / 1_000_000L);
            if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
            return ms;
        } finally {
            try { if (out != null) out.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            cancellation.clear(c);
            if (c != null) c.disconnect();
        }
    }

    /** the JSON the page's speed card reads, or {"ok":false,"error":...} */
    public static String measure() {
        return measure(new SpeedTestCancellation());
    }

    /** Runs all phases under one cancellation owner so Stop closes whichever socket is active. */
    public static String measure(SpeedTestCancellation cancellation) {
        try {
            cancellation.check();
            down("https://speed.cloudflare.com/__down?bytes=1000", 4000, cancellation);
            long ping = Long.MAX_VALUE;
            for (int i = 0; i < 3; i++) {
                cancellation.check();
                long[] sample = down("https://speed.cloudflare.com/__down?bytes=1000", 4000, cancellation);
                if (sample[2] < ping) ping = sample[2];
            }
            if (ping == Long.MAX_VALUE) ping = 0;
            cancellation.check();
            long[] download = down("https://speed.cloudflare.com/__down?bytes=2000000", 2_500_000, cancellation);
            byte[] upload = new byte[0x40000]; new Random().nextBytes(upload);
            cancellation.check();
            long upMs = up(upload, cancellation);
            cancellation.check();
            return new JSONObject().put("ok", true).put("ping", ping).put("downBytes", download[0]).put("downMs", download[1]).put("upBytes", 0x40000).put("upMs", upMs).toString();
        } catch (Throwable t) {
            String m = cancellation.isCancelled() ? "cancelled" : t.getMessage();
            if (m == null) m = t.getClass().getSimpleName();
            return "{\"ok\":false,\"error\":" + JSONObject.quote(m) + "}";
        }
    }

}
