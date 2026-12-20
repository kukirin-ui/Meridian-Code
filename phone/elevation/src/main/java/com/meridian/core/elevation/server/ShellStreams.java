// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.server;

/**
 * ADB shell streams report a finished command and a dead socket with almost
 * the same words. Only the finished-command form ends with a period.
 */
public final class ShellStreams {
    private ShellStreams() {}

    /** The shell command finished and the peer closed that stream. */
    public static boolean commandFinished(Throwable error) {
        if (error == null) return false;
        return "Stream closed.".equals(error.getMessage());
    }
}
