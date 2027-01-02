package com.meridian.glegoo;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import meridian.kernel.json.Json;

/** What Google gave (the client file, the sign-in), encrypted with a key that never leaves this phone's Android Keystore. Never in a backup, never in the page, never in a log. */
final class Vault {
    private static final String KEY = "glegoo.vault.1";
    private final Context c;
    Vault(Context c) { this.c = c; }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (ks.getKey(KEY, null) instanceof SecretKey) return (SecretKey) ks.getKey(KEY, null);
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }
    /** the kept map, or null when there is none or this phone can no longer open it */
    @SuppressWarnings("unchecked")
    synchronized Map<String, Object> get(String name) {
        File f = new File(c.getFilesDir(), name);
        if (!f.isFile()) return null;
        try {
            byte[] b = Files.readAllBytes(f.toPath());
            Cipher x = Cipher.getInstance("AES/GCM/NoPadding"); x.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, b, 0, 12)); x.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            Object o = Json.parse(new String(x.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8));
            return o instanceof Map ? (Map<String, Object>) o : null;
        } catch (GeneralSecurityException | IOException | RuntimeException e) { android.util.Log.w("glegoo", name + " could not be opened", e); return null; }
    }
    /** null when it was kept, else why not */
    synchronized String put(String name, Map<String, ?> v) {
        try {
            Cipher x = Cipher.getInstance("AES/GCM/NoPadding"); x.init(Cipher.ENCRYPT_MODE, key()); x.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            byte[] iv = x.getIV(), e = x.doFinal(Json.json(new LinkedHashMap<String, Object>(v)).getBytes(StandardCharsets.UTF_8)), b = new byte[12 + e.length];
            System.arraycopy(iv, 0, b, 0, 12); System.arraycopy(e, 0, b, 12, e.length);
            File f = new File(c.getFilesDir(), name), t = new File(c.getFilesDir(), name + ".new");
            Files.write(t.toPath(), b); Files.move(t.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            return null;
        } catch (GeneralSecurityException | IOException e) { android.util.Log.w("glegoo", name + " could not be kept", e); return "This phone could not keep it safely, so it was not kept."; }
    }
    synchronized void drop(String name) { File f = new File(c.getFilesDir(), name); if (f.isFile() && !f.delete()) android.util.Log.w("glegoo", name + " was not deleted"); }
}
