package meridian.update.release;

import java.io.File;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Thread-safe in-flight guard preventing concurrent downloads of the same target file or batch. */
public final class DownloadGate {
    private final Set<String> active = ConcurrentHashMap.newKeySet();

    public boolean tryAcquire(String key) {
        return key != null && active.add(key);
    }

    public void release(String key) {
        if (key != null) active.remove(key);
    }

    public boolean isActive(String key) {
        return key != null && active.contains(key);
    }

    public static String keyFor(File file) {
        if (file == null) return "";
        try { return file.getCanonicalPath(); } catch (Exception e) { return file.getAbsolutePath(); }
    }
}
