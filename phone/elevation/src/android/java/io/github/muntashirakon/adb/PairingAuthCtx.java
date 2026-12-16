// SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
// Used by Meridian under Apache-2.0. Modified: SPAKE2 is provided by Meridian's
// BoringSSL JNI binding (com.meridian.core.elevation.crypto) instead of spake2-java.

package io.github.muntashirakon.adb;

import android.os.Build;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;
import androidx.annotation.VisibleForTesting;

import org.bouncycastle.crypto.InvalidCipherTextException;
import org.bouncycastle.crypto.digests.SHA256Digest;
import org.bouncycastle.crypto.engines.AESEngine;
import org.bouncycastle.crypto.generators.HKDFBytesGenerator;
import org.bouncycastle.crypto.modes.GCMBlockCipher;
import org.bouncycastle.crypto.modes.GCMModeCipher;
import org.bouncycastle.crypto.params.AEADParameters;
import org.bouncycastle.crypto.params.HKDFParameters;
import org.bouncycastle.crypto.params.KeyParameter;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;

import javax.security.auth.Destroyable;

import com.meridian.core.elevation.crypto.Spake2Context;
import com.meridian.core.elevation.crypto.Spake2Role;

@RequiresApi(Build.VERSION_CODES.GINGERBREAD)
class PairingAuthCtx implements Destroyable {
    // The following values are taken from the following source and are subjected to change
    // https://github.com/aosp-mirror/platform_system_core/blob/android-11.0.0_r1/adb/pairing_auth/pairing_auth.cpp
    private static final byte[] CLIENT_NAME = StringCompat.getBytes("adb pair client\u0000", "UTF-8");
    private static final byte[] SERVER_NAME = StringCompat.getBytes("adb pair server\u0000", "UTF-8");

    // The following values are taken from the following source and are subjected to change
    // https://github.com/aosp-mirror/platform_system_core/blob/android-11.0.0_r1/adb/pairing_auth/aes_128_gcm.cpp
    private static final byte[] INFO = StringCompat.getBytes("adb pairing_auth aes-128-gcm key", "UTF-8");
    private static final int HKDF_KEY_LENGTH = 128 / 8;
    public static final int GCM_IV_LENGTH = 12; // in bytes

    private final byte[] mMsg;
    private final Spake2Context mSpake2Ctx;
    private final byte[] mSecretKey = new byte[HKDF_KEY_LENGTH];
    private long mDecIv = 0;
    private long mEncIv = 0;
    private boolean mIsDestroyed = false;

    @Nullable
    public static PairingAuthCtx createAlice(byte[] password) {
        Spake2Context context = new Spake2Context(Spake2Role.Alice, CLIENT_NAME, SERVER_NAME);
        boolean transferred = false;
        try {
            PairingAuthCtx result = new PairingAuthCtx(context, password);
            transferred = true;
            return result;
        } catch (IllegalArgumentException | IllegalStateException e) {
            return null;
        } finally {
            if (!transferred) context.destroy();
        }
    }

    @VisibleForTesting
    @Nullable
    public static PairingAuthCtx createBob(byte[] password) {
        Spake2Context context = new Spake2Context(Spake2Role.Bob, SERVER_NAME, CLIENT_NAME);
        boolean transferred = false;
        try {
            PairingAuthCtx result = new PairingAuthCtx(context, password);
            transferred = true;
            return result;
        } catch (IllegalArgumentException | IllegalStateException e) {
            return null;
        } finally {
            if (!transferred) context.destroy();
        }
    }

    private PairingAuthCtx(Spake2Context spake25519, byte[] password)
            throws IllegalArgumentException, IllegalStateException {
        mSpake2Ctx = spake25519;
        mMsg = mSpake2Ctx.generateMessage(password);
    }

    public synchronized byte[] getMsg() {
        if (mIsDestroyed) throw new IllegalStateException("Pairing auth context destroyed");
        return mMsg.clone();
    }

    public synchronized boolean initCipher(byte[] theirMsg) throws IllegalArgumentException, IllegalStateException {
        if (mIsDestroyed) return false;
        byte[] keyMaterial = mSpake2Ctx.processMessage(theirMsg);
        if (keyMaterial == null) return false;
        try {
            HKDFBytesGenerator hkdf = new HKDFBytesGenerator(new SHA256Digest());
            hkdf.init(new HKDFParameters(keyMaterial, null, INFO));
            hkdf.generateBytes(mSecretKey, 0, mSecretKey.length);
            return true;
        } finally {
            Arrays.fill(keyMaterial, (byte) 0);
        }
    }

    @Nullable
    public synchronized byte[] encrypt(@NonNull byte[] in) {
        return encryptDecrypt(true, in, ByteBuffer.allocate(GCM_IV_LENGTH)
                .order(ByteOrder.LITTLE_ENDIAN).putLong(mEncIv++).array());
    }

    @Nullable
    public synchronized byte[] decrypt(@NonNull byte[] in) {
        return encryptDecrypt(false, in, ByteBuffer.allocate(GCM_IV_LENGTH)
                .order(ByteOrder.LITTLE_ENDIAN).putLong(mDecIv++).array());
    }

    @Override
    public synchronized boolean isDestroyed() {
        return mIsDestroyed;
    }

    @Override
    public synchronized void destroy() {
        if (mIsDestroyed) return;
        mIsDestroyed = true;
        Arrays.fill(mSecretKey, (byte) 0);
        Arrays.fill(mMsg, (byte) 0);
        mSpake2Ctx.destroy();
    }

    @Nullable
    private byte[] encryptDecrypt(boolean forEncryption, @NonNull byte[] in, @NonNull byte[] iv) {
        if (mIsDestroyed) return null;
        AEADParameters spec = new AEADParameters(new KeyParameter(mSecretKey), mSecretKey.length * 8, iv);
        GCMModeCipher cipher = GCMBlockCipher.newInstance(AESEngine.newInstance());
        cipher.init(forEncryption, spec);
        byte[] out = new byte[cipher.getOutputSize(in.length)];
        try {
            int newOffset = cipher.processBytes(in, 0, in.length, out, 0);
            cipher.doFinal(out, newOffset);
            return out;
        } catch (InvalidCipherTextException e) {
            Arrays.fill(out, (byte) 0);
            return null;
        } catch (RuntimeException e) {
            Arrays.fill(out, (byte) 0);
            throw e;
        }
    }
}
