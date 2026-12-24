package meridian.update.release;

import java.io.Closeable;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Writes an APK stream into an install session and commits it, guaranteeing all streams are closed
 * (even when one close fails) and any uncommitted session is abandoned and closed.
 */
public final class InstallSessionWriter {
    private InstallSessionWriter() {}

    public interface SessionHandle {
        OutputStream openWrite(String name, long sizeBytes) throws Exception;
        void fsync(OutputStream out) throws Exception;
        void commit() throws Exception;
        void abandon();
        void close();
    }

    public interface SessionFactory {
        int createSession() throws Exception;
        SessionHandle openSession(int sessionId) throws Exception;
        void abandonSession(int sessionId);
    }

    public static void writeAndCommit(InputStream source, long sizeBytes, SessionFactory factory) throws Exception {
        int sid = -1;
        SessionHandle session = null;
        OutputStream out = null;
        boolean committed = false;
        Throwable primary = null;
        try {
            sid = factory.createSession();
            session = factory.openSession(sid);
            out = session.openWrite("base.apk", sizeBytes);
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = source.read(buf)) > 0) out.write(buf, 0, n);
            session.fsync(out);
            OutputStream toCloseOut = out;
            out = null;
            closeQuietly(toCloseOut);
            InputStream toCloseIn = source;
            source = null;
            closeQuietly(toCloseIn);
            session.commit();
            committed = true;
        } catch (Throwable t) {
            primary = t;
        } finally {
            primary = closeSafely(out, primary);
            primary = closeSafely(source, primary);
            if (!committed) {
                if (session != null) {
                    try { session.abandon(); } catch (Throwable ignored) {}
                }
                if (sid >= 0) {
                    try { factory.abandonSession(sid); } catch (Throwable ignored) {}
                }
            }
            if (session != null) {
                try { session.close(); } catch (Throwable ignored) {}
            }
        }
        if (primary != null) {
            if (primary instanceof Exception) throw (Exception) primary;
            if (primary instanceof Error) throw (Error) primary;
            throw new RuntimeException(primary);
        }
    }

    private static void closeQuietly(Closeable c) throws Exception {
        if (c != null) c.close();
    }

    private static Throwable closeSafely(Closeable c, Throwable primary) {
        if (c == null) return primary;
        try {
            c.close();
        } catch (Throwable t) {
            if (primary == null) return t;
            primary.addSuppressed(t);
        }
        return primary;
    }
}
