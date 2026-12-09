// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.elevation.store;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import androidx.annotation.NonNull;

import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.X509v3CertificateBuilder;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;
import java.util.Date;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Holds the app's ADB identity (RSA-2048 key + self-signed cert that adbd trusts after
 * pairing). The key material is encrypted at rest with an AES-256-GCM key that never
 * leaves Android Keystore, and lives in no-backup storage so it is not copied off-device.
 */
public final class AdbKeyStore {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String WRAP_ALIAS = "meridian.core.elevation.adbkey";
    private static final String DIR = "elevation";
    private static final String KEY_FILE = "adbkey.enc";
    private static final String CERT_FILE = "adbkey.crt.enc";
    private static final int IV_LEN = 12;
    private static final int TAG_BITS = 128;

    private final File dir;
    private PrivateKey privateKey;
    private Certificate certificate;

    public AdbKeyStore(@NonNull Context context) {
        dir = new File(context.getNoBackupFilesDir(), DIR);
    }

    /** Loads the identity, creating it on first use. */
    public synchronized void ensure() throws GeneralSecurityException, IOException {
        if (privateKey != null) return;
        File keyFile = new File(dir, KEY_FILE);
        File certFile = new File(dir, CERT_FILE);
        if (keyFile.isFile() && certFile.isFile()) {
            try {
                byte[] pkcs8 = decrypt(Files.readAllBytes(keyFile.toPath()));
                byte[] der = decrypt(Files.readAllBytes(certFile.toPath()));
                privateKey = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
                certificate = CertificateFactory.getInstance("X.509")
                        .generateCertificate(new ByteArrayInputStream(der));
                Arrays.fill(pkcs8, (byte) 0);
                return;
            } catch (GeneralSecurityException e) {
                // Keystore key was lost (e.g. lock-screen reset): fall through and re-create.
                // The user will have to pair again, which is the honest outcome.
            }
        }
        createIdentity(keyFile, certFile);
    }

    @NonNull public synchronized PrivateKey privateKey() { return privateKey; }

    @NonNull public synchronized Certificate certificate() { return certificate; }

    /** Deletes the identity. adbd will treat the next connection as a new, unpaired device. */
    public synchronized void forget() throws GeneralSecurityException, IOException {
        privateKey = null;
        certificate = null;
        Files.deleteIfExists(new File(dir, KEY_FILE).toPath());
        Files.deleteIfExists(new File(dir, CERT_FILE).toPath());
        KeyStore ks = KeyStore.getInstance(KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(WRAP_ALIAS)) ks.deleteEntry(WRAP_ALIAS);
    }

    private void createIdentity(File keyFile, File certFile) throws GeneralSecurityException, IOException {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048, new SecureRandom());
        KeyPair pair = gen.generateKeyPair();
        X500Name subject = new X500Name("CN=Meridian Core");
        long now = System.currentTimeMillis();
        X509v3CertificateBuilder builder = new JcaX509v3CertificateBuilder(subject,
                BigInteger.valueOf(now), new Date(now - 86_400_000L),
                new Date(now + 30L * 365 * 86_400_000L), subject, pair.getPublic());
        try {
            ContentSigner signer = new JcaContentSignerBuilder("SHA256withRSA").build(pair.getPrivate());
            certificate = new JcaX509CertificateConverter().getCertificate(builder.build(signer));
        } catch (org.bouncycastle.operator.OperatorCreationException e) {
            throw new GeneralSecurityException(e);
        }
        privateKey = pair.getPrivate();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cannot create " + dir);
        writeAtomic(keyFile, encrypt(privateKey.getEncoded()));
        writeAtomic(certFile, encrypt(certificate.getEncoded()));
    }

    private SecretKey wrapKey() throws GeneralSecurityException, IOException {
        KeyStore ks = KeyStore.getInstance(KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(WRAP_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(WRAP_ALIAS, null)).getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        kg.init(new KeyGenParameterSpec.Builder(WRAP_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    private byte[] encrypt(byte[] plain) throws GeneralSecurityException, IOException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, wrapKey());
        byte[] iv = c.getIV();
        byte[] ct = c.doFinal(plain);
        return ByteBuffer.allocate(iv.length + ct.length).put(iv).put(ct).array();
    }

    private byte[] decrypt(byte[] blob) throws GeneralSecurityException, IOException {
        if (blob.length <= IV_LEN) throw new GeneralSecurityException("truncated blob");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, wrapKey(), new GCMParameterSpec(TAG_BITS, blob, 0, IV_LEN));
        return c.doFinal(blob, IV_LEN, blob.length - IV_LEN);
    }

    private static void writeAtomic(File target, byte[] data) throws IOException {
        File tmp = new File(target.getParentFile(), target.getName() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(data);
            out.getFD().sync();
        }
        if (!tmp.renameTo(target)) throw new IOException("rename failed for " + target);
    }
}
