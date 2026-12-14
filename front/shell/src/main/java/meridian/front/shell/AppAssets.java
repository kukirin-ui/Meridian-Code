package meridian.front.shell;

import java.util.Locale;

/**
 * The address the apps' pages are served from: https://appassets.androidplatform.net/www/..., answered from the APK's
 * assets/www by the WebViewClient's shouldInterceptRequest (AssetOrigin). The scheme and host are the ones androidx's
 * WebViewAssetLoader reserves for an app's own files; this is done here without that library. A page on this origin
 * is an https page: it cannot read file:// URLs, and the WebView keeps its file access off.
 * Source: https://developer.android.com/develop/ui/views/layout/webapps/load-local-content
 */
public final class AppAssets {
    private AppAssets() { }

    public static final String ORIGIN = "https://appassets.androidplatform.net";
    public static final String BASE = ORIGIN + "/www/";
    public static final String START = BASE + "index.html";

    /** True when the URL is on the asset origin at all (served or answered "not found", never sent to the network). */
    public static boolean mine(String url) {
        String s = Links.clean(url);
        if (s == null || !s.regionMatches(true, 0, ORIGIN, 0, ORIGIN.length())) return false;
        if (s.length() == ORIGIN.length()) return true;
        char c = s.charAt(ORIGIN.length());
        return c == '/' || c == '?' || c == '#' || c == ':' || c == '\\';
    }

    /**
     * The asset (www/...) a URL on the origin names, or null: only https://appassets.androidplatform.net/www/ and a
     * file name made of letters, digits, '.', '_', '-' and '/', without "..", an empty segment, a '%' or a backslash.
     * The query and the fragment are not part of the file.
     */
    public static String path(String url) {
        String s = Links.clean(url);
        if (s == null || !mine(s)) return null;
        int end = s.length();
        for (int i = ORIGIN.length(); i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '?' || c == '#') { end = i; break; }
        }
        String p = s.substring(ORIGIN.length(), end);
        if (!p.startsWith("/www/")) return null;
        String rest = p.substring(5);
        if (rest.isEmpty() || rest.startsWith("/") || rest.endsWith("/") || rest.contains("//") || rest.contains("..")) return null;
        for (int i = 0; i < rest.length(); i++) {
            char c = rest.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-' || c == '/';
            if (!ok) return null;
        }
        return "www/" + rest;
    }

    /** The Content-Type of an asset by its extension; application/octet-stream for one not listed. */
    public static String mime(String path) {
        int dot = path.lastIndexOf('.');
        String ext = dot < 0 ? "" : path.substring(dot + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": case "htm": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": case "map": return "application/json";
            case "txt": return "text/plain";
            case "md": return "text/markdown";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "ico": return "image/x-icon";
            case "wasm": return "application/wasm";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "ttf": return "font/ttf";
            case "otf": return "font/otf";
            case "mp3": return "audio/mpeg";
            case "ogg": return "audio/ogg";
            case "wav": return "audio/wav";
            case "mp4": return "video/mp4";
            case "webm": return "video/webm";
            default: return "application/octet-stream";
        }
    }

    /** True for a Content-Type that is text (served with charset utf-8). */
    public static boolean text(String mime) {
        return mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml");
    }
}
