package meridian.hardware.system;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * The page's sysRead: only /proc/meminfo and files under /sys/, no "..", at most 8 KB, "" on any error; the rules are
 * checked again on the real path, so a link under /sys/ that points outside is refused. Moved unchanged from the old
 * shared Sys.read (clean-meridian shared/java/port; Chat's SysRead.read called it); its Android readings (battery
 * temperature, the keyboard) are in src/android.
 */
public final class SysFiles {
    private SysFiles() { }

    static final String MEMINFO = "/proc/meminfo";
    static final String SYS = "/sys/";
    static final int MAX = 8192;

    public static String read(String path) {
        return read(path, MEMINFO, SYS);
    }

    /** The rules with the allowed file and folder as parameters, so tests/sysreadtest.sh can use a temporary folder. */
    static String read(String path, String meminfo, String sysRoot) {
        if (path == null || path.contains("..")) return "";
        if (!allowed(path, meminfo, sysRoot)) return "";
        try {
            Path real = Paths.get(path).toRealPath();
            if (!allowed(real.toString(), meminfo, sysRoot)) return "";
            byte[] b = new byte[MAX];
            int n = 0;
            InputStream in = Files.newInputStream(real);
            try {
                int r;
                while (n < MAX && (r = in.read(b, n, MAX - n)) > 0) n += r;
            } finally {
                in.close();
            }
            return new String(b, 0, n);
        } catch (Throwable t) {
            return "";
        }
    }

    private static boolean allowed(String p, String meminfo, String sysRoot) {
        return p.equals(meminfo) || p.startsWith(sysRoot);
    }

}
