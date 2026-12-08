package meridian.fetch.page;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;

/**
 * The page's webGet, written in Java from the old Chat shell's smali (WebGet.get): a GET to the two search services the
 * shell allows (Brave's API and DuckDuckGo Lite), with one optional header; the body (first 200,000 characters) or
 * "ERR ..." with the old words.
 */
public final class WebGet {
    private WebGet() { }

    public static final String[] ALLOWED = { "https://api.search.brave.com/", "https://lite.duckduckgo.com/" };

    public static String get(String url, String header, String value) { return get(url, header, value, ALLOWED); }

    static String get(String url, String header, String value, String[] allowed) {
        if (url == null) return "ERR no url";
        boolean ok = false;
        for (String a : allowed) if (url.startsWith(a)) ok = true;
        if (!ok) return "ERR host not allowed";
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 16) MeridianChat/1.8");
            c.setRequestProperty("Accept", "application/json, text/html;q=0.9");
            if (header != null && header.length() > 0 && value != null) c.setRequestProperty(header, value);
            int code = c.getResponseCode();
            if (code >= 400) { c.disconnect(); return "ERR HTTP " + code; }
            InputStream in = c.getInputStream();
            Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A");
            String body = s.hasNext() ? s.next() : "";
            s.close(); c.disconnect();
            return body.length() > 200000 ? body.substring(0, 200000) : body;
        } catch (Exception e) { return "ERR " + e; }
    }
}
