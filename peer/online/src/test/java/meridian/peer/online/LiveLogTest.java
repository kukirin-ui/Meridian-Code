package meridian.peer.online;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

/** what an agent's command does is seen in Termux, and what the agent gets back is what it got before (run with a real bash) */
public class LiveLogTest {
    private static String[] run(Path home, String script) throws Exception {
        Path o = Files.createTempFile("o", ""), e = Files.createTempFile("e", "");
        ProcessBuilder b = new ProcessBuilder("bash", "-c", script).redirectOutput(o.toFile()).redirectError(e.toFile()); b.environment().put("HOME", home.toString());
        Process p = b.start(); assertTrue("it ends", p.waitFor(20, TimeUnit.SECONDS)); Thread.sleep(200);
        return new String[] { read(o), read(e), "" + p.exitValue() };
    }
    private static String read(Path p) throws Exception { return new String(Files.readAllBytes(p), StandardCharsets.UTF_8); }

    @Test public void theAnswerStaysTheSameAndTheFileHasAll() throws Exception {
        assumeTrue(new File("/bin/bash").exists() || new File("/usr/bin/bash").exists());
        Path home = Files.createTempDirectory("home");
        String[] r = run(home, LiveLog.wrap("Claude", "echo it\\'s one; echo two >&2\nexit 7"));
        assertEquals("it's one\n", r[0]); assertEquals("two\n", r[1]); assertEquals("its own exit code", "7", r[2]);
        String log = read(home.resolve(".meridian/agent/live.log"));
        assertTrue(log, log.contains("Claude") && log.contains("it's one") && log.contains("two") && log.contains("ended with 7"));
        r = run(home, LiveLog.wrap("Claude", "for i in 1 2 3; do echo $i; done   # a comment at the end"));
        assertEquals("1\n2\n3\n", r[0]); assertEquals("0", r[2]);
        assertTrue(read(home.resolve(".meridian/agent/live.log")).contains("done in"));
    }

    @Test public void theWindowEndsWithTheAccessAndNothingStays() throws Exception {
        assumeTrue(new File("/bin/bash").exists() || new File("/usr/bin/bash").exists());
        Path home = Files.createTempDirectory("home");
        ProcessBuilder b = new ProcessBuilder("bash", "-c", LiveLog.watch("Claude")); b.environment().put("HOME", home.toString()); Path o = Files.createTempFile("o", ""); b.redirectOutput(o.toFile());
        Process p = b.start(); Thread.sleep(700); run(home, LiveLog.wrap("Claude", "echo seen")); Thread.sleep(1500);
        assertTrue(read(o), read(o).contains("seen") && read(o).contains("Claude in Termux, live"));
        run(home, LiveLog.forget()); assertTrue("it closes itself", p.waitFor(8, TimeUnit.SECONDS));
        assertFalse(Files.exists(home.resolve(".meridian/agent")));
        assertTrue("the tunnel's end deletes it", TunnelScript.text(1000, 1001, "0123456789abcdef").contains(LiveLog.forget()));
    }
}
