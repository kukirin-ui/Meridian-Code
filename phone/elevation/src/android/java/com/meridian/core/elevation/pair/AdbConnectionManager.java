// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.pair;

import android.content.Context;
import android.os.Build;

import androidx.annotation.NonNull;

import com.meridian.core.elevation.store.AdbKeyStore;

import java.security.PrivateKey;
import java.security.cert.Certificate;
import java.util.concurrent.TimeUnit;

import io.github.muntashirakon.adb.AbsAdbConnectionManager;

/**
 * Concrete AbsAdbConnectionManager that stores the ADB identity in
 * {@link AdbKeyStore} (Android Keystore–wrapped).
 */
public final class AdbConnectionManager extends AbsAdbConnectionManager {
    private final AdbKeyStore keyStore;
    private final String deviceName;

    public AdbConnectionManager(@NonNull Context context, @NonNull AdbKeyStore keyStore) throws Exception {
        this.keyStore = keyStore;
        this.deviceName = "Meridian Core";
        keyStore.ensure();
        setApi(Build.VERSION.SDK_INT);
        setHostAddress("127.0.0.1");
        setTimeout(15, TimeUnit.SECONDS);
        setThrowOnUnauthorised(true);
    }

    @NonNull @Override protected PrivateKey getPrivateKey() { return keyStore.privateKey(); }
    @NonNull @Override protected Certificate getCertificate() { return keyStore.certificate(); }
    @NonNull @Override protected String getDeviceName() { return deviceName; }
}
