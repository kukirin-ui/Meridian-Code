// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.pair;

/**
 * Small JVM-testable terminal-state gate for one ADB pairing attempt.
 * Cancellation and success/failure are serialized so a cancelled session
 * can never publish a later success callback.
 */
final class PairingOutcome {
    private boolean cancelled;
    private boolean terminal;
    private boolean paired;

    synchronized boolean cancel() {
        if (terminal || cancelled) return false;
        cancelled = true;
        return true;
    }

    synchronized boolean fail() {
        if (cancelled || terminal) return false;
        terminal = true;
        return true;
    }

    synchronized boolean succeed() {
        if (cancelled || terminal) return false;
        terminal = true;
        paired = true;
        return true;
    }

    synchronized boolean isCancelled() { return cancelled; }
    synchronized boolean isPaired() { return paired; }
}
