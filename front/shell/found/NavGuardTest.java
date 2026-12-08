// found: clean-meridian@5cc46d7 tests/navguard/com/meridian/port/NavGuardTest.java, whole file (lines 1-181)
package com.meridian.port;

/** NavGuard.decide and allowOpen/decideOpen rules (F-01, F-02, F-09) on the JVM. Run: sh tests/navguardtest.sh */
public final class NavGuardTest {
    static int fails = 0, n = 0;
    static final int A = NavGuard.ALLOW_IN_WEBVIEW, E = NavGuard.OPEN_EXTERNAL, B = NavGuard.BLOCK;

    static void check(String name, String url, int want) {
        int got = NavGuard.decide(url);
        boolean ok = got == want;
        n++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  (got " + got + ", want " + want + ")"));
        if (!ok) fails++;
    }

    static void req(String name, String url, boolean main, boolean gesture, int want) {
        int got = NavGuard.decide(url, main, gesture);
        boolean ok = got == want;
        n++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  (got " + got + ", want " + want + ")"));
        if (!ok) fails++;
    }


    static void open(String name, String url, int want) {
        int got = NavGuard.decideOpen(url);
        boolean allowed = NavGuard.allowOpen(url);
        boolean ok = got == want && allowed == (want == E);
        n++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  (got " + got + " allow=" + allowed + ", want " + want + ")"));
        if (!ok) fails++;
    }

    static void orPkg(String name, String url, boolean want) {
        boolean got = NavGuard.allowOpenOrPackage(url);
        boolean ok = got == want;
        n++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  (got " + got + ", want " + want + ")"));
        if (!ok) fails++;
    }

    static void launched(String name, String url, boolean wantHandled) {
        boolean got = NavGuard.launchPackage(null, url);
        boolean ok = got == wantHandled;
        n++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  (got " + got + ", want " + wantHandled + ")"));
        if (!ok) fails++;
    }

    public static void main(String[] a) {
        // the app's own pages stay in the WebView
        check("asset start page", "file:///android_asset/www/index.html", A);
        check("asset page with query and hash", "file:///android_asset/www/about.html?x=1#top", A);
        check("asset sub folder", "file:///android_asset/www/modules/a/b.html", A);
        check("scheme in capitals", "FILE:///android_asset/www/index.html", A);
        check("leading spaces and newline", "  \n file:///android_asset/www/index.html", A);
        // out of the asset folder
        check("'..' out of android_asset", "file:///android_asset/../data/data/x/shared_prefs/a.xml", B);
        check("'..' inside the folder", "file:///android_asset/www/../www/index.html", B);
        check("encoded dot %2e", "file:///android_asset/%2e%2e/x", B);
        check("encoded dot %2E", "file:///android_asset/www/%2E./x", B);
        check("backslash", "file:///android_asset\\..\\x", B);
        check("encoded backslash", "file:///android_asset/www%5cx", B);
        check("asset folder in other case", "file:///ANDROID_ASSET/www/index.html", B);
        check("android_asset without slash", "file:///android_asset", B);
        check("lookalike folder", "file:///android_assets/www/index.html", B);
        check("file: elsewhere", "file:///sdcard/Download/x.html", B);
        check("file: app data", "file:///data/data/com.meridian.chat/files/x.html", B);
        check("file with host", "file://localhost/android_asset/www/index.html", B);
        // outside apps
        check("https", "https://github.com/kukirin-ui", E);
        check("https in capitals", "HTTPS://xdaforums.com/t/1", E);
        check("https with leading space", " https://x.com/termuxSolutions", E);
        check("mailto", "mailto:kalyx.solutions@proton.me?subject=Meridian", E);
        check("mailto in capitals", "MAILTO:a@b.c", E);
        check("https without host", "https://", B);
        check("https with empty host", "https:///etc/passwd", B);
        check("https without //", "https:github.com", B);
        check("mailto empty", "mailto:", B);
        // blocked
        check("http remote", "http://example.com/", B);
        check("http loopback", "http://127.0.0.1:8080/", B);
        check("http localhost", "http://localhost:8081/v1", B);
        check("intent:", "intent://scan/#Intent;scheme=zxing;package=com.x;end", B);
        check("javascript:", "javascript:alert(1)", B);
        check("javascript with spaces and case", "  JavaScript:alert(1)", B);
        check("tab inside scheme", "java\tscript:alert(1)", B);
        check("newline inside an https URL", "https://a.com/\nx", B);
        check("data:", "data:text/html,<script>alert(1)</script>", B);
        check("content:", "content://com.android.externalstorage.documents/x", B);
        check("blob:", "blob:file:///android_asset/abc", B);
        check("about:blank", "about:blank", B);
        check("tel:", "tel:123", B);
        check("market:", "market://details?id=com.termux", B);
        check("no scheme", "www/index.html", B);
        check("empty", "", B);
        check("only spaces", "   ", B);
        check("null", null, B);

        // request rules: outside only from the main frame with a user gesture
        req("https tap in main frame opens outside", "https://github.com/kukirin-ui", true, true, E);
        req("mailto tap in main frame opens outside", "mailto:a@b.c", true, true, E);
        req("https without gesture (script or redirect) blocked", "https://evil.example/", true, false, B);
        req("mailto without gesture blocked", "mailto:a@b.c", true, false, B);
        req("https in subframe with gesture blocked", "https://evil.example/", false, true, B);
        req("https in subframe without gesture blocked", "https://evil.example/", false, false, B);
        req("asset in main frame without gesture stays", "file:///android_asset/www/index.html", true, false, A);
        req("asset in subframe stays", "file:///android_asset/www/frame.html", false, false, A);
        req("http with gesture still blocked", "http://127.0.0.1:8080/", true, true, B);
        req("intent with gesture still blocked", "intent://x#Intent;end", true, true, B);


        // open / openUrl bridges (F-09): allowOpen is https and mailto only; allowOpenOrPackage also
        // allows a regex-valid package name (Parallel open only)
        // callers that work today
        open("gaming/parallel f-droid https", "https://f-droid.org/packages/com.termux/", E);
        open("gaming termux.api https", "https://f-droid.org/packages/com.termux.api/", E);
        open("catalogue https", "https://github.com/kukirin-ui", E);
        open("chat web-result https (untrusted host)", "https://example.com/search-result", E);
        open("https with leading space", " https://x.com/termuxSolutions", E);
        open("support mailto", "mailto:kalyx.solutions@proton.me?subject=Meridian%20support", E);
        open("chat support mailto", "mailto:kalyx.solutions@proton.me?subject=Meridian%20Chat%20support", E);
        open("parallel support mailto", "mailto:kalyx.solutions@proton.me?subject=Parallel%20support", E);
        open("nullcloud support mailto", "mailto:kalyx.solutions@proton.me?subject=NullCloud%20support", E);
        open("plain support mailto", "mailto:kalyx.solutions@proton.me", E);
        orPkg("https still allowed by allowOpenOrPackage", "https://f-droid.org/packages/com.termux/", true);
        orPkg("mailto still allowed by allowOpenOrPackage", "mailto:kalyx.solutions@proton.me", true);
        // blocked schemes and junk
        open("http remote", "http://example.com/", B);
        open("http loopback", "http://127.0.0.1:8080/", B);
        open("intent:", "intent://scan/#Intent;scheme=zxing;package=com.x;end", B);
        open("market:", "market://details?id=com.termux", B);
        open("tel:", "tel:123", B);
        open("content:", "content://com.android.externalstorage.documents/x", B);
        open("file asset (ok in WebView, not via open)", "file:///android_asset/www/index.html", B);
        open("file:", "file:///sdcard/Download/x.html", B);
        open("javascript:", "javascript:alert(1)", B);
        open("data:", "data:text/html,<script>alert(1)</script>", B);
        open("blob:", "blob:file:///android_asset/abc", B);
        open("empty", "", B);
        open("null", null, B);
        open("control char inside https", "https://a.com/\nx", B);
        orPkg("http still blocked by allowOpenOrPackage", "http://127.0.0.1:8080/", false);
        // bare package names: allowOpen / decideOpen block them; allowOpenOrPackage allows the regex
        open("com.termux blocked by allowOpen", "com.termux", B);
        orPkg("com.termux allowed by allowOpenOrPackage", "com.termux", true);
        open("com.termux.api blocked by allowOpen", "com.termux.api", B);
        orPkg("com.termux.api allowed by allowOpenOrPackage", "com.termux.api", true);
        open("two-segment a.b blocked by allowOpen", "a.b", B);
        orPkg("two-segment a.b allowed by allowOpenOrPackage", "a.b", true);
        open("underscore segment blocked by allowOpen", "com.foo_bar", B);
        orPkg("underscore segment allowed by allowOpenOrPackage", "com.foo_bar", true);
        open("leading space blocked by allowOpen", " com.termux", B);
        orPkg("leading space allowed by allowOpenOrPackage", " com.termux", true);
        open("capital first letter blocked by allowOpen", "Com.Termux", B);
        orPkg("capital first letter allowed by allowOpenOrPackage", "Com.Termux", true);
        open("com.termux/x", "com.termux/x", B);
        orPkg("com.termux/x blocked by allowOpenOrPackage", "com.termux/x", false);
        open("com..x", "com..x", B);
        orPkg("com..x blocked by allowOpenOrPackage", "com..x", false);
        open("trailing dot", "com.termux.", B);
        orPkg("trailing dot blocked by allowOpenOrPackage", "com.termux.", false);
        open("leading dot", ".com.termux", B);
        open("single segment", "termux", B);
        orPkg("single segment blocked by allowOpenOrPackage", "termux", false);
        open("starts with digit", "1com.termux", B);
        open("hyphen in segment", "com.termux-app", B);
        open("package: scheme", "package:com.termux", B);
        orPkg("package: scheme blocked by allowOpenOrPackage", "package:com.termux", false);
        open("space inside", "com. termux", B);
        launched("launchPackage leaves https to the open body", "https://f-droid.org/packages/com.termux/", false);
        launched("launchPackage leaves mailto to the open body", "mailto:kalyx.solutions@proton.me", false);
        launched("launchPackage handles com.termux (null context, no start)", "com.termux", true);
        launched("launchPackage ignores com..x", "com..x", false);
        launched("launchPackage ignores com.termux/x", "com.termux/x", false);

        System.out.println(fails == 0 ? "navguardtest: all " + n + " ok" : "navguardtest: " + fails + " of " + n + " failed");
        System.exit(fails == 0 ? 0 : 1);
    }
}
