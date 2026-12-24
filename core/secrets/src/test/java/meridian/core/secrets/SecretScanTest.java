package meridian.core.secrets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.Test;

/** Core's scan finds the kinds of secret, never their values (the old Core SecretsTest; the list itself is generated, so no drift test). */
public class SecretScanTest {
    /* synthetic secrets only, built at run time so no scanner mistakes this file for a leak */
    static final String GH = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2", SK = "sk-" + "abcdefghijklmnop1234", HF = "hf_" + "abcdefghijklmnopqrstuv";

    @Test public void findsKindsNotValues() {
        List<String> f = SecretScan.scan("use " + GH + " and " + SK + " and " + HF + " Authorization: Bearer abcdefghij123");
        String all = String.join(",", f);
        assertTrue(all, all.contains("github x1") && all.contains("sk-key x1") && all.contains("huggingface x1") && all.contains("auth-header x1"));
        assertFalse("never the value", all.contains(GH) || all.contains(SK));
        assertTrue(String.join(",", SecretScan.scan("-----BEGIN OPENSSH PRIVATE KEY-----\nabc")).contains("private-key x1"));
        assertTrue(String.join(",", SecretScan.scan("https://user:hunter2pass@example.org/x")).contains("url-password"));
        assertEquals(18, SecretRules.RULES.length);
        /* what people and programs say about a token is no token */
        for (String said : new String[] { "Access token expired or revoked", "No credentials or token expired.", "a basic understanding of tokens", "Personal Access Token lacking permissions" }) assertEquals(said, SecretScan.mask(said));
        assertEquals("Authorization: Basic <SECRET>", SecretScan.mask("Authorization: Basic abcdef"));
        /* a value in quotes goes whole, with its blanks and its escaped quotes; the names of a cloud's keys count too */
        assertEquals("password: \"<SECRET>\" x", SecretScan.mask("password: \"two \\\" words\" x"));
        assertFalse(SecretScan.mask("AWS_SECRET_ACCESS_KEY=abcd/efgh+ij").contains("efgh"));
        for (String n : new String[] { "GROQ_API_KEY", "apiKey", "DB_PWD", "my-token", "SESSION_ID", "Authorization", "client_secret" }) assertTrue(n, SecretScan.secretName(n));
        for (String n : new String[] { "KEYBOARD", "AUTHOR", "PWD", "OLDPWD", "max_tokens", "promptTokens", "TOKENIZERS_PARALLELISM", "bypass", "", null }) assertFalse(String.valueOf(n), SecretScan.secretName(n));
    }

    @Test public void maskedTextAndPlainWordsAreClean() {
        assertTrue(SecretScan.scan("export API_TOKEN=<SECRET>; Authorization: Bearer <SECRET>").isEmpty());
        assertTrue(SecretScan.scan("How to reset a forgotten password on Termux").isEmpty());
        assertTrue(SecretScan.scan("").isEmpty());
        assertTrue(SecretScan.scan(null).isEmpty());
    }

    @Test public void depthAndSizeLimitsFailClosed() {
        Object deep = GH;
        for (int i = 0; i < 8; i++) deep = java.util.Collections.singletonMap("level", deep);
        assertTrue(String.join(",", SecretScan.scanValues(deep)).contains("scan-incomplete x1"));

        Map<String, Object> large = new LinkedHashMap<>();
        large.put("body", "a".repeat(40001) + GH);
        assertTrue(String.join(",", SecretScan.scanValues(large)).contains("scan-incomplete x1"));
    }

    @Test public void scanValuesLooksAtValuesNotKeys() {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("title", "x"); card.put("token", "short"); card.put("keys", Arrays.asList("token", "auth"));
        assertTrue("a field named token is not a secret", SecretScan.scanValues(card).isEmpty());
        card.put("method", "run with " + GH);
        assertEquals(1, SecretScan.scanValues(card).size());
        Map<String, Object> deep = new LinkedHashMap<>(), b = new LinkedHashMap<>(); b.put("b", SK); deep.put("a", Arrays.asList(b));
        Map<String, Object> top = new LinkedHashMap<>(); top.put("deep", deep);
        assertFalse(SecretScan.scanValues(top).isEmpty());
    }

    /* mask: the same rules replace the values, so a text that leaves Core (Self-Test's report) carries none */
    /** every pair of a cookie is a secret, not only the first; and what is masked stays as it is when it is masked again */
    @Test public void aWholeCookieAndAPgpKeyAreMasked() {
        String c = SecretScan.mask("GET /\r\nCookie: a=1; session=abcdef; csrf=xyz\r\nHost: x");
        assertEquals("GET /\r\nCookie: <SECRET>\r\nHost: x", c); assertEquals(c, SecretScan.mask(c)); assertEquals("'Cookie: ", SecretScan.mask("'Cookie: "));
        assertEquals("<SECRET>\nend", SecretScan.mask("-----BEGIN PGP PRIVATE KEY BLOCK-----\nabc\n-----END PGP PRIVATE KEY BLOCK-----\nend"));
    }

    @Test public void maskReplacesEveryKnownSecretAndKeepsTheRest() {
        String in = "E chromium: Authorization: Bearer abcdef123456 at https://user:pw123@host/x; api_key=QWERTY987654 " + SK
            + "\n-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----\nplain words stay";
        String out = SecretScan.mask(in);
        assertTrue(out, SecretScan.scan(out).isEmpty());
        assertTrue(out, out.contains("Bearer <SECRET>") && out.contains("https://<SECRET>@host/x") && out.contains("api_key=<SECRET>") && out.endsWith("plain words stay"));
        assertFalse(out, out.contains("MIIEow"));
        assertEquals("", SecretScan.mask(null));
    }

    /** a long text without blanks took seconds on the page: one rule read it from every letter anew */
    @Test(timeout = 3000) public void aLongTextIsReadOnce() {
        for (String t : new String[] { "r", "a.b-c+", "api_key_", "token ", "eyJabcdefghijk.", "Cookie: " }) SecretScan.mask(t.repeat(200000 / t.length()));
        assertFalse(SecretScan.mask("git+https://user:hunter2pass@example.org/x").contains("hunter2pass"));
    }
}
