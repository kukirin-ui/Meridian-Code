package meridian.phone.elevation;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** The helper's launch mode: root only when su answers uid 0 in time; anything else is the shell user. */
public class HelperModeTest {
    static HelperMode.Runner answer(HelperMode.Result r, List<String> seen) {
        return (argv, ms) -> { seen.add(String.join(" ", argv) + " @" + ms); return r; };
    }

    @Test public void rootOnlyForAFinishedZero() {
        List<String> seen = new ArrayList<>();
        assertEquals(HelperMode.ROOT, HelperMode.detect(answer(new HelperMode.Result(true, 0, "0\n"), seen)));
        assertEquals("su -c id -u @20000", seen.get(0));
        assertEquals(HelperMode.ROOT, HelperMode.choose(new HelperMode.Result(true, 0, "  0 \n")));
    }

    @Test public void deniedAbsentWrongOrLateIsShell() {
        assertEquals(HelperMode.SHELL, HelperMode.choose(new HelperMode.Result(true, 1, "Permission denied")));   /* denied */
        assertEquals(HelperMode.SHELL, HelperMode.choose(new HelperMode.Result(true, 0, "2000")));               /* su that is not root */
        assertEquals(HelperMode.SHELL, HelperMode.choose(new HelperMode.Result(true, 0, "")));
        assertEquals(HelperMode.SHELL, HelperMode.choose(new HelperMode.Result(true, 0, "00")));
        assertEquals(HelperMode.SHELL, HelperMode.choose(new HelperMode.Result(false, -1, "0")));               /* timed out */
        assertEquals(HelperMode.SHELL, HelperMode.choose(null));
        assertEquals(HelperMode.SHELL, HelperMode.detect((argv, ms) -> { throw new IOException("Cannot run program \"su\": error=2"); }));   /* no su */
        assertEquals(HelperMode.SHELL, HelperMode.detect((argv, ms) -> { throw new InterruptedException(); }));
        assertTrue(Thread.interrupted());   /* the interrupt is kept for the caller */
    }

    @Test public void eachModeNamesTheUidItsHelperMustAnswerWith() {
        assertEquals(0, HelperMode.uid(HelperMode.ROOT));
        assertEquals(2000, HelperMode.uid(HelperMode.SHELL));
    }

    @Test public void rootLaunchStartsTheSameStarterInItsOwnSession() {
        String[] argv = HelperMode.rootLaunch("/data/local/tmp/meridian-core", "/data/user/0/com.meridian.core/cache/meridian-elev-starter.sh", "true");
        assertArrayEquals(new String[] { "su", "-c" }, new String[] { argv[0], argv[1] });
        assertTrue(argv[2].contains("/system/bin/setsid /system/bin/sh '/data/user/0/com.meridian.core/cache/meridian-elev-starter.sh'"));
        assertTrue(argv[2].endsWith("& echo " + HelperMode.STARTED));
        assertThrows(IllegalArgumentException.class, () -> HelperMode.rootLaunch("/data/local/tmp/x", "/a'b", "true"));
        assertThrows(IllegalArgumentException.class, () -> HelperMode.rootLaunch("relative", "/a", "true"));
        assertTrue(HelperMode.launched(new HelperMode.Result(true, 0, HelperMode.STARTED + "\n")));
        assertFalse(HelperMode.launched(new HelperMode.Result(true, 1, HelperMode.STARTED)));
        assertFalse(HelperMode.launched(new HelperMode.Result(false, -1, "")));
    }

    /* the launch line itself, run by sh without su: the old helper is stopped before its pid file is emptied, the log is
       made, and the marker comes back at once while the starter runs in the background (off a phone /system/bin/sh is
       missing and chown is refused, which the line tolerates) */
    @Test public void theLaunchLineStopsTheOldHelperFirstAndReturnsAtOnce() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        java.nio.file.Path dir = java.nio.file.Files.createTempDirectory("helpermode");
        java.nio.file.Path starter = dir.resolve("starter.sh");
        java.nio.file.Files.write(starter, "true\n".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        java.nio.file.Files.write(dir.resolve("helper.pid"), "123\n".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        String[] argv = HelperMode.rootLaunch(dir.toString(), starter.toString(), "cat '" + dir + "/helper.pid' > '" + dir + "/old'");
        HelperMode.Result r = HelperMode.PROCESS.run(new String[] { "/bin/sh", "-c", argv[2] }, 5_000);
        assertTrue(HelperMode.launched(r));
        assertEquals("123", new String(java.nio.file.Files.readAllBytes(dir.resolve("old")), java.nio.charset.StandardCharsets.UTF_8).trim());
        assertTrue(java.nio.file.Files.exists(dir.resolve("helper.log")));
        assertEquals(0, java.nio.file.Files.size(dir.resolve("helper.pid")));
        for (String f : new String[] { "old", "helper.pid", "helper.log", "starter.sh" }) java.nio.file.Files.deleteIfExists(dir.resolve(f));
        java.nio.file.Files.delete(dir);
    }

    /* the real runner kills a command that outlives its limit and reports it unfinished */
    @Test public void theProcessRunnerNeverWaitsPastItsLimit() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        long t0 = System.nanoTime();
        HelperMode.Result r = HelperMode.PROCESS.run(new String[] { "/bin/sh", "-c", "sleep 30" }, 300);
        assertFalse(r.finished);
        assertTrue((System.nanoTime() - t0) / 1_000_000 < 5_000);
        HelperMode.Result ok = HelperMode.PROCESS.run(new String[] { "/bin/sh", "-c", "echo 0" }, 5_000);
        assertEquals(HelperMode.ROOT, HelperMode.choose(ok));
        assertThrows(IOException.class, () -> HelperMode.PROCESS.run(new String[] { "/no/such/su", "-c", "id -u" }, 1_000));
    }
}
