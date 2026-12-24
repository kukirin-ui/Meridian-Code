package meridian.update.release;

import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.Test;

public class InstallSessionWriterTest {
    @Test public void writeFailureClosesStreamsAndAbandonsSession() {
        AtomicBoolean inClosed = new AtomicBoolean();
        AtomicBoolean outClosed = new AtomicBoolean();
        AtomicBoolean sessionClosed = new AtomicBoolean();
        AtomicBoolean sessionAbandoned = new AtomicBoolean();
        AtomicBoolean factoryAbandoned = new AtomicBoolean();

        InputStream src = new ByteArrayInputStream(new byte[1024]) {
            @Override public void close() throws IOException { inClosed.set(true); super.close(); }
        };

        InstallSessionWriter.SessionHandle handle = new InstallSessionWriter.SessionHandle() {
            @Override public OutputStream openWrite(String name, long sizeBytes) {
                return new OutputStream() {
                    @Override public void write(int b) throws IOException { throw new IOException("disk full"); }
                    @Override public void write(byte[] b, int off, int len) throws IOException { throw new IOException("disk full"); }
                    @Override public void close() { outClosed.set(true); }
                };
            }
            @Override public void fsync(OutputStream out) {}
            @Override public void commit() {}
            @Override public void abandon() { sessionAbandoned.set(true); }
            @Override public void close() { sessionClosed.set(true); }
        };

        InstallSessionWriter.SessionFactory factory = new InstallSessionWriter.SessionFactory() {
            @Override public int createSession() { return 42; }
            @Override public InstallSessionWriter.SessionHandle openSession(int sid) { return handle; }
            @Override public void abandonSession(int sid) { factoryAbandoned.set(true); }
        };

        try {
            InstallSessionWriter.writeAndCommit(src, 1024, factory);
            fail("expected IOException");
        } catch (Exception expected) {
            assertTrue(expected.getMessage().contains("disk full"));
        }

        assertTrue("input stream must be closed", inClosed.get());
        assertTrue("output stream must be closed", outClosed.get());
        assertTrue("session must be closed", sessionClosed.get());
        assertTrue("session must be abandoned", sessionAbandoned.get() || factoryAbandoned.get());
    }

    @Test public void openSessionFailureAbandonsCreatedSessionId() {
        AtomicBoolean factoryAbandoned = new AtomicBoolean();
        InputStream src = new ByteArrayInputStream(new byte[16]);
        InstallSessionWriter.SessionFactory factory = new InstallSessionWriter.SessionFactory() {
            @Override public int createSession() { return 99; }
            @Override public InstallSessionWriter.SessionHandle openSession(int sid) throws Exception { throw new IOException("open failed"); }
            @Override public void abandonSession(int sid) { if (sid == 99) factoryAbandoned.set(true); }
        };
        try {
            InstallSessionWriter.writeAndCommit(src, 16, factory);
            fail("expected IOException");
        } catch (Exception expected) {
            assertTrue(expected.getMessage().contains("open failed"));
        }
        assertTrue("session id must be abandoned when openSession throws", factoryAbandoned.get());
    }
}
