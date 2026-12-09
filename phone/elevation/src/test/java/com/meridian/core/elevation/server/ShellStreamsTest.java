package com.meridian.core.elevation.server;

import org.junit.Test;

import java.io.IOException;

/** JVM check: a finished shell is not a dropped wireless-debugging session. */
public final class ShellStreamsTest {
    @Test
    public void finishedShellIsNotDroppedSession() {
        if (!ShellStreams.commandFinished(new IOException("Stream closed."))) {
            throw new AssertionError("finished shell");
        }
        if (ShellStreams.commandFinished(new IOException("Stream closed"))) {
            throw new AssertionError("dead socket");
        }
        if (ShellStreams.commandFinished(new IOException("Not connected to ADB."))) {
            throw new AssertionError("other io");
        }
        if (ShellStreams.commandFinished(null)) {
            throw new AssertionError("null");
        }
    }
}
