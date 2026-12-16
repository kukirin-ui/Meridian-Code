package meridian.core.work;

/**
 * Keeps the latest non-null completion callback for a shared background lease.
 * A later lease owner replaces an earlier callback; a caller without one must
 * not erase the callback registered by the service that owns the lease.
 */
public final class IdleCallback {
    private Runnable callback;

    public synchronized void set(Runnable next) {
        if (next != null) callback = next;
    }

    /** Takes the callback once, when the shared lease actually becomes idle. */
    public synchronized Runnable take() {
        Runnable result = callback;
        callback = null;
        return result;
    }
}
