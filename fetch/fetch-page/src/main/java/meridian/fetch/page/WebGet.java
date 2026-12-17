package meridian.fetch.page;

import com.meridian.port.PinnedHttps;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * GET to Brave or DuckDuckGo Lite, or one exact owner-configured HTTPS search origin, with one optional header.
 * Production requests use pinned HTTPS and revalidate every redirect; response bodies are capped at 200,000 characters.
 */
public final class WebGet {
    private WebGet() { }

    public static final String[] ALLOWED = { "https://api.search.brave.com/", "https://lite.duckduckgo.com/" };

    public static String get(String url, String header, String value) { return get(url, header, value, ALLOWED, null, true, null); }

    /** Caller-owned cancellation handle; cancel() closes the active connection/stream. */
    public static String get(String url, String header, String value, FetchCancellation cancellation) {
        return get(url, header, value, ALLOWED, null, true, cancellation);
    }

    /** Optional origin is supplied only for an owner-configured SearXNG or custom search endpoint. */
    public static String get(String url, String header, String value, String configuredOrigin, FetchCancellation cancellation) {
        return get(url, header, value, ALLOWED, configuredOrigin, true, cancellation);
    }

    /** Test seam for local HTTP servers; production always uses the pinned HTTPS path above. */
    static String get(String url, String header, String value, String[] allowed) { return get(url, header, value, allowed, null, false, null); }
    static String get(String url, String header, String value, String[] allowed, FetchCancellation cancellation) {
        return get(url, header, value, allowed, null, false, cancellation);
    }
    static String get(String url, String header, String value, String[] allowed, String configuredOrigin) {
        return get(url, header, value, allowed, configuredOrigin, false, null);
    }

    private static String get(String url, String header, String value, String[] allowed, String configuredOrigin, boolean pinned, FetchCancellation cancellation) {
        if (url == null) return "ERR no url";
        if (url.length() > 2048) return "ERR url too long";
        String current = url;
        for (int hop = 0; hop <= 5; hop++) {
            if (cancellation != null && cancellation.isCancelled()) return "ERR cancelled";
            HttpURLConnection c = null;
            try {
                URL u = java.net.URI.create(current).toURL();
                if (!allowed(u, allowed, configuredOrigin, pinned)) return "ERR host not allowed";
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

    /** Match parsed origins, never string prefixes; a configured endpoint cannot authorize another host or port. */
    private static boolean allowed(URL candidate, String[] allowed, String configuredOrigin, boolean requireHttps) {
        if (candidate.getUserInfo() != null) return false;
        for (String value : allowed) {
            try {
                URL fixed = java.net.URI.create(value).toURL();
                if (sameOrigin(candidate, fixed)) return true;
            } catch (Exception ignored) { }
        }
        if (configuredOrigin == null || configuredOrigin.trim().isEmpty()) return false;
        try {
            URL configured = java.net.URI.create(configuredOrigin.trim().replace("{q}", "query")).toURL();
            if (configured.getUserInfo() != null) return false;
            if (requireHttps && !"https".equalsIgnoreCase(configured.getProtocol())) return false;
            return sameOrigin(candidate, configured);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean sameOrigin(URL a, URL b) {
        int ap = a.getPort() >= 0 ? a.getPort() : a.getDefaultPort();
        int bp = b.getPort() >= 0 ? b.getPort() : b.getDefaultPort();
        return a.getProtocol().equalsIgnoreCase(b.getProtocol())
                && a.getHost().equalsIgnoreCase(b.getHost()) && ap == bp;
    }
}
