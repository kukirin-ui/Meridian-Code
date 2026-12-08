package meridian.core.secrets;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import java.security.KeyStore;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

/**
 * The phone side of Secrets, written in Java from the old shell's smali (SecretStore.ensureKey, key, prefs): the
 * Android Keystore key "meridian_chat_secret_v1" (AES-256, GCM, no padding, made once) and the preferences
 * "meridian_chat_secrets". A Keystore that cannot be opened gives no Secrets (null): the page then sees no keys.
 */
public final class SecretStore {
    private SecretStore() { }

    public static Secrets open(Context ctx) {
        try { return new Secrets(slots(ctx.getSharedPreferences(Secrets.PREFS, 0)), key()); } catch (Exception e) { return null; }
    }

    static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (!ks.containsAlias(Secrets.ALIAS)) {
            KeyGenerator g = KeyGenerator.getInstance("AES", "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(Secrets.ALIAS, 3).setBlockModes("GCM").setEncryptionPaddings("NoPadding").setKeySize(256).build());
            g.generateKey();
        }
        return ((KeyStore.SecretKeyEntry) ks.getEntry(Secrets.ALIAS, null)).getSecretKey();
    }

    static Secrets.Slots slots(final SharedPreferences p) {
        return new Secrets.Slots() {
            public String get(String s) { return p.getString(s, null); }
            public void put(String s, String v) { p.edit().putString(s, v).apply(); }
            public void remove(String s) { p.edit().remove(s).apply(); }
        };
    }
}
