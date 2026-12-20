// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.crypto;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import javax.security.auth.Destroyable;

/**
 * One-shot SPAKE2 exchange backed by BoringSSL (native {@code libmeridian_spake2.so}).
 * API mirrors what libadb's PairingAuthCtx expects.
 */
public final class Spake2Context implements Destroyable {
    static {
        System.loadLibrary("meridian_spake2");
    }

    private long handle;

    public Spake2Context(@NonNull Spake2Role role, @NonNull byte[] myName, @NonNull byte[] theirName) {
        handle = nativeNew(role == Spake2Role.Alice ? 0 : 1, myName, theirName);
        if (handle == 0) throw new IllegalStateException("SPAKE2_CTX_new failed");
    }

    @NonNull
    public synchronized byte[] generateMessage(@NonNull byte[] password) {
        ensureAlive();
        byte[] msg = nativeGenerateMessage(handle, password);
        if (msg == null) throw new IllegalStateException("SPAKE2_generate_msg failed");
        return msg;
    }

    /** Returns the shared key, or {@code null} if the peer's message is invalid. */
    @Nullable
    public synchronized byte[] processMessage(@NonNull byte[] theirMessage) {
        ensureAlive();
        return nativeProcessMessage(handle, theirMessage);
    }

    @Override
    public synchronized boolean isDestroyed() {
        return handle == 0;
    }

    @Override
    public synchronized void destroy() {
        if (handle != 0) {
            nativeFree(handle);
            handle = 0;
        }
    }

    private void ensureAlive() {
        if (handle == 0) throw new IllegalStateException("SPAKE2 context destroyed");
    }

    private static native long nativeNew(int role, byte[] myName, byte[] theirName);
    private static native byte[] nativeGenerateMessage(long handle, byte[] password);
    private static native byte[] nativeProcessMessage(long handle, byte[] theirMsg);
    private static native void nativeFree(long handle);
}
