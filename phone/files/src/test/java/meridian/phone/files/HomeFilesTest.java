package meridian.phone.files;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import meridian.kernel.testtools.Programs;

/** The old Chat shell's file calls, run in bash with a temporary HOME. */
public final class HomeFilesTest {
    static String[] bash(String script, Path home) throws Exception {
        ProcessBuilder b = new ProcessBuilder("bash", "-c", script).redirectErrorStream(true);
        b.environment().put("HOME", home.toString());
        Process p = b.start(); String o = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return new String[] { o, String.valueOf(p.exitValue()) };
    }

    @Test public void onlyPathsInsideTheHome() {
        assertEquals("\"$HOME\"", HomeFiles.path("$HOME"));
        assertEquals("\"$HOME\"/'a b/c'", HomeFiles.path(" $HOME/a b/c "));
        assertEquals("'/data/data/com.termux/files/home/x'", HomeFiles.path("/data/data/com.termux/files/home/x"));
        for (String bad : new String[] { null, "", "/sdcard/x", "$HOME/../x", "a\nb", "relative", "/data/data/com.termux/files/homeX", "$HOMEX" })
            assertNull(bad, HomeFiles.path(bad));
    }

    @Test public void writeListReadAndMakeInBash() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("fhome");
        assertEquals("0", bash(HomeFiles.makeDir(HomeFiles.path("$HOME/d/e")), home)[1]);
        String text = "line 'one'\n$HOME \"two\" šđč\n";
        assertEquals("0", bash(HomeFiles.writeFile(HomeFiles.path("$HOME/d/f.txt"), text), home)[1]);
        assertEquals(text, Files.readString(home.resolve("d/f.txt")));
        String[] r = bash(HomeFiles.readFile(HomeFiles.path("$HOME/d/f.txt")), home);
        assertEquals(text, r[0]); assertEquals("0", r[1]);
        assertEquals("e/\nf.txt\n", bash(HomeFiles.entries(HomeFiles.path("$HOME/d")), home)[0]);
        Files.write(home.resolve("bin"), new byte[] { 1, 0, 2, 3 });
        r = bash(HomeFiles.readFile(HomeFiles.path("$HOME/bin")), home);
        assertEquals("2", r[1]); assertTrue(r[0].contains("[binary file, 4 bytes. Meridian only edits text.]"));
        Files.writeString(home.resolve("big"), "x".repeat(250000));
        r = bash(HomeFiles.readFile(HomeFiles.path("$HOME/big")), home);
        assertEquals("3", r[1]); assertTrue(r[0].endsWith("[Parallel showed the first 200 KB of 250000 bytes. Saving is disabled for files this large.]\n"));
        r = bash(HomeFiles.readFile(HomeFiles.path("$HOME/none")), home);
        assertEquals("1", r[1]); assertEquals("Not a file\n", r[0]);
        assertEquals("0", bash(HomeFiles.rename(HomeFiles.path("$HOME/d/f.txt"), HomeFiles.path("$HOME/d/g.txt")), home)[1]);
        assertTrue(Files.exists(home.resolve("d/g.txt")));
        assertEquals("0", bash(HomeFiles.remove(HomeFiles.path("$HOME/d/g.txt")), home)[1]);
        assertTrue(!Files.exists(home.resolve("d/g.txt")));
    }
}
