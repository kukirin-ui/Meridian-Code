package meridian.fetch.page;

import com.meridian.port.PinnedHttps;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * GET to the two search services the shell allows (Brave API and DuckDuckGo Lite), with one optional header.
 * Production requests use pinned HTTPS and revalidate every redirect; response bodies are capped at 200,000 characters.
 */
public final class WebGet {
    private WebGet() { }

    public static final String[] ALLOWED = { "https://api.search.brave.com/", "https://lite.duckduckgo.com/" };

    public static String get(String url, String header, String value) { return get(url, header, value, ALLOWED, true, null); }

    /** Caller-owned cancellation handle; cancel() closes the active connection/stream. */
    public static String get(String url, String header, String value, FetchCancellation cancellation) {
        return get(url, header, value, ALLOWED, true, cancellation);
    }

    /** Test seam for local HTTP servers; production always uses the pinned HTTPS path above. */
    static String get(String url, String header, String value, String[] allowed) { return get(url, header, value, allowed, false, null); }
    static String get(String url, String header, String value, String[] allowed, FetchCancellation cancellation) {
        return get(url, header, value, allowed, false, cancellation);
    }

    private static String get(String url, String header, String value, String[] allowed, boolean pinned, FetchCancellation cancellation) {
        if (url == null) return "ERR no url";
        if (url.length() > 2048) return "ERR url too long";
        String current = url;
        for (int hop = 0; hop <= 5; hop++) {\n            if (cancellation != null && cancellation.isCancelled()) return "ERR cancelled";
            boolean ok = false;
            for (String a : allowed) if (current.startsWith(a)) { ok = true; break; }
            if (!ok) return "ERR host not allowed";
            HttpURLConnection c = null;
            try {
                URL u = java.net.URI.create(current).toURL();
                if (pinned && !"https".equalsIgnoreCase(u.getProtocol())) return "ERR public links require HTTPS";
                c = pinned ? PinnedHttps.open(u, 15000, 20000) : (HttpURLConnection) u.openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 16) MeridianChat/1.8");
                c.setRequestProperty("Accept", "application/json, text/html;q=0.9");
                if (header != null && !header.isEmpty() && value != null) c.setRequestProperty(header, value);
                if (cancellation != null && !cancellation.attach(c)) return "ERR cancelled";
                int code = c.getResponseCode();
                if (cancellation != null && cancellation.isCancelled()) return "ERR cancelled";
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    c.disconnect(); c = null;
                    if (location == null || hop == 5) return "ERR too many redirects";
                    current = u.toURI().resolve(location).toString();
                    if (current.length() > 2048) return "ERR url too long";
                    continue;
                }
                if (code >= 400) return "ERR HTTP " + code;
                InputStream in = c.getInputStream();
                if (cancellation != null && !cancellation.attach(in)) return "ERR cancelled";
                StringBuilder body = new StringBuilder();
                try (Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
                    char[] buf = new char[4096];
                    while (body.length() < 200001) {
                        if (cancellation != null && cancellation.isCancelled()) return "ERR cancelled";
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
                return body.substring(0, end);
            } catch (Exception e) {
                return cancellation != null && cancellation.isCancelled() ? "ERR cancelled" : "ERR " + e;
            } finally {
                if (cancellation != null) cancellation.detach(c);
                if (c != null) c.disconnect();
            }
        }
        return "ERR too many redirects";
    }
}
