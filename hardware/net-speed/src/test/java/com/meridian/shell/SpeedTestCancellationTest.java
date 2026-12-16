package com.meridian.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import org.junit.Test;

public final class SpeedTestCancellationTest {
    private static final class FakeConnection extends HttpURLConnection {
        boolean disconnected;
        FakeConnection() throws Exception { super(new URL("https://example.invalid/")); }
        @Override public void disconnect() { disconnected = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public void connect() throws IOException { }
    }

    @Test public void cancelDisconnectsTheTrackedConnection() throws Exception {
        SpeedTestCancellation token = new SpeedTestCancellation();
        FakeConnection connection = new FakeConnection();
        token.track(connection);
        token.cancel();
        assertTrue(token.isCancelled());
        assertTrue(connection.disconnected);
    }

    @Test public void trackingAfterCancellationDisconnectsImmediately() throws Exception {
        SpeedTestCancellation token = new SpeedTestCancellation();
        token.cancel();
        FakeConnection connection = new FakeConnection();
        try {
            token.track(connection);
            fail("expected cancellation");
        } catch (InterruptedException expected) {
            assertTrue(connection.disconnected);
        }
    }

    @Test public void clearPreventsCancellationFromTouchingACompletedConnection() throws Exception {
        SpeedTestCancellation token = new SpeedTestCancellation();
        FakeConnection connection = new FakeConnection();
        token.track(connection);
        token.clear(connection);
        token.cancel();
        assertFalse(connection.disconnected);
    }
    @Test public void rejectsASecondConnectionWithoutReplacingTheFirst() throws Exception {
        SpeedTestCancellation token = new SpeedTestCancellation();
        FakeConnection first = new FakeConnection();
        FakeConnection second = new FakeConnection();
        token.track(first);
        try {
            token.track(second);
            fail("expected one-connection limit");
        } catch (IllegalStateException expected) {
            assertFalse(first.disconnected);
            assertTrue(second.disconnected);
        }
        token.cancel();
        assertTrue(first.disconnected);
    }

}
