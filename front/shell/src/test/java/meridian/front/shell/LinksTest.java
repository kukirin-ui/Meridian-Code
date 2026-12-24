package meridian.front.shell;

import static org.junit.Assert.*;

import org.junit.Test;

/** The old NavGuardTest's cases, unchanged, and Chat's open list. */
public final class LinksTest {
    @Test public void theOldNavGuardCasesAllPass() { assertEquals(0, LinksOld.run()); assertTrue(LinksOld.n > 50); }

    @Test public void afterTheMoveFileAssetsAreNoLongerPages() {
        String page = "file:///android_asset/www/index.html";
        assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide(page));
        try {
            Links.moved(true);
            assertEquals(Links.BLOCK, Links.decide(page));
            assertEquals(Links.BLOCK, Links.decide("FILE:///android_asset/www/meridian-origin-move.html"));
            assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide(AppAssets.START));
            assertEquals(Links.OPEN_EXTERNAL, Links.decide("https://github.com/"));
        } finally {
            Links.moved(false);
        }
        assertEquals(Links.ALLOW_IN_WEBVIEW, Links.decide(page));
    }


    @Test public void allowsOnlyHttpAndHttpsSchemes() {
        // accepted
        assertTrue(Links.allowsHttpOrHttps("http://example.com/path"));
        assertTrue(Links.allowsHttpOrHttps("https://example.com/path"));
        assertTrue(Links.allowsHttpOrHttps("HTTP://Example.COM"));
        assertTrue(Links.allowsHttpOrHttps("Https://example.com"));
        assertTrue(Links.allowsHttpOrHttps("  https://example.com  "));
        // rejected schemes
        assertFalse(Links.allowsHttpOrHttps("javascript:alert(1)"));
        assertFalse(Links.allowsHttpOrHttps("file:///etc/passwd"));
        assertFalse(Links.allowsHttpOrHttps("intent://scan/#Intent;scheme=http;end"));
        assertFalse(Links.allowsHttpOrHttps("content://contacts/people"));
        assertFalse(Links.allowsHttpOrHttps("data:text/html,<script>"));
        assertFalse(Links.allowsHttpOrHttps("mailto:user@example.com"));
        // missing / relative / malformed
        assertFalse(Links.allowsHttpOrHttps(null));
        assertFalse(Links.allowsHttpOrHttps(""));
        assertFalse(Links.allowsHttpOrHttps("example.com"));
        assertFalse(Links.allowsHttpOrHttps("/relative/path"));
        assertFalse(Links.allowsHttpOrHttps("ht!tp://bad"));
    }
    @Test public void chatOpensOnlyItsSitesAndTheSupportMail() {
        assertTrue(Links.chatOpens("https://github.com/x"));
        assertTrue(Links.chatOpens(" https://en.wikipedia.org/wiki/X "));
        assertTrue(Links.chatOpens("https://huggingface.co/Qwen"));
        assertTrue(Links.chatOpens("mailto:kalyx.solutions@proton.me?subject=x"));
        assertFalse(Links.chatOpens("mailto:someone@else.com"));
        for (String more : new String[] { ".evil.com", ",evil@x.com", "?bcc=evil@x.com", "?subject=x&cc=evil@x.com" }) assertFalse(more, Links.chatOpens("mailto:kalyx.solutions@proton.me" + more));
        assertFalse(Links.chatOpens("https://./"));
        assertFalse(Links.chatOpens("https://evilgithub.com/"));
        assertFalse(Links.chatOpens("https://github.com.evil.io/"));
        assertFalse(Links.chatOpens("http://github.com/"));
        assertFalse(Links.chatOpens("intent://github.com"));
        assertEquals(108, Links.CHAT_SITES.length);
    }
}
