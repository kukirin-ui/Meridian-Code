package meridian.fetch.page;

import java.io.Closeable;
import java.io.IOException;
import java.net.HttpURLConnection;

/**
 * Caller-owned cancellation token for one fetch operation.
 * Registering after cancellation immediately closes the resource; cancel() closes
 * resources synchronously so blocked connect/read operations are released.
 */
public final class FetchCancellation {
    private HttpURLConnection connection;
    private Closeable stream;
    private boolean cancelled;

    public synchronized boolean isCancelled() { return cancelled; }

    public synchronized boolean attach(HttpURLConnection value) {
        if (cancelled) {
            value.disconnect();
            return false;
        }
        connection = value;
        return true;
    }

    public synchronized boolean attach(Closeable value) {
        if (cancelled) {
            closeQuietly(value);
            return false;
        }
        stream = value;
        return true;
    }

    public synchronized void detach(Closeable value) {
        if (stream == value) stream = null;
    }

    public synchronized void detach(HttpURLConnection value) {
        if (connection == value) connection = null;
    }

    public void cancel() {
        HttpURLConnection c;
        Closeable s;
        synchronized (this) {
            if (cancelled) return;
            cancelled = true;
            c = connection;
            s = stream;
            connection = null;
            stream = null;
        }
        if (s != null) closeQuietly(s);
        if (c != null) c.disconnect();
    }

    private static void closeQuietly(Closeable value) {
        try { value.close(); } catch (IOException ignored) { }
    }
}
