package com.meridian.core.elevation.server;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** The helper's typed read and write: only files under the kernel-setting roots, only safe values, no shell. */
public class SysFileTest {
    Path tmp, sys, outside;
    SysFile f;

    @Before public void make() throws Exception {
        tmp = Files.createTempDirectory("sysfile").toRealPath();
        sys = Files.createDirectories(tmp.resolve("sys/devices/system/cpu/cpu6/cpufreq"));
        outside = Files.createDirectories(tmp.resolve("data"));
        Files.write(sys.resolve("scaling_governor"), "schedutil\n".getBytes(StandardCharsets.US_ASCII));
        Files.write(outside.resolve("secret"), "keep\n".getBytes(StandardCharsets.US_ASCII));
        f = new SysFile(tmp + "/sys/");
    }

    @After public void clean() throws Exception {
        try (java.util.stream.Stream<Path> w = Files.walk(tmp)) {
            w.sorted(java.util.Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        }
    }

    String gov() { return sys.resolve("scaling_governor").toString(); }

    @Test public void aWriteIsReadBackAsWritten() {
        SysFile.Result w = f.write(gov(), "performance");
        assertEquals(w.error, 0, w.exit);
        SysFile.Result r = f.read(gov());
        assertEquals(0, r.exit);
        assertEquals("performance\n", r.text);
    }

    @Test public void pathsOutsideTheRootsAreRefused() {
        String secret = outside.resolve("secret").toString();
        assertEquals(SysFile.REFUSED, f.write(secret, "x").exit);
        assertEquals(SysFile.REFUSED, f.read(secret).exit);
        assertEquals(SysFile.REFUSED, f.read("sys/devices/system/cpu/cpu6/cpufreq/scaling_governor").exit);
        SysFile.Result dots = f.read(sys + "/../../../data/secret");
        assertEquals(SysFile.REFUSED, dots.exit);
        assertTrue(dots.error, dots.error.contains(". or .."));
        assertEquals("a root alone is no file", SysFile.REFUSED, f.read(tmp + "/sys/").exit);
        assertEquals("a folder is no file", SysFile.REFUSED, f.write(sys.toString(), "1").exit);
        assertEquals("a file that is not there is never made", SysFile.REFUSED, f.write(sys.resolve("new_knob").toString(), "1").exit);
        assertTrue(!new File(sys.resolve("new_knob").toString()).exists());
    }

    @Test public void aSymbolicLinkThatLeadsOutIsRefused() throws Exception {
        Path link = sys.resolve("escape");
        Files.createSymbolicLink(link, outside.resolve("secret"));
        SysFile.Result w = f.write(link.toString(), "gone");
        assertEquals(SysFile.REFUSED, w.exit);
        assertTrue(w.error, w.error.contains("not under"));
        assertEquals("keep\n", new String(Files.readAllBytes(outside.resolve("secret")), StandardCharsets.US_ASCII));
        Path dirLink = tmp.resolve("sys/devices/out");
        Files.createSymbolicLink(dirLink, outside);
        assertEquals(SysFile.REFUSED, f.read(dirLink + "/secret").exit);
    }

    @Test public void badValuesAreRefusedAndNothingIsWritten() throws Exception {
        for (String v : new String[] { "", "a;reboot", "$(id)", "x\ny", "`id`", "a'b", "a\"b", "a>b", "a|b",
                "12345678901234567890123456789012345678901234567890123456789012345" }) {
            assertEquals("value " + v, SysFile.REFUSED, f.write(gov(), v).exit);
        }
        assertEquals("schedutil\n", new String(Files.readAllBytes(sys.resolve("scaling_governor")), StandardCharsets.US_ASCII));
        assertEquals(0, f.write(gov(), "0-3,6:1 a_b.c@d+e").exit);
    }

    @Test public void theRealRootsReadAKernelSetting() {
        SysFile.Result r = new SysFile().read("/proc/sys/kernel/ostype");
        if (new File("/proc/sys/kernel/ostype").canRead()) {
            assertEquals(r.error, 0, r.exit);
            assertTrue(r.text, r.text.startsWith("Linux"));
        } else assertTrue("Android refuses this file to an ordinary app (Termux): an error, never an empty reading", r.exit != 0);
        assertEquals(SysFile.REFUSED, new SysFile().read("/proc/self/environ").exit);
        assertEquals(SysFile.REFUSED, new SysFile().read("/etc/passwd").exit);
    }
}
