package meridian.engine.residency;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import meridian.kernel.testtools.Programs;

/**
 * An idle server goes to sleep after its minutes: engine/start-port's start.sh run for real with its stand-in
 * llama-server, whose /slots answers as llama-server's does. The minute is one second here (MERIDIAN_WATCH_S).
 */
public final class SleepTest {
    Path home, dir, fake; int port;

    @Before public void setUp() throws Exception {
        assumeTrue("needs python3, curl, pgrep, setsid", Programs.has("python3", "curl", "pgrep", "setsid"));
        home = Files.createTempDirectory("sleephome"); fake = Files.createDirectories(home.resolve("fake")); port = 20000 + (int) (Math.random() * 20000);
        dir = Files.createDirectories(home.resolve(".meridian/ports/" + port));
        Path bin = Files.createDirectories(dir.resolve("bin")).resolve("llama-server");
        Files.copy(Paths.get("../start-port/src/test/resources/fake-llama-server"), bin); bin.toFile().setExecutable(true);
        Files.writeString(home.resolve("model.gguf"), "GGUF general.architecture llama");
        Files.writeString(dir.resolve("preset.env"), "ROLE='chat'\nPORT='" + port + "'\nBUILD='gpu'\nMODEL='" + home.resolve("model.gguf") + "'\nCTX='4096'\nTHREADS='2'\nCORES=''\nNGL='99'\nARGS='-np 1'\nWAIT='20'\n");
    }
    @After public void tearDown() throws Exception {
        if (dir != null) Files.writeString(dir.resolve("stop.req"), "");
        if (fake != null && Files.exists(fake.resolve("pids"))) for (String l : Files.readAllLines(fake.resolve("pids"))) if (!l.isBlank()) ProcessHandle.of(Long.parseLong(l.trim())).ifPresent(ProcessHandle::destroyForcibly);
    }
    void start(int idle) throws Exception {
        Files.writeString(dir.resolve("idle"), idle + "\n");
        ProcessBuilder b = new ProcessBuilder("sh", Paths.get("../start-port/script/start.sh").toAbsolutePath().toString(), dir.resolve("preset.env").toString()).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString()); b.environment().put("MERIDIAN_WATCH_S", "1");
        Process p = Programs.quiet(b, home).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(25, TimeUnit.SECONDS)); assertTrue(out, out.trim().endsWith("READY " + port + " 4096"));
    }
    boolean up() throws Exception { Process p = new ProcessBuilder("curl", "-s", "-m", "2", "http://127.0.0.1:" + port + "/health").start(); String o = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); p.waitFor(); return o.contains("ok"); }
    boolean downWithin(int seconds) throws Exception { for (int i = 0; i < seconds * 5; i++) { if (!up()) return true; Thread.sleep(200); } return false; }
    void ask() throws Exception { new ProcessBuilder("curl", "-s", "-m", "2", "-d", "{}", "http://127.0.0.1:" + port + "/completion").redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start().waitFor(); }
    String sleepLog() throws Exception { Path p = dir.resolve("sleep.log"); return Files.exists(p) ? Files.readString(p) : ""; }

    @Test public void anIdleServerIsStoppedAfterItsMinutes() throws Exception {
        start(2);
        assertTrue("stopped after its minutes", downWithin(12));
        for (int i = 0; i < 20 && Files.exists(dir.resolve("hold.pid")); i++) Thread.sleep(200);
        assertFalse("its keeper is gone too", Files.exists(dir.resolve("hold.pid")));
        assertTrue(sleepLog(), sleepLog().contains("port " + port + " slept after 2 idle minutes"));
    }

    @Test public void requestsKeepItAwakeThoughTheLogSaysNothing() throws Exception {
        start(3);
        for (int i = 0; i < 16; i++) { ask(); Thread.sleep(500); }
        assertFalse("llama-server's log has no request lines", Files.readString(dir.resolve("server.log")).contains("POST /"));
        assertTrue("requests kept it up", up()); assertEquals("", sleepLog());
        Files.writeString(fake.resolve("busy"), ""); Thread.sleep(6000);
        assertTrue("one long answer keeps it up", up());
        Files.delete(fake.resolve("busy"));
        assertTrue("and then it sleeps", downWithin(12));
    }

    @Test public void zeroNeverSleepsAndAChangeCountsAtOnce() throws Exception {
        start(0); Thread.sleep(4000);
        assertTrue("0 never sleeps", up());
        Files.writeString(fake.resolve("noslots"), ""); Files.writeString(dir.resolve("idle"), "1\n"); Thread.sleep(4000);
        assertTrue("a server nobody can read is not put to sleep", up());
        Files.delete(fake.resolve("noslots"));
        assertTrue("the owner's new minutes count for the running server", downWithin(10));
    }
}
