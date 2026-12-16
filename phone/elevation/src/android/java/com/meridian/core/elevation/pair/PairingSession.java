// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.elevation.pair;

import android.content.Context;
import android.net.wifi.WifiManager;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.net.InetAddress;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import io.github.muntashirakon.adb.android.AdbMdns;

/**
 * One-shot discovery and ADB pairing operation. Owns only its discovery
 * listener, multicast lock and active pairing socket; the manager remains the
 * shared owner of the saved ADB identity.
 */
public final class PairingSession {
    public interface Callback {
        void onDiscovered(@NonNull String host, int port);
        void onPaired();
        void onFailed(@NonNull String reason);
    }

    private final Context app;
    private final AdbConnectionManager manager;
    private final long pairingEpoch;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Object lifecycleLock = new Object();
    private final AtomicBoolean terminal = new AtomicBoolean(false);
    @Nullable private volatile AdbMdns mdns;
    private volatile boolean cancelled;
    private boolean started;

    public PairingSession(@NonNull Context context, @NonNull AdbConnectionManager manager) {
        this.app = context.getApplicationContext();
        this.manager = manager;
        this.pairingEpoch = manager.pairingEpoch();
    }

    /** Discover the pairing endpoint and pair with the six-digit code. This session may be started once. */
    public void pairWithCode(@NonNull String code, long timeoutMs, @NonNull Callback cb) {
        if (cancelled) return;
        if (code == null || !code.matches("\\d{6}")) {
            fail(cb, "code must be 6 digits");
            io.shutdown();
            return;
        }
        boolean duplicate;
        synchronized (lifecycleLock) {
            if (cancelled) return;
            duplicate = started;
            if (!duplicate) started = true;
        }
        if (duplicate) return;
        try {
            io.execute(() -> {
            WifiManager.MulticastLock multicastLock = null;
            AdbMdns discovery = null;
            try {
                if (cancelled) return;
                WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    multicastLock = wifi.createMulticastLock("MeridianAdbPairing");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }

                AtomicReference<InetAddress> hostRef = new AtomicReference<>();
                AtomicInteger portRef = new AtomicInteger(-1);
                AtomicReference<String> discoveryFailure = new AtomicReference<>();
                CountDownLatch latch = new CountDownLatch(1);
                discovery = new AdbMdns(app, AdbMdns.SERVICE_TYPE_TLS_PAIRING, new AdbMdns.OnAdbDaemonDiscoveredListener() {
                    @Override public void onPortChanged(@Nullable InetAddress host, int port) {
                        if (host != null && port > 0) {
                            hostRef.set(host);
                            portRef.set(port);
                            latch.countDown();
                        }
                    }
                    @Override public void onDiscoveryFailed(int errorCode) {
                        discoveryFailure.set("Android NSD error " + errorCode);
                        latch.countDown();
                    }
                });
                synchronized (lifecycleLock) {
                    if (cancelled) return;
                    mdns = discovery;
                    discovery.start();
                }

                boolean found = latch.await(Math.max(1L, timeoutMs), TimeUnit.MILLISECONDS);
                if (cancelled) return;
                String failed = discoveryFailure.get();
                if (failed != null) {
                    fail(cb, "pairing discovery failed: " + failed);
                    return;
                }
                if (!found || hostRef.get() == null || portRef.get() <= 0) {
                    fail(cb, "pairing service not found — open Wireless debugging → Pair with code");
                    return;
                }

                String host = hostRef.get().getHostAddress();
                int port = portRef.get();
                if (cancelled) return;
                cb.onDiscovered(host, port);
                if (cancelled) return;
                manager.pair(host, port, code, pairingEpoch);
                if (cancelled) return;
                succeed(cb);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                if (!cancelled) fail(cb, "pairing interrupted");
            } catch (Exception e) {
                if (!cancelled) fail(cb, e.getClass().getSimpleName() + ": " + String.valueOf(e.getMessage()));
            } finally {
                try {
                    if (discovery != null) {
                        synchronized (lifecycleLock) {
                            if (mdns == discovery) mdns = null;
                        }
                        discovery.stop();
                    }
                } catch (RuntimeException ignored) { }
                finally {
                    try {
                        if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
                    } catch (RuntimeException ignored) { }
                    io.shutdown();
                }
            }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            if (!cancelled) fail(cb, "pairing session is no longer available");
        }
    }

    /** Cancel discovery and close the active pairing socket, if one exists. Safe to call more than once. */
    public void cancel() {
        AdbMdns discovery;
        synchronized (lifecycleLock) {
            if (cancelled || terminal.get()) return;
            cancelled = true;
            discovery = mdns;
            mdns = null;
        }
        try { if (discovery != null) discovery.stop(); } catch (RuntimeException ignored) { }
        try { manager.cancelPairing(); } catch (RuntimeException ignored) { }
        io.shutdownNow();
    }

    private void fail(@NonNull Callback cb, @NonNull String reason) {
        synchronized (lifecycleLock) {
            if (cancelled || !terminal.compareAndSet(false, true)) return;
        }
        cb.onFailed(reason);
    }

    private void succeed(@NonNull Callback cb) {
        synchronized (lifecycleLock) {
            if (cancelled || !terminal.compareAndSet(false, true)) return;
        }
        cb.onPaired();
    }
}
