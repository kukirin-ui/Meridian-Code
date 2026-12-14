package meridian.phone.elevation;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * How Core launches its one helper (ElevationServer), chosen once when Core starts.
 * <ul>
 * <li>{@link #SHELL}: no root. Core starts the helper over its ADB link as the shell user (uid 2000), as before; no root
 *     path is started at all.</li>
 * <li>{@link #ROOT}: su answered uid 0 within {@link #SU_TIMEOUT_MS}. Core starts the same helper, with the same typed
 *     requests and SysFile checks, through su as uid 0; the shell-user launch is not started.</li>
 * </ul>
 * The check is one {@code su -c "id -u"} with a time limit: no su binary, a denied grant, any answer but "0" or no answer
 * in time is no root, and the process is killed when the time runs out, so Core never hangs on a su prompt nobody answers.
 * The limit is libsu's own default (20 s): Magisk keeps its grant dialog open while su waits, and a shorter limit is known
 * to miss a grant the owner gives a little later.
 * <p>
 * Sources: https://topjohnwu.github.io/libsu/com/topjohnwu/superuser/Shell.html (isAppGrantedRoot is only known after a
 * root shell was created, so the check has to start su); https://github.com/topjohnwu/Magisk/issues/10123 (a 2 s limit
 * missed grants; 20 s is libsu's default); https://deepwiki.com/RikkaApps/Shizuku/3.2-root-startup-method (Shizuku starts
 * the same app_process server through su in root mode, through adb otherwise);
 * https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/lang/Process.html#waitFor(long,java.util.concurrent.TimeUnit)
 * (waitFor with a timeout, destroyForcibly when it runs out).
 */
public final class HelperMode {
    private HelperMode() { }

    private static final Logger LOG = Logger.getLogger(HelperMode.class.getName());

    public static final String ROOT = "root";
    public static final String SHELL = "shell";
    public static final long SU_TIMEOUT_MS = 20_000L;
    /** The launch through su only starts the helper in the background; it answers at once. */
    public static final long LAUNCH_TIMEOUT_MS = 15_000L;
    static final String[] SU_CHECK = { "su", "-c", "id -u" };
    public static final String STARTED = "meridian-helper-started";

    /** One finished (or timed-out) command. */
    public static final class Result {
        public final boolean finished;
        public final int exit;
        public final String out;
        public Result(boolean finished, int exit, String out) { this.finished = finished; this.exit = exit; this.out = out == null ? "" : out; }
    }

    /** Runs argv with a time limit; IOException when it cannot start (no such binary). */
    public interface Runner { Result run(String[] argv, long timeoutMs) throws IOException, InterruptedException; }

    /** The mode for su's answer to "id -u": root only for a finished, successful "0". */
    public static String choose(Result r) {
        if (r == null || !r.finished || r.exit != 0) return SHELL;
        String first = r.out.trim().split("\\s+", 2)[0];
        return "0".equals(first) ? ROOT : SHELL;
    }

    /** Asks su once; never throws, never waits longer than SU_TIMEOUT_MS (plus the kill). */
    public static String detect(Runner run) {
        try {
            return choose(run.run(SU_CHECK.clone(), SU_TIMEOUT_MS));
        } catch (IOException e) {
            LOG.log(Level.FINE, "no su on this phone, the helper runs as the shell user", e);
            return SHELL;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return SHELL;
        }
    }

    /** The uid a helper in this mode answers ping with. */
    public static int uid(String mode) { return ROOT.equals(mode) ? 0 : 2000; }

    /**
     * su's command line that starts the helper's starter script (the same script the ADB path pushes) as uid 0 in its
     * own session, after the old helper of the same folder (and, as root, any other ElevationServer) was stopped. dir and starter come from Core (fixed folder,
     * Core's own cache file); a path with a quote is refused.
     */
    public static String[] rootLaunch(String dir, String starter, String stopPrevious) {
        for (String p : new String[] { dir, starter }) {
            if (p == null || !p.startsWith("/") || p.indexOf('\'') >= 0 || p.indexOf('\n') >= 0) throw new IllegalArgumentException("not a launch path: " + p);
        }
        /* the folder, pid file and log stay the shell user's, so the ADB launch still works if the phone loses root */
        String cmd = "mkdir -p '" + dir + "' && chmod 700 '" + dir + "'; " + stopPrevious + "; "
            + ": >'" + dir + "/helper.pid'; : >'" + dir + "/helper.log'; "
            + "chown 2000:2000 '" + dir + "' '" + dir + "/helper.pid' '" + dir + "/helper.log'; "
            + "if [ -x /system/bin/setsid ]; then /system/bin/setsid /system/bin/sh '" + starter + "'; else nohup /system/bin/sh '" + starter + "'; fi"
            + " >'" + dir + "/helper.log' 2>&1 </dev/null & echo " + STARTED;
        return new String[] { "su", "-c", cmd };
    }

    /** Whether su's launch answered with the start marker. */
    public static boolean launched(Result r) { return r != null && r.finished && r.exit == 0 && r.out.contains(STARTED); }

    /** The real runner: no input, output collected, killed when the time runs out. */
    public static final Runner PROCESS = (argv, timeoutMs) -> {
        Process p = new ProcessBuilder(argv).redirectErrorStream(true).start();
        p.getOutputStream().close();
        if (!p.waitFor(timeoutMs, TimeUnit.MILLISECONDS)) {
            p.destroyForcibly();
            return new Result(false, -1, "");
        }
        return new Result(true, p.exitValue(), read(p.getInputStream()));
    };

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        for (int n; (n = in.read(buf)) > 0 && b.size() < 65536; ) b.write(buf, 0, n);
        return new String(b.toByteArray(), StandardCharsets.UTF_8);
    }
}
