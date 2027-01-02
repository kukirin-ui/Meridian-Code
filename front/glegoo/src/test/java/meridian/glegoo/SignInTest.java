package meridian.glegoo;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.Test;

import meridian.kernel.json.Json;

/** the sign-in, and the words of Google's doors (on what Google answered on 2 January 2027) */
public final class SignInTest {
    private static final String FILE = "{\"installed\":{\"client_id\":\"123456789012-abcdefghijklmnop.apps.googleusercontent.com\",\"project_id\":\"my-project-1\",\"client_secret\":\"made-up-for-the-test\",\"redirect_uris\":[\"http://localhost\"]}}";

    @Test public void onlyTheRightFileFromGoogleIsTaken() {
        Map<String, String> c = SignIn.client(FILE);
        assertNull(c.get("why")); assertEquals("my-project-1", c.get("project")); assertEquals("made-up-for-the-test", c.get("secret"));
        assertTrue(SignIn.client(FILE.replace("installed", "web")).get("why").contains("Desktop app"));
        for (String bad : new String[] { null, "", "[]", "{}", "not json", FILE.replace(".apps.googleusercontent.com", ".example.com"), FILE.replace("my-project-1", "a b") }) assertNotNull(String.valueOf(bad), SignIn.client(bad).get("why"));
    }
    /** the example of RFC 7636, appendix B */
    @Test public void theChallengeIsTheOneOfTheStandard() { assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", SignIn.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")); }
    @Test public void theAddressForTheBrowserHoldsNoSecret() {
        Map<String, String> c = SignIn.client(FILE); String u = SignIn.authUrl(c.get("id"), 40123, SignIn.scopes("colab", true), "STATE", "CHALLENGE");
        assertTrue(u, u.startsWith("https://accounts.google.com/o/oauth2/v2/auth?client_id=") && u.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A40123&") && u.contains("code_challenge_method=S256") && u.contains("state=STATE") && u.contains("auth%2Fcolaboratory&"));
        assertFalse(u, u.contains("GOCSPX"));
    }
    @Test public void onlyTheAnswerToThisSignInCounts() {
        assertEquals("4/0Ab_x", SignIn.answer("GET /?state=S1&code=4%2F0Ab_x&scope=a HTTP/1.1", "S1").get("code"));
        assertNull("another page knocked", SignIn.answer("GET /?state=S2&code=evil HTTP/1.1", "S1"));
        assertNull(SignIn.answer("GET /?code=evil HTTP/1.1", "S1")); assertNull(SignIn.answer("GET /favicon.ico HTTP/1.1", "S1")); assertNull(SignIn.answer("POST /?state=S1&code=x HTTP/1.1", "S1")); assertNull(SignIn.answer(null, "S1"));
        assertTrue(SignIn.answer("GET /?error=access_denied&state=S1 HTTP/1.1", "S1").get("why").contains("did not allow"));
    }
    @Test public void tokensAreReadAndAnEndedSignInIsSaid() {
        Map<String, Object> t = SignIn.tokens(200, "{\"access_token\":\"a1\",\"expires_in\":3599,\"refresh_token\":\"r1\",\"scope\":\"s1\"}", 1000, null);
        assertEquals("r1", t.get("refresh")); assertEquals(1000.0 + 3539000, t.get("until"));
        Map<String, Object> n = SignIn.tokens(200, "{\"access_token\":\"a2\",\"expires_in\":3599}", 1000, t);
        assertEquals("a2", n.get("access")); assertEquals("kept from before", "r1", n.get("refresh")); assertEquals("s1", n.get("scope"));
        assertEquals(true, SignIn.tokens(400, "{\"error\":\"invalid_grant\"}", 1, t).get("ended"));
        assertNull("a fault at Google ends nothing", SignIn.tokens(503, "<html>", 1, t).get("ended")); assertNotNull(SignIn.tokens(0, "", 1, t).get("why"));
    }
    @Test public void aServiceIsConnectedOnlyWithAllItNeeds() {
        String both = SignIn.scopes("drive", false) + " " + SignIn.scopes("calendar", true);
        assertTrue(SignIn.covers(both, SignIn.scopes("drive", false))); assertTrue("writing holds reading", SignIn.covers(both, SignIn.scopes("calendar", false)));
        assertFalse(SignIn.covers(both, SignIn.scopes("drive", true))); assertFalse(SignIn.covers("", SignIn.scopes("colab", false))); assertFalse(SignIn.covers(both, "")); assertFalse(SignIn.covers(null, SignIn.scopes("gmail", false)));
    }

    @SuppressWarnings("unchecked")
    @Test public void everyToolGoogleHasIsReadWithItsKind() throws Exception {
        Path f = Path.of("test/google-tools.json"); if (!Files.isRegularFile(f)) f = Path.of("front/glegoo/test/google-tools.json");
        Map<String, Object> all = (Map<String, Object>) Json.parse(new String(Files.readAllBytes(f), StandardCharsets.UTF_8)); int n = 0;
        for (Map.Entry<String, Object> e : all.entrySet()) {
            List<Object> l = (List<Object>) Mcp.tools(200, Json.json(e.getValue())).get("tools"); assertFalse(e.getKey(), l.isEmpty()); n += l.size();
            assertFalse(e.getKey() + " has a scope", SignIn.scopes(e.getKey(), false).isEmpty());
            for (Object o : l) { Map<String, Object> t = (Map<String, Object>) o; String name = String.valueOf(t.get("name")), kind = String.valueOf(t.get("kind"));
                if (name.matches("(delete|trash)_.*")) assertEquals(name, "delete", kind);
                if (name.matches("(list|get|search|read)_.*")) assertEquals(name, "read", kind);
                if (name.matches("(send|create|update)_.*")) assertNotEquals(name, "read", kind); }
        }
        assertEquals(10, all.size()); assertEquals(111, n);
    }
    @Test public void aToolThatDoesNotSayWhatItDoesCountsAsDeleting() { assertEquals("delete", Mcp.kind(null)); assertEquals("delete", Mcp.kind(new LinkedHashMap<>())); }
    @Test public void answersComeWholeOrStreamedAndFaultsAreSaid() {
        String ok = "{\"id\":2,\"jsonrpc\":\"2.0\",\"result\":{\"content\":[{\"type\":\"text\",\"text\":\"hi\"}],\"structuredContent\":{\"stdout\":\"42\\n\"}}}";
        assertEquals("hi", Mcp.result(200, ok).get("text"));
        Map<String, Object> s = Mcp.result(200, "event: message\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/progress\",\"params\":{}}\n\nevent: message\ndata: " + ok + "\n\n");
        assertEquals("{stdout=42\n}", String.valueOf(s.get("data")));
        assertEquals(true, Mcp.result(401, "{\"id\":2,\"jsonrpc\":\"2.0\",\"result\":{\"content\":[{\"text\":\"Request is missing required authentication credential.\",\"type\":\"text\"}],\"isError\":true}}").get("signin"));
        assertEquals("also when nothing readable came with it", true, Mcp.result(401, "").get("signin"));
        assertTrue(String.valueOf(Mcp.result(0, "").get("why")).contains("could not be reached")); assertTrue(String.valueOf(Mcp.result(503, "<html>").get("why")).contains("fault of its own")); assertNotNull(Mcp.tools(200, "{}").get("why"));
        assertEquals("nope", Mcp.result(400, "{\"jsonrpc\":\"2.0\",\"id\":1,\"error\":{\"code\":-32602,\"message\":\"nope\"}}").get("why"));
    }
}
