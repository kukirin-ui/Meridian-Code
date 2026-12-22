package meridian.hardware.system;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/** SysFiles.read path rules in a temporary folder, plus the real /proc/meminfo and /sys on this machine. Run: sh tests/sysreadtest.sh */
final class SysFilesOld {
    static int fails = 0;

    static void check(String name, boolean ok) {
        System.out.println((ok ? "ok   " : "FAIL ") + name);
        if (!ok) fails++;
    }

    static int run() throws Exception {
        Path tmp = Files.createTempDirectory("sysread").toRealPath();
        Path sys = Files.createDirectory(tmp.resolve("sys"));
        Path out = Files.createDirectory(tmp.resolve("outside"));
        Path secret = Files.write(out.resolve("secret"), "SECRET".getBytes());
        Path mem = Files.write(tmp.resolve("meminfo"), "MemTotal: 1 kB\n".getBytes());
        Files.write(sys.resolve("clock"), "461000\n".getBytes());
        byte[] big = new byte[10000];
        java.util.Arrays.fill(big, (byte) 'x');
        Files.write(sys.resolve("big"), big);
        Files.createDirectory(tmp.resolve("sysfake"));
        Files.write(tmp.resolve("sysfake/a"), "A".getBytes());
        Files.createSymbolicLink(sys.resolve("link-out"), secret);
        Files.createSymbolicLink(sys.resolve("dir-out"), out);
        Files.createSymbolicLink(sys.resolve("link-in"), sys.resolve("clock"));
        String M = mem.toString(), S = sys.toString() + "/";

        check("null path is refused", SysFiles.read(null, M, S).equals(""));
        check("'..' is refused", SysFiles.read(S + "../outside/secret", M, S).equals(""));
        check("'..' inside a name is refused", SysFiles.read(S + "a..b", M, S).equals(""));
        check("a file outside the folder is refused", SysFiles.read(secret.toString(), M, S).equals(""));
        check("a folder that only starts like it is refused", SysFiles.read(tmp + "/sysfake/a", M, S).equals(""));
        check("the folder itself without a slash is refused", SysFiles.read(sys.toString(), M, S).equals(""));
        check("the meminfo file is read", SysFiles.read(M, M, S).startsWith("MemTotal"));
        check("a file in the folder is read", SysFiles.read(S + "clock", M, S).equals("461000\n"));
        check("at most 8 KB is returned", SysFiles.read(S + "big", M, S).length() == 8192);
        check("a missing file gives empty", SysFiles.read(S + "none", M, S).equals(""));
        check("a folder gives empty", SysFiles.read(S, M, S).equals(""));
        check("a symlink in the folder to a file outside is refused", SysFiles.read(S + "link-out", M, S).equals(""));
        check("a symlinked folder pointing outside is refused", SysFiles.read(S + "dir-out/secret", M, S).equals(""));
        check("a symlink inside the folder is read", SysFiles.read(S + "link-in", M, S).equals("461000\n"));

        check("real /proc/meminfo is read", SysFiles.read("/proc/meminfo").startsWith("MemTotal"));
        check("real /etc/passwd is refused", SysFiles.read("/etc/passwd").equals(""));
        check("real /proc/self/status is refused", SysFiles.read("/proc/self/status").equals(""));
        /* Android refuses /sys/class/net to an ordinary app (Termux) */
        if (Files.isSymbolicLink(Paths.get("/sys/class/net/lo")) && Files.isReadable(Paths.get("/sys/class/net/lo/mtu")))
            check("real /sys symlink into /sys/devices is read", !SysFiles.read("/sys/class/net/lo/mtu").equals(""));

        System.out.println(fails == 0 ? "sysreadtest: all ok" : "sysreadtest: " + fails + " failed");
        return fails;
    }
}
