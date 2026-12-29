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
        assertEquals("\"$HOME\"/'x'", HomeFiles.path("/data/data/com.termux/files/home/x"));
        for (String home : new String[] { "$HOME/", "$HOME//", "$HOME/.", "$HOME/./", HomeFiles.HOME, HomeFiles.HOME + "/", " $HOME/ " }) assertEquals(home, "\"$HOME\"", HomeFiles.path(home));
        for (String bad : new String[] { "$HOME/\n", "$HOME/\0", "$HOME/\r", "$HOME/a\tb" }) assertNull(HomeFiles.path(bad));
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

    /* 28 December: "$HOME/" was not known as the home, and removing it ran rm -rf on everything the owner has in Termux */
    @Test public void theHomeIsNeverRemovedOrRenamed() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("fhome"); Files.writeString(home.resolve("keep"), "x");
        for (String p : new String[] { "$HOME", "$HOME/", "$HOME//", "$HOME/.", HomeFiles.HOME, HomeFiles.HOME + "/" }) {
            assertEquals("1", bash(HomeFiles.remove(HomeFiles.path(p)), home)[1]);
            assertEquals("1", bash(HomeFiles.rename(HomeFiles.path(p), HomeFiles.path("$HOME/moved")), home)[1]);
        }
        assertTrue(Files.exists(home.resolve("keep")));
    }

    @Test public void aLinkOutOfTheHomeChangesNothingThere() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("fhome"), out = Files.createTempDirectory("fout"); Files.writeString(out.resolve("secret.txt"), "s"); Files.writeString(home.resolve("a"), "a");
        Files.createSymbolicLink(home.resolve("link"), out); Files.createSymbolicLink(home.resolve("dangling"), out.resolve("new.txt")); Files.createSymbolicLink(home.resolve("self"), home); Files.createDirectory(home.resolve("in"));
        Files.createSymbolicLink(home.resolve("near"), home.resolve("in"));
        for (String c : new String[] { HomeFiles.writeFile(HomeFiles.path("$HOME/link/w"), "t"), HomeFiles.writeFile(HomeFiles.path("$HOME/dangling"), "t"), HomeFiles.remove(HomeFiles.path("$HOME/link/secret.txt")),
                HomeFiles.makeDir(HomeFiles.path("$HOME/link/d")), HomeFiles.rename(HomeFiles.path("$HOME/a"), HomeFiles.path("$HOME/link/a")), HomeFiles.rename(HomeFiles.path("$HOME/a"), HomeFiles.path("$HOME/link")) }) {
            String[] r = bash(c, home); assertEquals(c + r[0], "1", r[1]); assertTrue(r[0], r[0].contains("outside the Termux home"));
        }
        assertEquals(1, out.toFile().list().length); assertTrue(Files.exists(home.resolve("a")));
        assertEquals("a link inside the home still works", "0", bash(HomeFiles.writeFile(HomeFiles.path("$HOME/near/w"), "t"), home)[1]); assertTrue(Files.exists(home.resolve("in/w")));
        assertEquals("the link goes, what it leads to stays", "0", bash(HomeFiles.remove(HomeFiles.path("$HOME/self/")), home)[1]);
        assertEquals("0", bash(HomeFiles.remove(HomeFiles.path("$HOME/link/")), home)[1]);
        assertTrue(Files.exists(home.resolve("a")) && Files.exists(out.resolve("secret.txt")) && !Files.exists(home.resolve("link")));
    }
}
