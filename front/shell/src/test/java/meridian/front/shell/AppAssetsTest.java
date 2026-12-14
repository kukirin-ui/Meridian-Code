package meridian.front.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Which URLs on https://appassets.androidplatform.net are the app's files, and what Links does with them. */
public class AppAssetsTest {
    @Test public void pagesMapToTheWwwAssets() {
        assertEquals("www/index.html", AppAssets.path(AppAssets.START));
        assertEquals("www/modules/a/b.js", AppAssets.path("https://appassets.androidplatform.net/www/modules/a/b.js?v=2#x"));
        assertEquals("www/index.html", AppAssets.path("HTTPS://AppAssets.AndroidPlatform.net/www/index.html"));
    }

    @Test public void nothingOutsideWwwOrWithTricksIsServed() {
        for (String u : new String[] {
            "https://appassets.androidplatform.net/", "https://appassets.androidplatform.net/www/",
            "https://appassets.androidplatform.net/assets/www/index.html", "https://appassets.androidplatform.net/WWW/index.html",
            "https://appassets.androidplatform.net/www/../shared_prefs/a.xml", "https://appassets.androidplatform.net/www/%2e%2e/a",
            "https://appassets.androidplatform.net/www/a%20b.js", "https://appassets.androidplatform.net/www\\..\\a",
            "https://appassets.androidplatform.net/www//a.js", "https://appassets.androidplatform.net/www/a/",
            "https://appassets.androidplatform.net/www/a b.js", "https://appassets.androidplatform.net:444/www/index.html",
            "https://appassets.androidplatform.net.evil.com/www/index.html", "http://appassets.androidplatform.net/www/index.html",
            "file:///android_asset/www/index.html", null, "" }) assertNull(u, AppAssets.path(u));
    }

    @Test public void theHostIsMatchedWhole() {
        assertTrue(AppAssets.mine("https://appassets.androidplatform.net"));
        assertTrue(AppAssets.mine("https://appassets.androidplatform.net:444/x"));
        assertFalse(AppAssets.mine("https://appassets.androidplatform.net.evil.com/www/index.html"));
        assertFalse(AppAssets.mine("https://evil.com/appassets.androidplatform.net/www/index.html"));
    }

    @Test public void linksKeepAssetPagesInsideAndNeverOpenTheHostOutside() {
        assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide(AppAssets.START));
        assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide("https://appassets.androidplatform.net/www/about.html?x=1#top"));
        assertEquals(Links.BLOCK, Links.decide("https://appassets.androidplatform.net/www/../x"));
        assertEquals(Links.BLOCK, Links.decide("https://appassets.androidplatform.net/other"));
        assertEquals(Links.BLOCK, Links.decide("https://appassets.androidplatform.net/other", true, true));
        assertEquals(Links.BLOCK, Links.decideOpen(AppAssets.START));
        assertEquals(Links.OPEN_EXTERNAL, Links.decide("https://appassets.androidplatform.net.example.com/"));
        assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide("file:///android_asset/www/index.html"));
    }

    @Test public void typesForTheFilesThePagesUse() {
        assertEquals("text/html", AppAssets.mime("www/index.html"));
        assertEquals("text/javascript", AppAssets.mime("www/a.JS"));
        assertEquals("application/wasm", AppAssets.mime("www/x.wasm"));
        assertEquals("application/octet-stream", AppAssets.mime("www/LICENSE"));
        assertTrue(AppAssets.text("text/css"));
        assertFalse(AppAssets.text("image/png"));
    }
}
