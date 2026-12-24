package meridian.front.shell;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Which addresses the apps' pages may load, open outside or never touch. The decisions of the old shared NavGuard
 * (clean-meridian shared/java/port, F-01, F-02, F-09), moved unchanged without its Android calls (those are LinkGuard in
 * src/android), and the old Chat shell's open() list from its smali (Deck.open: only these sites and the support mail).
 * <ul>
 * <li>https://appassets.androidplatform.net/www/... stays in the WebView (the app's own pages since they left file://,
 *     AppAssets.path decides which); anything else on that host is dropped, never opened outside.</li>
 * <li>file:///android_asset/... stays in the WebView (the app's own pages until their stored data has moved, AssetOrigin),
 *     unless it has "..", an encoded dot or a backslash. Once the move is done (moved(true)) it is dropped too: the
 *     WebView serves android_asset even with file access off, and the old origin's storage is no longer the app's.</li>
 * <li>https://host... and mailto:... open in the browser or mail app only from the main frame after a user gesture.</li>
 * <li>Everything else is dropped: http (also 127.0.0.1), intent:, javascript:, data:, content:, blob:, about:, other file:, empty.</li>
 * </ul>
 * Source: https://developer.android.com/reference/android/webkit/WebSettings#setAllowFileAccess(boolean) (file:///android_asset
 * stays reachable when file access is off)
 */
public final class Links {
    private Links() { }

    private static volatile boolean moved;

    /** The pages' stored data is on the asset origin now (OriginMove DONE): file: is no longer an app page. */
    public static void moved(boolean done) { moved = done; }

    public static final int ALLOW_IN_WEBVIEW = 0;
    public static final int OPEN_EXTERNAL = 1;
    public static final int BLOCK = 2;

    private static final String ASSET = "file:///android_asset/";
    private static final Pattern PACKAGE = Pattern.compile("^[a-zA-Z][\\w]*(\\.[\\w]+)+$");

    /** The URL without the spaces and control characters around it, or null when it is empty or has one inside. */
    public static String clean(String url) {
        if (url == null) return null;
        int a = 0, b = url.length();
        while (a < b && url.charAt(a) <= ' ') a++;
        while (b > a && url.charAt(b - 1) <= ' ') b--;
        if (a == b) return null;
        String s = url.substring(a, b);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c < ' ' || c == 0x7f) return null;
        }
        return s;
    }

    public static int decide(String url) {
        String s = clean(url);
        if (s == null) return BLOCK;
        String low = s.toLowerCase(Locale.ROOT);
        if (low.startsWith("file:")) {
            if (moved) return BLOCK;
            // scheme without case, the path exactly as the asset folder is named
            if (!s.startsWith("///android_asset/", 5)) return BLOCK;
            if (s.contains("..") || low.contains("%2e") || s.indexOf('\\') >= 0 || low.contains("%5c")) return BLOCK;
            return ALLOW_IN_WEBVIEW;
        }
        if (AppAssets.mine(s)) return AppAssets.path(s) != null ? ALLOW_IN_WEBVIEW : BLOCK;
        if (low.startsWith("https://")) {
            if (low.length() == 8 || low.charAt(8) == '/' || low.charAt(8) == '\\') return BLOCK;
            return OPEN_EXTERNAL;
        }
        if (low.startsWith("mailto:")) return low.length() > 7 ? OPEN_EXTERNAL : BLOCK;
        return BLOCK;
    }

    /**
     * decide() for a WebResourceRequest: something that would open outside is dropped when it comes from a subframe or
     * has no user gesture (redirect, script without a tap), so a page cannot pop up other apps on its own (P&S answers 1, 2).
     */
    public static int decide(String url, boolean mainFrame, boolean gesture) {
        int d = decide(url);
        if (d == OPEN_EXTERNAL && (!mainFrame || !gesture)) return BLOCK;
        return d;
    }

    /**
     * Scheme gate for MeridianPhone.open and Phone.openUrl (F-09). Only https://host and mailto:something
     * (the OPEN_EXTERNAL cases of decide()) are allowed. Bare package names, asset file: URLs that would
     * stay in the WebView, and everything decide() blocks (http, tel:, market:, intent:, ...), are blocked.
     * Parallel's open() uses allowOpenOrPackage() plus launchPackage() for a regex-valid package name.
     */
    public static int decideOpen(String url) {
        int d = decide(url);
        return d == OPEN_EXTERNAL ? OPEN_EXTERNAL : BLOCK;
    }


    /**
     * Scheme-only gate for the shared MeridianPhone.open / AppsBridge.open used by every app.
     * Accepts only http and https (case-insensitive). Uses java.net.URI. Rejects missing, relative,
     * malformed, and any other scheme (javascript:, file:, intent:, content:, data:, mailto:, ...).
     * Does not perform host allowlisting.
     */
    public static boolean allowsHttpOrHttps(String url) {
        if (url == null) return false;
        String s = clean(url);
        if (s == null) return false;
        try {
            java.net.URI uri = java.net.URI.create(s);
            String scheme = uri.getScheme();
            if (scheme == null) return false;
            scheme = scheme.toLowerCase(java.util.Locale.ROOT);
            return "http".equals(scheme) || "https".equals(scheme);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean allowOpen(String url) {
        return decideOpen(url) == OPEN_EXTERNAL;
    }

    /** allowOpen, or a bare package name matching PACKAGE (Parallel open only). */
    public static boolean allowOpenOrPackage(String url) {
        return allowOpen(url) || isPackageName(url);
    }

    /** True when clean(url) is a package name: letter, then word chars, then at least one .segment. */
    public static boolean isPackageName(String url) {
        String s = clean(url);
        return s != null && PACKAGE.matcher(s).matches();
    }


    /** Chat's open(): the sites it opens (a host or any of its subdomains), from the old shell's list */
    public static final String[] CHAT_SITES = {
        "github.com", "wikipedia.org", "discord.com", "f-droid.org", "gitlab.com", "codeberg.org", "developer.android.com",
        "source.android.com", "kernel.org", "man7.org", "python.org", "nodejs.org", "npmjs.com", "pypi.org", "stackoverflow.com",
        "reddit.com", "news.ycombinator.com", "khronos.org", "gnu.org", "play.google.com", "termux.dev", "rust-lang.org", "crates.io",
        "go.dev", "mozilla.org", "archlinux.org", "debian.org", "cmake.org", "ffmpeg.org", "sqlite.org", "huggingface.co",
        "explainshell.com", "tldr.inbrowser.app", "console.groq.com", "groq.com", "openrouter.ai", "platform.openai.com", "console.anthropic.com", "mistral.ai",
        "cerebras.ai", "nvidia.com", "accrescent.app", "acm.org", "alpinelinux.org", "appgallery.huawei.com", "archive.org", "arxiv.org",
        "brave.com", "chromium.org", "coursera.org", "cs.android.com", "cs50.harvard.edu", "duckduckgo.com", "edx.org", "en.aptoide.com",
        "en.uptodown.com", "fedoraproject.org", "freecodecamp.org", "fsf.org", "galaxystore.samsung.com", "gimp.org", "git-scm.com", "google.com",
        "grapheneos.org", "gutenberg.org", "home.unicode.org", "ieee.org", "ietf.org", "iso.org", "joinmastodon.org", "khanacademy.org",
        "kotlinlang.org", "libreoffice.org", "lineageos.org", "linuxfoundation.org", "llvm.org", "lobste.rs", "mail.google.com", "microsoft.com",
        "mongodb.com", "mysql.com", "ocw.mit.edu", "ollama.com", "online.stanford.edu", "onlyoffice.com", "open.edu", "opensource.org",
        "openstreetmap.org", "oracle.com", "postgresql.org", "proton.me", "pytorch.org", "qwen.ai", "redis.io", "riscv.org",
        "scholar.google.com", "semanticscholar.org", "shizuku.rikka.app", "signal.org", "telegram.org", "tldr.sh", "torproject.org", "ubuntu.com",
        "videolan.org", "w3.org", "wiktionary.org", "x.com", "xda-developers.com"
    };

    /** Deck.open: a link Chat opens outside: allowOpen, and then the support mail or https to one of CHAT_SITES */
    public static boolean chatOpens(String url) { return hostListed(url, CHAT_SITES); }

    /** the same check Chat and Gaming both use: allowOpen, the support mail, or https whose host is one of the list (or a subdomain) */
    public static boolean hostListed(String url, String[] sites) {
        if (!allowOpen(url) || url == null) return false;
        String s = url.trim();
        if (s.matches("(?i)mailto:kalyx\\.solutions@proton\\.me(\\?(subject|body)=[^&]*(&(subject|body)=[^&]*)*)?")) return true;   /* nobody else among the receivers */
        if (!s.startsWith("https://")) return false;
        String host;
        try { host = java.net.URI.create(s).getHost(); } catch (Exception e) { return false; }
        if (host == null) return false;
        host = host.toLowerCase();
        for (String h : sites) if (host.equals(h) || host.endsWith("." + h)) return true;
        return false;
    }
}
