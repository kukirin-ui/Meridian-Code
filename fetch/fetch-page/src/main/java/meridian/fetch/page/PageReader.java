package meridian.fetch.page;

import com.meridian.port.PinnedHttps;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * The page's meshReadPage: a public HTTPS page (no local or private address, also after redirects), whole and in its own letters,
 * without its programs and styles. What is written on it is found by web/meridian-reader.js.
 */
public final class PageReader {
    private PageReader() { }

    public static final String CANNOT = "That page could not be read.";

    public static String read(String url) { return read(url, PageReader::publicHost, true, null); }

    /** Caller-owned cancellation handle; cancel() closes the active connection/stream. */
    public static String read(String url, FetchCancellation cancellation) {
        return read(url, PageReader::publicHost, true, cancellation);
    }

    /** Test seam: callers may provide a local HTTP server and their own host predicate. Production uses pinned HTTPS. */
    static String read(String url, Predicate<String> hostOk) { return read(url, hostOk, false, null); }
    static String read(String url, Predicate<String> hostOk, FetchCancellation cancellation) {
        return read(url, hostOk, false, cancellation);
    }

    private static String read(String url, Predicate<String> hostOk, boolean pinned, FetchCancellation cancellation) {
        if (url == null) return CANNOT;
        url = url.trim();
        if (url.isEmpty() || url.length() > 300) return CANNOT;
        String current = url;
        for (int hop = 0; hop <= 5; hop++) {
            if (cancellation != null && cancellation.isCancelled()) return CANNOT;
            HttpURLConnection c = null;
            try {
                URL u = java.net.URI.create(current).toURL();
                String protocol = u.getProtocol();
                if (pinned ? !"https".equalsIgnoreCase(protocol)
                        : !("https".equalsIgnoreCase(protocol) || "http".equalsIgnoreCase(protocol))) return CANNOT;
                if (!hostOk.test(u.getHost())) return CANNOT;
                c = pinned ? PinnedHttps.open(u, 8000, 8000) : (HttpURLConnection) u.openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", "Parallel/1.0.0");
                if (cancellation != null && !cancellation.attach(c)) return CANNOT;
                int code = c.getResponseCode();
                if (cancellation != null && cancellation.isCancelled()) return CANNOT;
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    c.disconnect();
                    c = null;
                    if (location == null || hop == 5) return CANNOT;
                    current = u.toURI().resolve(location).toString();
                    continue;
                }
                if (code < 200 || code >= 300) return "That page returned " + code + ".";
                String ct = c.getContentType();
                if (ct != null) {
                    String t = ct.toLowerCase(Locale.US);
                    if (!t.startsWith("text/") && !t.contains("json") && !t.contains("xml") && !t.contains("html")) return "That page is not text.";
                }
                InputStream in = c.getInputStream();
                if (cancellation != null && !cancellation.attach(in)) return CANNOT;
                java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream();
                try {
                    byte[] buf = new byte[16384];
                    while (body.size() < MOST) {
                        if (cancellation != null && cancellation.isCancelled()) return CANNOT;
                        int n = in.read(buf, 0, Math.min(buf.length, MOST - body.size()));
                        if (n < 0) break;
                        body.write(buf, 0, n);
                    }
                } finally {
                    if (cancellation != null) cancellation.detach(in);
                }
                byte[] b = body.toByteArray();
                String t = page(new String(b, charset(ct, b)));
                return t.isEmpty() ? "The page was empty." : t;
            } catch (Exception e) {
                return CANNOT;
            } finally {
                if (cancellation != null) cancellation.detach(c);
                if (c != null) c.disconnect();
            }
        }
        return CANNOT;
    }

    /** a page is read whole up to 4 MB; until 29 December 2026 it was 200,000 characters, and 4,000 of its text */
    static final int MOST = 4 << 20;

    /** what the page is written in: the server's word, a byte order mark, the page's own word, else UTF-8 */
    static java.nio.charset.Charset charset(String contentType, byte[] b) {
        String said = first("charset=[\"']?([\\w.:-]+)", contentType);
        if (said.isEmpty() && b.length > 1 && ((b[0] & 0xff) == 0xfe && (b[1] & 0xff) == 0xff || (b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xfe)) said = "UTF-16";
        if (said.isEmpty()) said = first("<(?:meta|\\?xml)[^>]*?(?:charset|encoding)\\s*=\\s*[\"']?\\s*([\\w.:-]+)", new String(b, 0, Math.min(b.length, 4096), StandardCharsets.ISO_8859_1));
        try { return said.isEmpty() ? StandardCharsets.UTF_8 : java.nio.charset.Charset.forName(said); }
        catch (IllegalArgumentException e) { return StandardCharsets.UTF_8; }   // a name nobody knows: nearly every page is UTF-8
    }
    private static String first(String rx, String in) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(rx, java.util.regex.Pattern.CASE_INSENSITIVE).matcher(in == null ? "" : in);
        return m.find() ? m.group(1) : "";
    }

    /** The page without what no reader needs (programs, styles, drawings, remarks), so that it crosses to the app's page small.
     *  What is written on it is found there by meridian-reader.js, the one reader of all five apps; "" when nothing is written on it. */
    public static String page(String html) {
        String low = html.toLowerCase(Locale.US);
        StringBuilder sb = new StringBuilder(Math.min(html.length(), 1 << 20)); int i = 0; boolean said = false;
        while (i < html.length()) {
            char ch = html.charAt(i);
            if (ch != '<') { if (!Character.isWhitespace(ch)) said = true; sb.append(ch); i++; continue; }
            if (low.startsWith("<!--", i)) { int e = low.indexOf("-->", i + 4); i = e < 0 ? html.length() : e + 3; continue; }
            String tag = low.startsWith("<script", i) ? "script" : low.startsWith("<style", i) ? "style" : low.startsWith("<svg", i) ? "svg" : null;
            int gt = html.indexOf('>', i);
            if (gt < 0) { sb.append(html, i, html.length()); break; }
            if (tag != null && !Character.isLetterOrDigit(low.charAt(Math.min(low.length() - 1, i + 1 + tag.length()))) && !(tag.equals("script") && low.substring(i, gt).contains("ld+json"))) {
                int e = low.indexOf("</" + tag, gt); if (e >= 0) e = low.indexOf('>', e);
                i = e < 0 ? html.length() : e + 1; continue;
            }
            sb.append(html, i, gt + 1); i = gt + 1;
        }
        return said ? sb.toString().trim() : "";
    }

    /** Textual pre-filter; PinnedHttps performs the authoritative DNS/IP check at connection time. */
    public static boolean publicHost(String h) {
        if (h == null) return false;
        h = h.toLowerCase(Locale.US);
        if (h.startsWith("[") && h.endsWith("]")) h = h.substring(1, h.length() - 1);
        if (h.indexOf(':') >= 0) return PinnedHttps.publicHost(h); // IPv6 literal; the shared transport classifies it.
        if (h.isEmpty() || h.indexOf('.') < 0) return false;
        if (h.equals("localhost") || h.endsWith(".local")) return false;
        if (h.matches("[0-9.]+")) {
            String[] p = h.split("\\.", -1);
            if (p.length != 4) return false;
            int[] n = new int[4];
            try {
                for (int i = 0; i < 4; i++) { n[i] = Integer.parseInt(p[i]); if (n[i] < 0 || n[i] > 255) return false; }
            } catch (NumberFormatException e) { return false; }
            int a = n[0], b = n[1], d = n[2];
            if (a == 0 || a == 10 || a == 127 || a >= 224 || (a == 100 && b >= 64 && b <= 127)
                    || (a == 169 && b == 254) || (a == 172 && b >= 16 && b <= 31)
                    || (a == 192 && (b == 0 || b == 168 || (b == 88 && d == 99)))
                    || (a == 198 && (b == 18 || b == 19 || (b == 51 && d == 100)))
                    || (a == 203 && b == 0 && d == 113)) return false;
        }
        return true;
    }
}
