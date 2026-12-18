package com.meridian.nullcloud;

import com.meridian.port.PinnedHttps;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Small HTTP helpers. Pages are fetched directly by the phone through a loopback-only, DNS-pinned proxy; no cloud. */
final class NcNet {
    static final int MAX_HTML = 2500000;
    static final long MAX_PDF_BYTES = 100L * 1024 * 1024;
    /** PDF downloads stop at 100 MB or earlier when the 512 MB free-storage reserve would be crossed. */
    static final long RESERVE = 512L * 1024 * 1024;
    static final String UA = "Mozilla/5.0 (Linux; Android 16; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36";

    /** Shared preflight for other NullCloud native transports, including DownloadManager. */
    static void check(Context context, String url) throws java.io.IOException {
        com.meridian.port.Net.check(context, url);
    }


    static final class Page {
        int status;
        String url = "";
        String type = "";
        String body = "";
        File pdfFile;
        boolean truncated;
    }

    /** a model server on this phone: an http link to loopback (the bridge's checks before a model call) */
    static boolean isLocal(String u) {
        if (u == null) return false;
        try { URL url = java.net.URI.create(u).toURL(); return "http".equalsIgnoreCase(url.getProtocol()) && isLocal(url); }
        catch (Exception e) { return false; }
    }

    static boolean isLocal(URL url) {
        String host = url.getHost();
        return "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host)
            || "::1".equals(host) || "[::1]".equals(host);
    }

    public static HttpURLConnection open(String u, int connectMs, int readMs) throws Exception {
        URL url = java.net.URI.create(u).toURL();
        if (!"http".equalsIgnoreCase(url.getProtocol()) && !"https".equalsIgnoreCase(url.getProtocol()))
            throw new java.io.IOException("Only http and https links.");
        boolean local = isLocal(url);
        if (!local && !"https".equalsIgnoreCase(url.getProtocol()))
            throw new java.io.IOException("Public links must use HTTPS; cleartext HTTP is allowed only for loopback.");
        if (local) {
            HttpURLConnection c = (HttpURLConnection) url.openConnection(java.net.Proxy.NO_PROXY);
            c.setConnectTimeout(connectMs);
            c.setReadTimeout(readMs);
            c.setInstanceFollowRedirects(false);
            return c;
        }
        return PinnedHttps.open(url, connectMs, readMs);
    }

    static String quickGet(String u, int ms) {
        HttpURLConnection c = null;
        try {
            c = open(u, ms, ms);
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            String body = in == null ? "" : new String(readAll(in, 65536), "UTF-8");
            return code + "|" + body;
        } catch (Throwable t) {
            return "0";
        } finally {
            if (c != null) try { c.disconnect(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
    }

    /** True when the body is not the whole resource. A 206 is partial unless Content-Range is the entire
        representation (RFC 9110 §15.3.7: Content-Length on a 206 is the part, not the whole). A Content-Length
        that is still present and larger than the bytes read is a short body. Android's HttpURLConnection clears
        Content-Length when it decompresses gzip, so a missing length is not treated as a short body. */
    static boolean bodyShort(int code, String range, long expect, long got) {
        if (code == 206) {
            if (range == null) return true;
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?i)bytes\\s+(\\d+)-(\\d+)/(\\d+)").matcher(range);
            if (!m.find()) return true;
            long start = Long.parseLong(m.group(1));
            long end = Long.parseLong(m.group(2));
            long total = Long.parseLong(m.group(3));
            return !(start == 0 && end + 1 == total && got >= total);
        }
        return expect > 0 && got < expect;
    }

    static byte[] readAll(InputStream in, int max) throws Exception {
        return readCap(in, max).data;
    }

    /** Reads at most max bytes. truncated is true only when another byte was still available. */
    static final class Cap {
        byte[] data = new byte[0];
        boolean truncated;
    }

    static Cap readCap(InputStream in, int max) throws Exception {
        Cap cap = new Cap();
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            int room = max - bo.size();
            if (room <= 0 || n > room) { cap.truncated = true; if (room > 0) bo.write(buf, 0, room); break; }
            bo.write(buf, 0, n);
        }
        in.close();
        cap.data = bo.toByteArray();
        return cap;
    }

    /** True only when every DNS result is globally routable. Resolution is repeated and pinned for each request. */
    static boolean publicHost(String host) { return PinnedHttps.publicHost(host); }

    interface ConnectionObserver {
        void opened(HttpURLConnection c);
        void closed(HttpURLConnection c);
        boolean cancelled();
    }

    /** GET a public HTTPS page. Follows up to 6 redirects, each checked again. PDFs are saved to the app's cache. */
    static Page get(String start, Context ctx) throws Exception { return get(start, ctx, null); }

    /** Same request with an optional owner for cancellation and connection cleanup. */
    static Page get(String start, Context ctx, ConnectionObserver observer) throws Exception {
        File cacheDir = ctx.getCacheDir();
        Page p = new Page();
        String u = start == null ? "" : start.trim();
        for (int hop = 0; hop < 7; hop++) {
            if (observer != null && observer.cancelled()) throw new java.io.IOException("Request cancelled.");
            if (!u.startsWith("https://")) throw new Exception("Public links must use HTTPS; cleartext HTTP is loopback-only.");
            if (!publicHost(new URL(u).getHost())) throw new Exception("That address is not on the public web.");
            com.meridian.port.Net.check(ctx, u);
            HttpURLConnection c = open(u, 15000, 45000);
            if (observer != null) observer.opened(c);
            try {
                if (observer != null && observer.cancelled()) throw new java.io.IOException("Request cancelled.");
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", UA);
                c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5");
                c.setRequestProperty("Accept-Language", "en,hr;q=0.8,*;q=0.5");
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    if (loc == null) throw new Exception("Redirect without a target.");
                    u = new URL(new URL(u), loc).toString();
                    continue;
                }
                p.status = code;
                p.url = u;
                String type = c.getContentType();
                p.type = type == null ? "" : type.toLowerCase();
                long expect = c.getContentLengthLong();
                String range = c.getHeaderField("Content-Range");
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                if (in == null) return p;
                boolean pdf = p.type.contains("application/pdf") || (p.type.contains("octet-stream") && u.toLowerCase().contains(".pdf"));
                if (pdf && code < 400) {
                    File f = new File(cacheDir, "fetched-" + System.nanoTime() + ".pdf");
                    byte[] buf = new byte[65536];
                    int n;
                    boolean cut = false;
                    long got = 0;
                    try (InputStream source = in; FileOutputStream fo = new FileOutputStream(f)) {
                        try {
                            while ((n = source.read(buf)) > 0) {
                                if (observer != null && observer.cancelled()) throw new java.io.IOException("Request cancelled.");
                                long room = MAX_PDF_BYTES - got;
                                if (room <= 0) { cut = true; break; }
                                if (n > room) {
                                    fo.write(buf, 0, (int) room);
                                    got += room;
                                    cut = true;
                                    break;
                                }
                                fo.write(buf, 0, n);
                                got += n;
                                if (f.getUsableSpace() < RESERVE) { cut = true; break; }
                            }
                        } catch (java.io.IOException io) {
                            if (observer != null && observer.cancelled()) throw io;
                            cut = true;
                        }
                    } catch (java.io.IOException io) {
                        try { f.delete(); } catch (Throwable ignored) { }
                        throw io;
                    }
                    p.pdfFile = f;
                    p.truncated = cut || bodyShort(code, range, expect, got);
                    return p;
                }
                Cap raw;
                try {
                    raw = readCap(in, MAX_HTML);
                } catch (java.io.IOException io) {
                    if (observer != null && observer.cancelled()) throw io;
                    raw = new Cap();
                    raw.truncated = true;
                }
                p.body = decode(raw.data, p.type);
                p.truncated = raw.truncated || bodyShort(code, range, expect, raw.data.length);
                return p;
            } finally {
                if (observer != null) observer.closed(c);
                try { c.disconnect(); } catch (Throwable ignored) { }
            }
        }
        throw new Exception("Too many redirects.");
    }

    static String decode(byte[] raw, String type) {
        String cs = null;
        int i = type.indexOf("charset=");
        if (i >= 0) cs = type.substring(i + 8).replace("\"", "").split("[;\\s]")[0];
        if (cs == null) {
            String head = new String(raw, 0, Math.min(raw.length, 4096), java.nio.charset.Charset.forName("ISO-8859-1")).toLowerCase();
            int j = head.indexOf("charset=");
            if (j >= 0) {
                String rest = head.substring(j + 8).replace("\"", " ").replace("'", " ").trim();
                cs = rest.split("[\\s;>/]")[0];
            }
        }
        try {
            return new String(raw, cs == null || cs.length() == 0 ? "UTF-8" : cs);
        } catch (Throwable t) {
            try { return new String(raw, "UTF-8"); } catch (Throwable t2) { return ""; }
        }
    }

    /** Rough HTML to text for the family API (the app page uses the browser's own parser). */
    static String htmlToText(String html) {
        String s = html;
        s = s.replaceAll("(?is)<(script|style|noscript|svg|nav|footer|header|form|iframe)[^>]*>.*?</\\1>", " ");
        s = s.replaceAll("(?is)<!--.*?-->", " ");
        s = s.replaceAll("(?i)<(br|/p|/div|/li|/h[1-6]|/tr|/section|/article)[^>]*>", "\n");
        s = s.replaceAll("(?i)<li[^>]*>", "\n- ");
        s = s.replaceAll("(?s)<[^>]+>", " ");
        s = s.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
             .replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'");
        s = s.replaceAll("[ \\t\\x0B\\f\\r]+", " ");
        s = s.replaceAll("\\n\\s*\\n+", "\n\n");
        return s.trim();
    }
}
