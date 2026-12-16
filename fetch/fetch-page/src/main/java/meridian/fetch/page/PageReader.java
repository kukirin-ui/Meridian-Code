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

    public static String read(String url) { return read(url, PageReader::publicHost, true); }

    /** Test seam: callers may provide a local HTTP server and their own host predicate. Production uses pinned HTTPS. */
    static String read(String url, Predicate<String> hostOk) { return read(url, hostOk, false); }

    private static String read(String url, Predicate<String> hostOk, boolean pinned) {
        if (url == null) return CANNOT;
        url = url.trim();
        if (url.isEmpty() || url.length() > 300) return CANNOT;
        String current = url;
        for (int hop = 0; hop <= 5; hop++) {
            HttpURLConnection c = null;
            try {
                URL u = new URL(current);
                String protocol = u.getProtocol();
                if (pinned ? !"https".equalsIgnoreCase(protocol)
                        : !("https".equalsIgnoreCase(protocol) || "http".equalsIgnoreCase(protocol))) return CANNOT;
                if (!hostOk.test(u.getHost())) return CANNOT;
                c = pinned ? PinnedHttps.open(u, 8000, 8000) : (HttpURLConnection) u.openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", "Parallel/1.0.0");
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    c.disconnect();
                    c = null;
                    if (location == null || hop == 5) return CANNOT;
                    current = new URL(u, location).toString();
                    continue;
                }
                if (code < 200 || code >= 300) return "That page returned " + code + ".";
                String ct = c.getContentType();
                if (ct != null) {
                    String t = ct.toLowerCase(Locale.US);
                    if (!t.startsWith("text/") && !t.contains("json") && !t.contains("xml") && !t.contains("html")) return "That page is not text.";
                }
                InputStream in = c.getInputStream();
                StringBuilder body = new StringBuilder();
                try (Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
                    char[] buf = new char[2048];
                    while (body.length() < 200001) {
                        int n = reader.read(buf, 0, Math.min(buf.length, 200001 - body.length()));
                        if (n < 0) break;
                        if (n == 0) continue;
                        body.append(buf, 0, n);
                    }
                }
                int end = Math.min(200000, body.length());
                if (end > 0 && end < body.length() && Character.isHighSurrogate(body.charAt(end - 1)) && Character.isLowSurrogate(body.charAt(end))) end--;
                String t = text(body.substring(0, end));
                return t.isEmpty() ? "The page was empty." : t;
            } catch (Exception e) {
                return CANNOT;
            } finally {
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
        if (h.isEmpty() || h.indexOf('.') < 0 || h.indexOf(':') >= 0) return false;
        if (h.equals("localhost") || h.endsWith(".local") || h.equals("0.0.0.0")) return false;
        if (h.startsWith("0.") || h.startsWith("127.") || h.startsWith("10.") || h.startsWith("192.168.")
                || h.startsWith("169.254.") || h.startsWith("100.64.") || h.startsWith("100.65.")
                || h.startsWith("100.66.") || h.startsWith("100.67.") || h.startsWith("100.68.")
                || h.startsWith("100.69.") || h.startsWith("100.70.") || h.startsWith("100.71.")
                || h.startsWith("100.72.") || h.startsWith("100.73.") || h.startsWith("100.74.")
                || h.startsWith("100.75.") || h.startsWith("100.76.") || h.startsWith("100.77.")
                || h.startsWith("100.78.") || h.startsWith("100.79.") || h.startsWith("100.80.")
                || h.startsWith("100.81.") || h.startsWith("100.82.") || h.startsWith("100.83.")
                || h.startsWith("100.84.") || h.startsWith("100.85.") || h.startsWith("100.86.")
                || h.startsWith("100.87.") || h.startsWith("100.88.") || h.startsWith("100.89.")
                || h.startsWith("100.90.") || h.startsWith("100.91.") || h.startsWith("100.92.")
                || h.startsWith("100.93.") || h.startsWith("100.94.") || h.startsWith("100.95.")
                || h.startsWith("100.96.") || h.startsWith("100.97.") || h.startsWith("100.98.")
                || h.startsWith("100.99.") || h.startsWith("100.100.") || h.startsWith("100.101.")
                || h.startsWith("100.102.") || h.startsWith("100.103.") || h.startsWith("100.104.")
                || h.startsWith("100.105.") || h.startsWith("100.106.") || h.startsWith("100.107.")
                || h.startsWith("100.108.") || h.startsWith("100.109.") || h.startsWith("100.110.")
                || h.startsWith("100.111.") || h.startsWith("100.112.") || h.startsWith("100.113.")
                || h.startsWith("100.114.") || h.startsWith("100.115.") || h.startsWith("100.116.")
                || h.startsWith("100.117.") || h.startsWith("100.118.") || h.startsWith("100.119.")
                || h.startsWith("100.120.") || h.startsWith("100.121.") || h.startsWith("100.122.")
                || h.startsWith("100.123.") || h.startsWith("100.124.") || h.startsWith("100.125.")
                || h.startsWith("100.126.") || h.startsWith("100.127.") || h.startsWith("192.0.")
                || h.startsWith("192.88.99.") || h.startsWith("198.18.") || h.startsWith("198.19.")
                || h.startsWith("198.51.100.") || h.startsWith("203.0.113.") || h.startsWith("224.")) return false;
        if (h.startsWith("172.")) {
            String[] p = h.split("\\.");
            if (p.length > 1) { try { int x = Integer.parseInt(p[1]); if (x >= 16 && x <= 31) return false; } catch (NumberFormatException e) { /* non-numeric host label */ } }
        }
        return true;
    }
}
