package meridian.kernel.testtools;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * The programs a test runs. Linux keeps them in /usr/bin, Termux in /data/data/com.termux/files/usr/bin: a test that looked
 * only in /usr/bin was skipped on the phone, the one machine it is written for. PATH says where they are on both.
 */
public final class Programs {
    private Programs() { }

    /** every one of these is on PATH and can be run */
    public static boolean has(String... names) { for (String n : names) if (find(n) == null) return false; return true; }

    /** where the program is, or null */
    public static File find(String name) { return find(name, System.getenv("PATH")); }

    static File find(String name, String path) {
        for (String d : (path == null ? "" : path).split(File.pathSeparator)) {
            File f = new File(d, name);
            if (!d.isEmpty() && f.isFile() && f.canExecute()) return f;
        }
        return null;
    }

    /** Termux's own commands that act on the phone itself; a test must not run them for real */
    static final String[] PHONE = { "termux-wake-lock", "termux-wake-unlock", "termux-notification", "termux-toast", "termux-job-scheduler", "termux-reload-settings" };

    /** the process gets stand-ins for those commands first on its PATH, kept in dir (a folder of the test's own) */
    public static ProcessBuilder quiet(ProcessBuilder b, Path dir) throws IOException {
        Path bin = Files.createDirectories(dir.resolve("phone-stand-ins"));
        for (String n : PHONE) { Path f = bin.resolve(n); if (!Files.exists(f)) { Files.writeString(f, "#!/bin/sh\nexit 0\n"); f.toFile().setExecutable(true); } }
        String path = b.environment().get("PATH");
        b.environment().put("PATH", bin + (path == null || path.isEmpty() ? "" : File.pathSeparator + path));
        return b;
    }
}
