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

    @Test public void chatOpensOnlyItsSitesAndTheSupportMail() {
        assertTrue(Links.chatOpens("https://github.com/x"));
        assertTrue(Links.chatOpens(" https://en.wikipedia.org/wiki/X "));
        assertTrue(Links.chatOpens("https://huggingface.co/Qwen"));
        assertTrue(Links.chatOpens("mailto:kalyx.solutions@proton.me?subject=x"));
        assertFalse(Links.chatOpens("mailto:someone@else.com"));
        assertFalse(Links.chatOpens("https://evilgithub.com/"));
        assertFalse(Links.chatOpens("https://github.com.evil.io/"));
        assertFalse(Links.chatOpens("http://github.com/"));
        assertFalse(Links.chatOpens("intent://github.com"));
        assertEquals(109, Links.CHAT_SITES.length);
    }
}
