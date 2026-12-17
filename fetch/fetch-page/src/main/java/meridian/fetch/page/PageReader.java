package meridian.fetch.page;

import com.meridian.port.PinnedHttps;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * The page's meshReadPage, written in Java from the old Chat shell's smali (Deck.meshReadPage; MainActivity.n, o):
 * a public HTTPS page (no local or private address, also after redirects) as plain text, at most 4,000 characters.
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
                StringBuilder body = new StringBuilder();
                try (Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
                    char[] buf = new char[2048];
                    while (body.length() < 200001) {
                        if (cancellation != null && cancellation.isCancelled()) return CANNOT;
                        int n = reader.read(buf, 0, Math.min(buf.length, 200001 - body.length()));
                        if (n < 0) break;
                        if (n == 0) continue;
                        body.append(buf, 0, n);
                    }
                } finally {
                    if (cancellation != null) cancellation.detach(in);
                } finally {
                    if (cancellation != null) cancellation.detach(in);
                }
                int end = Math.min(200000, body.length());
                if (end > 0 && end < body.length() && Character.isHighSurrogate(body.charAt(end - 1)) && Character.isLowSurrogate(body.charAt(end))) end--;
                String t = text(body.substring(0, end));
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

    /** n: tags out (script and style with what they hold), spaces folded, at most 4,000 characters */
    public static String text(String html) {
        String low = html.toLowerCase(Locale.US);
        StringBuilder sb = new StringBuilder(); int i = 0;
        while (i < html.length() && sb.length() < 8000) {
            char ch = html.charAt(i);
            if (ch != '<') { sb.append(ch); i++; continue; }
            int gt = html.indexOf('>', i);
            if (gt < 0) break;
            String head = low.substring(i, Math.min(gt, i + 16));
            if (head.startsWith("<script") || head.startsWith("<style")) {
                String close = head.startsWith("<script") ? "</script>" : "</style>";
                int e = low.indexOf(close, gt);
                i = e < 0 ? html.length() : e + close.length();
                continue;
            }
            sb.append(' '); i = gt + 1;
        }
        String t = sb.toString().replaceAll("\\s+", " ").trim();
        return t.length() > 4000 ? t.substring(0, 4000) : t;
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
