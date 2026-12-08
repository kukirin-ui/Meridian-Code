package meridian.engine.residency;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Set;
import meridian.engine.router.Table;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** The idle watcher run for real in sh, against a stand-in llama-server (python3 under that name, holding "--port P"). */
public final class SleepTest {
    Path home, bin; Process server; final int port = 18000 + (int) (ProcessHandle.current().pid() % 900);

    @Before public void setUp() throws Exception {
        Path py = Paths.get("/usr/bin/python3");
        assumeTrue("needs /usr/bin/python3, /proc and pgrep", Files.isExecutable(py) && new File("/proc/self/cmdline").exists() && new File("/usr/bin/pgrep").exists());
        home = Files.createTempDirectory("home"); bin = Files.createDirectories(home.resolve("bin"));
        Files.createSymbolicLink(bin.resolve("llama-server"), py);
        server = new ProcessBuilder(bin.resolve("llama-server").toString(), "-c", "import time; time.sleep(120)", "--port", String.valueOf(port)).start();
        Files.createDirectories(home.resolve(".meridian/ports/" + port));
        Files.writeString(home.resolve(".meridian/ports/idle-watch.sh"), Sleep.watcher());
        Files.writeString(home.resolve("server.log"), "");
        Thread.sleep(200);
    }
    final java.util.List<Process> watchers = new java.util.ArrayList<>();
    @After public void tearDown() throws Exception { if (server != null) server.destroyForcibly(); for (Process w : watchers) w.destroyForcibly(); }

    Process watch() throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", home.resolve(".meridian/ports/idle-watch.sh").toString(), String.valueOf(port), home.resolve("server.log").toString());
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_WATCH_S", "0.2");
        Process w = b.redirectErrorStream(true).start(); watchers.add(w); return w;
    }
    void idle(int m) throws Exception { Files.writeString(home.resolve(".meridian/ports/" + port + "/idle"), m + "\n"); }
    String sleepLog() throws Exception { Path p = home.resolve(".meridian/ports/" + port + "/sleep.log"); return Files.exists(p) ? Files.readString(p) : ""; }

    @Test public void anIdleServerIsStoppedAfterItsMinutes() throws Exception {
        idle(2);
        Process w = watch();
        assertTrue("the watcher ends once it stopped the server", w.waitFor(10, java.util.concurrent.TimeUnit.SECONDS));
        assertFalse(server.isAlive());
        assertTrue(sleepLog(), sleepLog().contains("port " + port + " slept after 2 idle minutes"));
        assertFalse("watch.pid is removed", Files.exists(home.resolve(".meridian/ports/" + port + "/watch.pid")));
    }

    @Test public void requestsKeepItAwakeAndZeroNeverSleeps() throws Exception {
        idle(2);
        Process w = watch();
        for (int i = 0; i < 12; i++) { Files.writeString(home.resolve("server.log"), "POST /v1/chat/completions\n", StandardCharsets.UTF_8, java.nio.file.StandardOpenOption.APPEND); Thread.sleep(150); }
        assertTrue("requests kept it up", server.isAlive());
        idle(0); Thread.sleep(1500);
        assertTrue("0 never sleeps", server.isAlive());
        /* a second watcher for the same port sees the first and leaves */
        Process second = watch();
        assertTrue(second.waitFor(3, java.util.concurrent.TimeUnit.SECONDS));
        assertTrue(w.isAlive());
        /* the server ends on its own: the watcher ends too, nothing in sleep.log */
        server.destroyForcibly().waitFor();
        assertTrue(w.waitFor(5, java.util.concurrent.TimeUnit.SECONDS));
        assertEquals("", sleepLog());
    }

    @Test public void theScriptsWrittenToThePhone() throws Exception {
        Table t = Table.read(Files.readString(Paths.get("../router/src/test/resources/old-models.json")), Set.of("core", "chat", "gaming", "parallel", "nullcloud"));
        String all = Sleep.writeAll(new Residency(t), t, "{\"framework\":{\"8082\":{\"idle\":30}}}");
        assertTrue(all.contains("echo 10 > \"$HOME/.meridian/ports/8081/idle\""));
        assertTrue(all.contains("echo 30 > \"$HOME/.meridian/ports/8082/idle\""));
        assertTrue(all.contains("echo 0 > \"$HOME/.meridian/ports/8083/idle\""));   // manual: never sleeps
        /* the watcher goes over as base64 and comes back byte for byte */
        Process p = new ProcessBuilder("sh", "-c", all.split("\n")[0].replace("$HOME", home.toString())).start();
        assertEquals(0, p.waitFor());
        assertEquals(Sleep.watcher(), Files.readString(home.resolve(".meridian/ports/idle-watch.sh")));
        assertEquals("W=$HOME/.meridian/ports/idle-watch.sh; [ -f \"$W\" ] && (setsid nohup sh \"$W\" 8081 \"$L\" >/dev/null 2>&1 < /dev/null &); ", Sleep.launch(8081));
    }
}
