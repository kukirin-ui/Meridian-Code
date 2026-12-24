package meridian.core.secrets;

import static org.junit.Assert.*;

import java.nio.ByteBuffer;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import org.junit.Test;

/** The old SecretStore's slots, format and answers, with a software AES key in place of the Keystore's. */
public final class SecretsTest {
    static final class MapSlots implements Secrets.Slots {
        final Map<String, String> m = new HashMap<>();
        public String get(String s) { return m.get(s); }
        public void put(String s, String v) { m.put(s, v); }
        public void remove(String s) { m.remove(s); }
    }
    static SecretKey aes() throws Exception { KeyGenerator g = KeyGenerator.getInstance("AES"); g.init(256); return g.generateKey(); }

    @Test public void slotsAreTheOldOnes() {
        assertEquals("api_key_blob", Secrets.slotFor("openrouter"));
        assertEquals("api_key_blob", Secrets.slotFor(""));
        assertEquals("api_key_blob", Secrets.slotFor(null));
        assertEquals("api_key_blob.groq", Secrets.slotFor("groq"));
        assertEquals("api_key_blob.xai", Secrets.slotFor("x-ai"));
        assertTrue(Secrets.provider("custom") && Secrets.provider("nvidia")); assertFalse(Secrets.provider("anthropic"));
    }

    @Test public void theBlobFormatIsLengthIvCiphertext() throws Exception {
        SecretKey k = aes(); String blob = Secrets.seal(k, "sk-123 šđ");
        ByteBuffer b = ByteBuffer.wrap(Base64.getDecoder().decode(blob));
        int n = b.getInt(); assertEquals(12, n);
        assertEquals(4 + 12 + "sk-123 šđ".getBytes("UTF-8").length + 16, Base64.getDecoder().decode(blob).length);
        assertEquals("sk-123 šđ", Secrets.open(k, blob));
        assertFalse(blob.contains("\n"));
    }

    @Test public void thePagesAnswers() throws Exception {
        MapSlots m = new MapSlots(); Secrets s = new Secrets(m, aes());
        assertFalse(s.hasApiKey());
        assertEquals("saved", s.saveApiKey("  or-key  ")); assertEquals("or-key", s.apiKey());
        assertTrue(s.hasProviderKeyFor("openrouter"));
        assertEquals("fail", s.saveProviderKey("anthropic", "x")); assertFalse(s.hasProviderKeyFor("anthropic"));
        assertEquals("saved", s.saveProviderKey("groq", " gk ")); assertEquals("gk", s.providerKey("groq"));
        assertFalse("OpenRouter's key never goes to a server of the owner's own", s.hasProviderKeyFor("custom")); assertEquals("", s.providerKey("custom"));
        assertEquals("cleared", s.saveProviderKey("groq", "")); assertFalse(m.m.containsKey("api_key_blob.groq"));
        assertEquals("cleared", s.saveApiKey(null)); assertFalse(s.hasProviderKeyFor("custom"));
        m.m.put("api_key_blob", "not a blob"); assertEquals("", s.apiKey());
        m.m.put("api_key_blob", java.util.Base64.getEncoder().encodeToString(new byte[] { 0x7f, -1, -1, -9, 1, 2 })); assertEquals("a damaged length asks for no memory", "", s.apiKey());
    }

    /** Chat asks at every drawing; the secure chip is asked once for each key, and again only when the key changed */
    @Test public void aKeyIsOpenedOnceToKnowItIsThere() throws Exception {
        MapSlots m = new MapSlots(); Secrets s = new Secrets(m, aes()); s.saveProviderKey("custom", "local"); int n = s.openings;
        for (int i = 0; i < 50; i++) assertTrue(s.hasProviderKeyFor("custom"));
        assertEquals(n, s.openings); assertTrue(n <= 1);
        s.saveProviderKey("custom", "other"); assertTrue(s.hasProviderKeyFor("custom")); assertEquals("other", s.providerKey("custom"));
        s.saveProviderKey("custom", ""); assertFalse(s.hasProviderKeyFor("custom"));
        m.m.put("api_key_blob.groq", "not a blob"); assertFalse(s.hasProviderKeyFor("groq"));
    }
}
