package meridian.engine.router;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The http job URL rule (old Core WorkUrlsTest, unchanged but for the name): loopback http with a port, or any https address. */
public final class AllowedUrlTest {
    @Test
    public void loopbackHttpWithPortIsAllowed() {
        assertTrue(Router.allowedUrl("http://127.0.0.1:8080/v1/chat/completions"));
        assertTrue(Router.allowedUrl("http://localhost:8081/health"));
        assertTrue(Router.allowedUrl("http://127.0.0.1:8080"));
    }

    @Test
    public void httpsIsAllowed() {
        assertTrue(Router.allowedUrl("https://api.example.com/v1/chat"));
        assertTrue(Router.allowedUrl("https://127.0.0.1:8443/"));
    }

    @Test
    public void publicHttpIsRefused() {
        assertFalse(Router.allowedUrl("http://example.com/"));
        assertFalse(Router.allowedUrl("http://10.0.0.2:8080/"));
        assertFalse(Router.allowedUrl("http://127.0.0.2:8080/"));
    }

    @Test
    public void loopbackWithoutPortIsRefused() {
        assertFalse(Router.allowedUrl("http://127.0.0.1/"));
        assertFalse(Router.allowedUrl("http://localhost/"));
        assertFalse(Router.allowedUrl("http://127.0.0.1:/x"));
        assertFalse(Router.allowedUrl("http://127.0.0.1:65536/"));
        assertFalse(Router.allowedUrl("http://localhost:99999/"));
        assertTrue(Router.allowedUrl("http://127.0.0.1:65535/"));
    }

    @Test
    public void userInfoTrickIsRefused() {
        assertFalse(Router.allowedUrl("http://127.0.0.1:1@other.host/"));
        assertFalse(Router.allowedUrl("http://localhost:x@other.host:80/"));
    }

    @Test
    public void lookalikeHostsAreRefused() {
        assertFalse(Router.allowedUrl("http://localhost.other.host:8080/"));
        assertFalse(Router.allowedUrl("http://127.0.0.1.other.host:8080/"));
    }

    @Test
    public void otherSchemesAndEmptyAreRefused() {
        assertFalse(Router.allowedUrl(null));
        assertFalse(Router.allowedUrl(""));
        assertFalse(Router.allowedUrl("HTTP://127.0.0.1:8080/"));
        assertFalse(Router.allowedUrl("file:///sdcard/x"));
        assertFalse(Router.allowedUrl("ftp://127.0.0.1:21/"));
        assertFalse(Router.allowedUrl("javascript:alert(1)"));
    }
}
