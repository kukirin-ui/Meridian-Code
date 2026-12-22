package meridian.kernel.testtools;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.Test;

public final class ProgramsTest {
    @Test public void aProgramIsFoundWhereverPathSaysItIs() throws Exception {
        Path a = Files.createTempDirectory("tools"), termux = Files.createDirectories(a.resolve("data/data/com.termux/files/usr/bin"));
        Path p = Files.writeString(termux.resolve("curlx"), "#!/bin/sh\n"); String path = a.resolve("none") + File.pathSeparator + File.pathSeparator + termux;
        assertNull("a file that cannot be run is no program", Programs.find("curlx", path));
        assertTrue(p.toFile().setExecutable(true)); assertEquals(p.toFile(), Programs.find("curlx", path));
        assertNull(Programs.find("curlx", null)); assertNull(Programs.find("curlx", ""));
        Files.createDirectory(termux.resolve("dir")); assertNull("a folder is no program", Programs.find("dir", path));
        assertTrue(Programs.has("sh")); assertFalse(Programs.has("sh", "no-such-program-here"));
    }

    @Test public void theTestNeverReachesThePhonesOwnCommands() throws Exception {
        Path a = Files.createTempDirectory("tools"), real = Files.createDirectories(a.resolve("real"));
        for (String n : Programs.PHONE) { Path f = Files.writeString(real.resolve(n), "#!/bin/sh\necho REAL\n"); f.toFile().setExecutable(true); }
        ProcessBuilder b = new ProcessBuilder("sh", "-c", String.join("; ", Programs.PHONE)).redirectErrorStream(true);
        b.environment().put("PATH", real + File.pathSeparator + b.environment().get("PATH"));
        Process p = Programs.quiet(b, a).start();
        assertEquals("", new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8)); assertEquals(0, p.waitFor());
    }
}
