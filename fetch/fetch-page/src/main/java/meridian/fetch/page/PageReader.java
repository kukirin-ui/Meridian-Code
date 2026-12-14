package meridian.fetch.page;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * The page's meshReadPage, written in Java from the old Chat shell's smali (Deck.meshReadPage; MainActivity.n, o): a public
 * http(s) page (no local or private address, also after redirects) as plain text, at most 4,000 characters; the old
 * answers word for word.
 */
public final class PageReader {
    private PageReader() { }

    public static final String CANNOT = "That page could not be read.";

    public static String read(String url) { return read(url, PageReader::publicHost); }

    static String read(String url, Predicate<String> hostOk) {
        if (url == null) return CANNOT;
        url = url.trim();
        if (url.isEmpty() || url.length() > 300) return CANNOT;
        if (!url.startsWith("https://") && !url.startsWith("http://")) return CANNOT;
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            if (!u.getProtocol().equals("https") && !u.getProtocol().equals("http")) return CANNOT;
            if (!hostOk.test(u.getHost())) return CANNOT;
            c = (HttpURLConnection) u.openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(8000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "Parallel/1.0.0");
            int code = c.getResponseCode();
            URL end = c.getURL();
            if (end == null || !hostOk.test(end.getHost())) { c.disconnect(); return CANNOT; }
            if (!end.getProtocol().equals("https") && !end.getProtocol().equals("http")) { c.disconnect(); return CANNOT; }
            if (code < 200 || code >= 300) { c.disconnect(); return "That page returned " + code + "."; }
            String ct = c.getContentType();
            if (ct != null) {
                String t = ct.toLowerCase(Locale.US);
                if (!t.startsWith("text/") && !t.contains("json") && !t.contains("xml") && !t.contains("html")) { c.disconnect(); return "That page is not text."; }
            }
            InputStream in = c.getInputStream(); byte[] b = new byte[4096]; StringBuilder sb = new StringBuilder(); int got = 0, n;
            while (got < 200000 && (n = in.read(b)) >= 0) { got += n; sb.append(new String(b, 0, n, StandardCharsets.UTF_8)); }
            in.close();
            String t = text(sb.toString());
            c.disconnect();
            return t.isEmpty() ? "The page was empty." : t;
        } catch (Exception e) {
            if (c != null) c.disconnect();
            return CANNOT;
        }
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

    /** o: a name on the internet: has a dot, not localhost, *.local, 0.0.0.0, 127., 10., 192.168., 169.254. or 172.16-31. */
    public static boolean publicHost(String h) {
        if (h == null) return false;
        h = h.toLowerCase(Locale.US);
        if (h.isEmpty() || h.indexOf('.') < 0) return false;
        if (h.equals("localhost") || h.endsWith(".local") || h.equals("0.0.0.0")) return false;
        if (h.startsWith("127.") || h.startsWith("10.") || h.startsWith("192.168.") || h.startsWith("169.254.")) return false;
        if (h.startsWith("172.")) {
            String[] p = h.split("\\.");
            if (p.length > 1) { try { int x = Integer.parseInt(p[1]); if (x >= 16 && x <= 31) return false; } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ } }
        }
        return true;
    }
}
