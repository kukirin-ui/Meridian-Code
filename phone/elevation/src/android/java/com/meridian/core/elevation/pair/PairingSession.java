// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.elevation.pair;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.MainThread;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.WorkerThread;

import java.net.InetAddress;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import io.github.muntashirakon.adb.android.AdbMdns;

/**
 * Discovers {@code _adb-tls-pairing._tcp} via NsdManager and pairs with the
 * six-digit code the user typed. No IP/port typing required.
 */
public final class PairingSession {
    public interface Callback {
        void onDiscovered(@NonNull String host, int port);
        void onPaired();
        void onFailed(@NonNull String reason);
    }

    private final Context app;
    private final AdbConnectionManager manager;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    @Nullable private AdbMdns mdns;

    public PairingSession(@NonNull Context context, @NonNull AdbConnectionManager manager) {
        this.app = context.getApplicationContext();
        this.manager = manager;
    }

    /** Discover pairing endpoint then pair with the six-digit code. */
    public void pairWithCode(@NonNull String code, long timeoutMs, @NonNull Callback cb) {
        if (code == null || !code.matches("\\d{6}")) {
            cb.onFailed("code must be 6 digits");
            return;
        }
        io.execute(() -> {
            try {
                InetAddress host; int port;
                AtomicReference<InetAddress> hostRef = new AtomicReference<>();
                AtomicInteger portRef = new AtomicInteger(-1);
                CountDownLatch latch = new CountDownLatch(1);
                AdbMdns discovery = new AdbMdns(app, AdbMdns.SERVICE_TYPE_TLS_PAIRING, (h, p) -> {
                    if (h != null && p > 0) {
                        hostRef.set(h);
                        portRef.set(p);
                        latch.countDown();
                    }
                });
                this.mdns = discovery;
                discovery.start();
                boolean found = latch.await(timeoutMs, TimeUnit.MILLISECONDS);
                discovery.stop();
                this.mdns = null;
                if (!found) {
                    cb.onFailed("pairing service not found — open Wireless debugging → Pair with code");
                    return;
                }
                host = hostRef.get();
                port = portRef.get();
                String hostStr = host.getHostAddress();
                cb.onDiscovered(hostStr, port);
                manager.pair(hostStr, port, code);
                cb.onPaired();
            } catch (Exception e) {
                cb.onFailed(String.valueOf(e.getMessage()));
            }
        });
    }

    public void cancel() {
        AdbMdns m = mdns;
        if (m != null) m.stop();
        io.shutdownNow();
    }
}
