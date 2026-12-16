package com.meridian.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public final class ShellProcessCancellationTest {
    private static final class FakeProcess extends Process {
        boolean destroyed;
        @Override public OutputStream getOutputStream() { return new ByteArrayOutputStream(); }
        @Override public InputStream getInputStream() { return new ByteArrayInputStream(new byte[0]); }
        @Override public InputStream getErrorStream() { return new ByteArrayInputStream(new byte[0]); }
        @Override public int waitFor() { return 0; }
        @Override public boolean waitFor(long timeout, TimeUnit unit) { return true; }
        @Override public int exitValue() { return 0; }
        @Override public void destroy() { destroyed = true; }
        @Override public boolean isAlive() { return !destroyed; }
    }

    @Test public void cancellationDestroysTheOwnedProcess() throws Exception {
        ShellProcessCancellation token = new ShellProcessCancellation();
        FakeProcess process = new FakeProcess();
        token.track(process);
        token.cancel();
        assertTrue(token.isCancelled());
        assertTrue(process.destroyed);
    }

    @Test public void trackingAfterCancellationDestroysImmediately() throws Exception {
        ShellProcessCancellation token = new ShellProcessCancellation();
        token.cancel();
        FakeProcess process = new FakeProcess();
        try {
            token.track(process);
            fail("expected cancellation");
        } catch (InterruptedException expected) {
            assertTrue(process.destroyed);
        }
    }

    @Test public void oneTokenCannotLoseAnEarlierProcess() throws Exception {
        ShellProcessCancellation token = new ShellProcessCancellation();
        FakeProcess first = new FakeProcess();
        FakeProcess second = new FakeProcess();
        token.track(first);
        try {
            token.track(second);
            fail("expected one-process limit");
        } catch (IllegalStateException expected) {
            assertFalse(first.destroyed);
            assertTrue(second.destroyed);
        }
        token.cancel();
        assertTrue(first.destroyed);
    }

    @Test public void clearingACompletedProcessKeepsItAlive() throws Exception {
        ShellProcessCancellation token = new ShellProcessCancellation();
        FakeProcess process = new FakeProcess();
        token.track(process);
        token.clear(process);
        token.cancel();
        assertFalse(process.destroyed);
    }
}
