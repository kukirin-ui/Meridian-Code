package meridian.engine.porthealth;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.concurrent.TimeUnit;
import meridian.engine.router.Router;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import meridian.kernel.testtools.Programs;

/** stop.sh and health.sh run for real in sh against stand-in llama-servers (start-port's test stand-in). */
public final class PortHealthTest {
    Path home, fake, bin; int a, b;

    @Before public void setUp() throws Exception {
        assumeTrue(Programs.has("python3", "curl", "pgrep"));
        home = Files.createTempDirectory("healthhome"); fake = Files.createDirectories(home.resolve("fake"));
        bin = home.resolve("llama-server"); Files.copy(Paths.get("../start-port/src/test/resources/fake-llama-server"), bin); bin.toFile().setExecutable(true);
        a = twoFree(); b = a + 1;
        serve(a, "/m/Qwen3.5-4B-Q4_K_M.gguf"); serve(b, "/m/other.gguf");
    }
    @After public void tearDown() throws Exception {
        if (fake == null) return;   /* setUp skipped the test before it made anything */
        Path pids = fake.resolve("pids");
        if (Files.exists(pids)) for (String l : Files.readAllLines(pids)) if (!l.isBlank()) ProcessHandle.of(Long.parseLong(l.trim())).ifPresent(ProcessHandle::destroyForcibly);
    }
    /** the first of two ports side by side that nothing holds: a port picked blindly can belong to a test that runs beside this one */
    static int twoFree() throws Exception {
        for (int i = 0; i < 200; i++) {
            int p = 20000 + (int) (Math.random() * 12000);
            try (java.net.ServerSocket x = new java.net.ServerSocket(p); java.net.ServerSocket y = new java.net.ServerSocket(p + 1)) { if (x.isBound() && y.isBound()) return p; } catch (java.io.IOException taken) { /* the next pair */ }
        }
        throw new AssertionError("no two free ports side by side");
    }
    void serve(int port, String model) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(bin.toString(), "-m", model, "-c", "4096", "--host", "127.0.0.1", "--port", String.valueOf(port));
        pb.environment().put("HOME", home.toString()); pb.redirectErrorStream(true).redirectOutput(home.resolve("log" + port).toFile()); pb.start();
        for (int i = 0; i < 100; i++) { if (run("curl -s -m 1 http://127.0.0.1:" + port + "/health").contains("ok")) return; Thread.sleep(100); }
        fail("the stand-in did not start: " + Files.readString(home.resolve("log" + port)));
    }
    String run(String cmd) throws Exception {
        ProcessBuilder pb = new ProcessBuilder("sh", "-c", cmd).redirectErrorStream(true); pb.environment().put("HOME", home.toString()); pb.environment().put("MERIDIAN_ENGINE", Paths.get("..").toAbsolutePath().normalize().toString());
        Process p = pb.start(); String o = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); assertTrue(p.waitFor(60, TimeUnit.SECONDS)); return o;
    }
    PortHealth.State state(int port) throws Exception { List<PortHealth.State> s = PortHealth.read(run(PortHealth.command(port))); assertEquals(1, s.size()); return s.get(0); }

    @Test public void eachPortSaysWhatItIsDoing() throws Exception {
        PortHealth.State s = state(a);
        assertEquals(Router.Health.UP, s.health); assertEquals(4096, s.ctx); assertEquals("Qwen3.5-4B-Q4_K_M.gguf", s.model); assertTrue(s.pid > 0 && s.anonMb > 0); assertFalse(s.foreign());
        Files.writeString(fake.resolve("busy"), ""); assertEquals(Router.Health.BUSY, state(a).health); Files.delete(fake.resolve("busy"));
        Files.writeString(fake.resolve("loading"), ""); assertEquals(Router.Health.LOADING, state(a).health); Files.delete(fake.resolve("loading"));
        int free = b + 7; s = state(free); assertEquals(Router.Health.DOWN, s.health); assertEquals(-1, s.pid);
        assertEquals(2, PortHealth.read(run(PortHealth.command(a, b))).size());
        assertEquals("a port nothing runs on does not get the model of the port read before it", "", PortHealth.read(run(PortHealth.command(a, free))).get(1).model);
    }

    @Test public void stopEndsOnlyItsOwnPort() throws Exception {
        String stop = "sh \"$MERIDIAN_ENGINE/stop-port/script/stop.sh\" ";
        assertEquals("STOPPED " + a, run(stop + a).trim());
        assertEquals(Router.Health.DOWN, state(a).health);
        assertEquals("the other port still runs", Router.Health.UP, state(b).health);
        assertEquals("NONE " + a, run(stop + a).trim());
        /* "all" is every model on the phone: here it sees only this test's own servers, or it would end the ones the owner uses */
        Path only = Files.createDirectories(home.resolve("only")), pg = only.resolve("pgrep");
        Files.writeString(pg, "#!/bin/sh\nfor p in $(cat '" + fake.resolve("pids") + "'); do [ -d /proc/$p ] && echo $p; done\nexit 0\n"); assertTrue(pg.toFile().setExecutable(true));
        stop = "PATH='" + only + "':\"$PATH\" " + stop;
        assertEquals("STOPPED all", run(stop + "all").trim());
        assertEquals("all gone", Router.Health.DOWN, state(b).health);
        assertEquals("NONE all", run(stop + "all").trim());
        assertEquals("BADPORT", run(stop + "80").trim()); assertEquals("BADPORT", run(stop + "'8080; rm -rf /'").trim());
    }

    @Test public void readsOnlyItsOwnLines() {
        assertTrue(PortHealth.read("garbage\nPORT x").isEmpty());
        assertEquals(Router.Health.BUSY, PortHealth.read("PORT 8080 pid=12 h=200 hb={\"status\":\"ok\"} s=0 sb=0 ctx=0 anon=1 file=1 model=-").get(0).health);   // /health but no /slots: a long prompt
    }
}
