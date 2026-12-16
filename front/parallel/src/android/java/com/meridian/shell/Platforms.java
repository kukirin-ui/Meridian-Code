package com.meridian.shell;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Parallel's old API-platform file (api-platforms.bin), written from MainActivity.A and Deck.loadPlatforms / savePlatforms.
 * AES/GCM in the Android keystore under meridian.platforms. The file is a 12-byte nonce and then the ciphertext.
 * FamilyCloud.move reads it once and empties it; Chat keeps the keys after that.
 */
public final class Platforms {
    static final String FILE = "api-platforms.bin";
    static final String ALIAS = "meridian.platforms";

    private Platforms() { }

    public static String load(Context ctx) {
        try {
            File f = new File(ctx.getFilesDir(), FILE);
            if (!f.isFile() || f.length() < 13 || f.length() > 0x10000) return "{}";
            byte[] all = new byte[(int) f.length()];
            try (FileInputStream in = new FileInputStream(f)) {
                int n = 0;
                while (n < all.length) {
                    int r = in.read(all, n, all.length - n);
                    if (r < 0) break;
                    n += r;
                }
                if (n < 13) return "{}";
            }
            byte[] iv = java.util.Arrays.copyOfRange(all, 0, 12);
            byte[] body = java.util.Arrays.copyOfRange(all, 12, all.length);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            String text = new String(c.doFinal(body), StandardCharsets.UTF_8);
            if (text.isEmpty() || text.charAt(0) != '{') return "{}";
            return text;
        } catch (Exception e) { return "{}"; }
    }

    public static String save(Context ctx, String raw) {
        if (raw == null) return "Nothing to store.";
        String text = raw.trim();
        if (text.isEmpty() || text.length() > 0x7d00 || text.charAt(0) != '{') return "That key file is not valid.";
        try {
            JSONObject o = new JSONObject(text);
            String bad = items(o.optJSONArray("items"));
            if (bad != null) return bad;
            JSONObject active = o.optJSONObject("active");
            if (active != null) {
                String base = active.optString("base", "");
                if (base.length() > 0 && !base.startsWith("https://")) return "The address must start with https://";
                if (active.optString("key", "").length() > 0x200) return "That field is too long.";
            }
            byte[] plain = text.getBytes(StandardCharsets.UTF_8);
            /* load() accepts at most 64 KiB including the 12-byte nonce and 16-byte GCM tag. */
            if (plain.length > 0x10000 - 28) return "That key file is too large.";
            byte[] iv = new byte[12];
            new java.security.SecureRandom().nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            byte[] enc = c.doFinal(plain);
            File dir = ctx.getFilesDir();
            File f = new File(dir, FILE);
            File tmp = new File(dir, FILE + ".tmp");
            try {
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(iv);
                    out.write(enc);
                    out.getFD().sync();
                }
                try {
                    Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                } catch (AtomicMoveNotSupportedException e) {
                    Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
                }
            } finally {
                if (tmp.exists() && !tmp.delete()) android.util.Log.w("front.parallel", "the temporary platform-key file could not be removed");
            }
            return "ok";
        } catch (Exception e) { return "The key could not be stored."; }
    }

    static String items(JSONArray items) throws Exception {
        if (items == null) return null;
        if (items.length() > 32) return "This plan keeps 32 API platforms.";
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) return "That key file is not valid.";
            String base = it.optString("base", "");
            if (base.length() > 0xc8 || it.optString("key", "").length() > 0x200 || it.optString("model", "").length() > 0x78)
                return "That field is too long.";
            if (base.length() > 0 && !base.startsWith("https://")) return "The address must start with https://";
        }
        return null;
    }

    static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
            g.generateKey();
        }
        return (SecretKey) ks.getKey(ALIAS, null);
    }
}
