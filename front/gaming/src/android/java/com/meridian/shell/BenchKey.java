package com.meridian.shell;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;

/**
 * The bench card's signature (smali b.c and b.g, and a.b). One key in AndroidKeyStore, alias meridian_bench_v1,
 * EC P-256, SHA256withECDSA. The page checks the signature with the same key, so it proves this install signed it.
 */
public final class BenchKey {
    static final String STORE = "AndroidKeyStore";
    static final String ALIAS = "meridian_bench_v1";

    private BenchKey() { }

    /** b.c: create the key if the alias is not there yet. */
    public static void ensure() throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return;
        KeyPairGenerator gen = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE);
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
            .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256);
        if (Build.VERSION.SDK_INT >= 28) b.setUnlockedDeviceRequired(false);
        gen.initialize(b.build());
        gen.generateKeyPair();
    }

    /** b.g: Base64 flag 11 (URL_SAFE | NO_WRAP | NO_PADDING). */
    public static String sign(String text) throws Exception {
        ensure();
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        PrivateKey key = (PrivateKey) ks.getKey(ALIAS, null);
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(key);
        s.update(text.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(s.sign(), 11);
    }

    /** Deck.benchVerify. */
    public static boolean verify(String text, String sig) throws Exception {
        ensure();
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        Certificate cert = ks.getCertificate(ALIAS);
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initVerify(cert.getPublicKey());
        s.update(text.getBytes(StandardCharsets.UTF_8));
        return s.verify(Base64.decode(sig, 11));
    }
}
