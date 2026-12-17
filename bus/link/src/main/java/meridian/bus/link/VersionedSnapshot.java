package meridian.bus.link;

/** Version-gated one-shot cache for a large immutable snapshot extracted from shared memory. */
public final class VersionedSnapshot {
    private int expectedVersion = -1;
    private int loadedVersion = -1;
    private boolean loading;
    private String value;

    public synchronized boolean beginVersion(int version) {
        if (version < 0 || version == expectedVersion) return false;
        expectedVersion = version;
        loadedVersion = -1;
        loading = false;
        value = null;
        return true;
    }

    public synchronized boolean beginLoad(int version) {
        if (version < 0 || version != expectedVersion || loading || loadedVersion == version) return false;
        loading = true;
        return true;
    }

    /** A stale worker cannot overwrite or clear a newer version's loading state. */
    public synchronized boolean complete(int version, String snapshot) {
        if (version != expectedVersion || !loading) return false;
        loading = false;
        if (snapshot == null || snapshot.length() == 0) return false;
        value = snapshot;
        loadedVersion = version;
        return true;
    }

    public synchronized void fail(int version) {
        if (version == expectedVersion) loading = false;
    }

    /** Returns and consumes the snapshot once, only for the current version. */
    public synchronized String take(int version) {
        if (version != expectedVersion || loadedVersion != version || value == null) return null;
        String result = value;
        value = null;
        loadedVersion = -1;
        return result;
    }

    public synchronized int expectedVersion() { return expectedVersion; }
    public synchronized boolean isExpected(int version) { return version >= 0 && version == expectedVersion; }
    public synchronized boolean isLoading() { return loading; }
    public synchronized int loadedVersion() { return loadedVersion; }

    public synchronized void invalidate() {
        expectedVersion = -1;
        loadedVersion = -1;
        loading = false;
        value = null;
    }
}
