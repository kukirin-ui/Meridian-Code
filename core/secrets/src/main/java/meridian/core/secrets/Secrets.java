package meridian.core.secrets;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Chat's keys for the online models and Hugging Face, written in Java from the old shell's smali (SecretStore; d0.a, b).
 * The format is the old one, so the keys a phone already holds still open after the update: each key is sealed with
 * AES/GCM (no padding, 128-bit tag) under the Android Keystore key "meridian_chat_secret_v1" and kept in the
 * preferences "meridian_chat_secrets" as base64 (no wrap) of [int iv length][iv][ciphertext]. An empty key removes its
 * slot. The Keystore and the preferences are SecretStore in src/android; here are the slots, the sealing and the rules.
 */
public final class Secrets {
    public static final String ALIAS = "meridian_chat_secret_v1", PREFS = "meridian_chat_secrets";
    public static final String KEY_API = "api_key_blob", KEY_HF = "hf_token_blob";


    /** where the slots are kept: the old preferences on the phone, a map in the tests */
    public interface Slots { String get(String slot); void put(String slot, String value); void remove(String slot); }

    final Slots slots; final SecretKey key;

    public Secrets(Slots slots, SecretKey key) { this.slots = slots; this.key = key; }

    /** d0.b: a provider name that has a key slot */
    public static boolean provider(String p) { return meridian.cloud.platforms.Providers.known(p); }

    /** slotFor: OpenRouter and an empty name keep the first slot (api_key_blob); every other provider its own */
    public static String slotFor(String p) {
        if (p == null || p.isEmpty() || "openrouter".equals(p)) return KEY_API;
        return "api_key_blob." + p.replaceAll("[^a-z0-9]", "");
    }

    public static String seal(SecretKey key, String text) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = c.getIV(), ct = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
        ByteBuffer b = ByteBuffer.allocate(4 + iv.length + ct.length);
        b.putInt(iv.length).put(iv).put(ct);
        return Base64.getEncoder().encodeToString(b.array());
    }

    public static String open(SecretKey key, String blob) throws Exception {
        ByteBuffer b = ByteBuffer.wrap(Base64.getDecoder().decode(blob));
        int n = b.getInt(); if (n < 1 || n > 64 || n > b.remaining()) throw new IllegalArgumentException("a damaged key");   /* a wild length asked for gigabytes */
        byte[] iv = new byte[n]; b.get(iv);
        byte[] ct = new byte[b.remaining()]; b.get(ct);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        return new String(c.doFinal(ct), StandardCharsets.UTF_8);
    }

    /** getBlob: the key in a slot, "" when there is none or it cannot be opened */
    public String get(String slot) {
        try { String b = slots.get(slot); return b == null || b.isEmpty() ? "" : open(key, b); } catch (Exception e) { return ""; }
    }

    /* the sealed text of a slot that did open. Chat asks "is there a key" at every drawing, and each opening is a trip to the
       phone's secure chip: the answer holds as long as the sealed text is the same. The key itself is never kept here */
    private final java.util.Map<String, String> opened = new java.util.concurrent.ConcurrentHashMap<>();
    int openings;   /* for the test */
    boolean has(String slot) {
        String b = slots.get(slot); if (b == null || b.isEmpty()) return false;
        if (b.equals(opened.get(slot))) return true;
        openings++; if (get(slot).isEmpty()) return false;
        opened.put(slot, b); return true;
    }

    /** putBlob: an empty key removes the slot */
    public void put(String slot, String text) throws Exception {
        if (text == null) text = "";
        if (text.isEmpty()) { slots.remove(slot); return; }
        slots.put(slot, seal(key, text));
    }

    public String apiKey() { return get(KEY_API); }
    public boolean hasApiKey() { return has(KEY_API); }
    public void putApiKey(String k) throws Exception { put(KEY_API, k); }

    public String hfToken() { return get(KEY_HF); }
    public boolean hasHfToken() { return has(KEY_HF); }
    public void putHfToken(String k) throws Exception { put(KEY_HF, k == null ? "" : k.trim()); }

    /** getProviderKey: its slot; "custom" with an empty slot falls back to the first slot */
    public String providerKey(String p) {
        String k = get(slotFor(p));   /* no other slot stands in: a server of the owner's own got OpenRouter's key */
        return k == null ? "" : k;
    }
    public boolean hasProviderKey(String p) { return has(slotFor(p)); }
    public void putProviderKey(String p, String k) throws Exception { put(slotFor(p), k == null ? "" : k.trim()); }

    /* ---------------------------------------------------------------- the page's calls (Deck), their answers word for word */

    public String saveApiKey(String k) {
        try { putApiKey(k == null ? "" : k.trim()); return hasApiKey() ? "saved" : "cleared"; } catch (Exception e) { return "fail"; }
    }

    public boolean hasProviderKeyFor(String p) { return provider(p) && hasProviderKey(p); }

    public String saveProviderKey(String p, String k) {
        if (!provider(p)) return "fail";
        try { putProviderKey(p, k); return hasProviderKey(p) ? "saved" : "cleared"; } catch (Exception e) { return "fail"; }
    }
}
