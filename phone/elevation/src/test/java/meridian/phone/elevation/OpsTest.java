package meridian.phone.elevation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import org.junit.Test;

/** Core's typed operations: only named operations, only checked arguments, nothing that can leave its quotes. */
public class OpsTest {
    static final Ops.Canon SAME = p -> p;
    static final String APP = "com.meridian.gaming";

    static String run(String op, String... a) { return Ops.command(op, a, APP, SAME); }

    @Test public void unknownAndFreeTextOperationsAreRefused() {
        for (String op : new String[] { "run", "shell", "sh -c id", "id", "", "GPU.INFO", "gpu.info; id" })
            assertThrows(op, Ops.Rejected.class, () -> run(op));
        assertThrows(Ops.Rejected.class, () -> Ops.command(null, new String[0], APP, SAME));
    }

    @Test public void fixedOperationsTakeNoArguments() {
        assertTrue(run("gpu.info").startsWith("dumpsys gpu"));
        assertTrue(run("logs.collect").startsWith("logcat -d -b all"));
        assertTrue(run("tune.probe").startsWith("echo TUNE_BEGIN\n") && run("tune.probe").endsWith("echo TUNE_END"));
        assertFalse(run("tune.probe").contains(" > /sys") || run("tune.probe").contains("echo 1 >"));
        assertThrows(Ops.Rejected.class, () -> run("tune.probe", "/sys/x"));
        assertThrows(Ops.Rejected.class, () -> run("gpu.info", "x"));
        assertThrows(Ops.Rejected.class, () -> run("logs.collect", "; reboot"));
    }

    @Test public void pathsMustStayUnderSysOrProcSys() {
        for (String ok : new String[] { "/sys/class/kgsl/kgsl-3d0/max_gpuclk", "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor", "/proc/sys/vm/swappiness", "/sys/kernel/gpu/gpu_max_clock" })
            assertEquals(ok, Ops.sysPath(ok, SAME));
        for (String bad : new String[] { "/data/system/x", "/sys", "/sys/", "/proc/1/mem", "/proc/sysrq-trigger", "sys/kernel/x", "/sys/../data/x",
            "/sys/kernel/./x", "/sys/kernel//x", "/sys/kernel/x/", "/sys/kernel/x y", "/sys/kernel/x'y", "/sys/kernel/$(id)", "/sys/kernel/x;id",
            "/sys/kernel/x\ny", "/sys/kernel/\u0060id\u0060", "/sys/kernel/x\"y", "/sys/kernel/x\\y", null })
            assertThrows(String.valueOf(bad), Ops.Rejected.class, () -> Ops.sysPath(bad, SAME));
    }

    @Test public void aLinkOutOfTheRootsIsRefused() {
        Ops.Canon out = p -> "/data/local/tmp/evil";
        assertThrows(Ops.Rejected.class, () -> Ops.sysPath("/sys/class/x/link", out));
        Ops.Canon broken = p -> { throw new IOException("gone"); };
        assertThrows(Ops.Rejected.class, () -> Ops.sysPath("/sys/class/x", broken));
        assertEquals("/sys/devices/platform/gpu/max", Ops.sysPath("/sys/class/kgsl/max", p -> "/sys/devices/platform/gpu/max"));
    }

    @Test public void valuesAreShortAndPlain() {
        for (String ok : new String[] { "1", "performance", "800000", "0-3", "schedutil", "1:2,3", "0 1" }) assertEquals(ok, Ops.value(ok));
        for (String bad : new String[] { "", " 1", "1 ", "a'b", "a\"b", "$(id)", "\u0060id\u0060", "a;b", "a|b", "a>b", "a\nb", "a\\b", "x".repeat(65), null })
            assertThrows(String.valueOf(bad), Ops.Rejected.class, () -> Ops.value(bad));
    }

    @Test public void writesKeepTheOriginalWriteAndReadBack() {
        String c = run("sysfs.write", "root", "/sys/kernel/gpu/gpu_max_clock", "800000");
        assertTrue(c.startsWith("R(){ su -c \"$1\"; }\n"));
        assertTrue(c.contains("R 'cat /sys/kernel/gpu/gpu_max_clock' > \"$O/_sys_kernel_gpu_gpu_max_clock\""));
        assertTrue(c.contains(Ops.write("/sys/kernel/gpu/gpu_max_clock", "800000")));
        assertEquals("R 'echo 800000 > /sys/kernel/gpu/gpu_max_clock'\n", Ops.write("/sys/kernel/gpu/gpu_max_clock", "800000"));
        assertTrue(c.contains("echo 'MERIDIAN_REFUSED /sys/kernel/gpu/gpu_max_clock'"));
        assertTrue(run("sysfs.write", "shell", "/proc/sys/vm/swappiness", "60").startsWith("R(){ sh -c \"$1\"; }\n"));
        assertThrows(Ops.Rejected.class, () -> run("sysfs.write", "admin", "/proc/sys/vm/swappiness", "60"));
        assertThrows(Ops.Rejected.class, () -> run("sysfs.write", "root", "/proc/sys/vm/swappiness"));
        assertThrows(Ops.Rejected.class, () -> run("sysfs.write", "root", "/proc/sys/vm/swappiness", "60; reboot"));
    }

    @Test public void restoreChecksTheKeptValueBeforeWritingIt() {
        String c = run("sysfs.restore", "shell", "/proc/sys/vm/swappiness");
        assertTrue(c.contains("O=\"$HOME/.meridian/tuning-orig\""));
        assertTrue(c.contains("case \"$v\" in *[!A-Za-z0-9_.,:@+\\ -]*|'') echo 'MERIDIAN_REFUSED /proc/sys/vm/swappiness';;"));
    }

    @Test public void readsNumberEachPath() {
        String c = run("sysfs.read", "shell", "/sys/a/b", "/proc/sys/c");
        assertTrue(c.contains("echo \"0=$(R 'cat /sys/a/b' 2>/dev/null)\""));
        assertTrue(c.contains("echo \"1=$(R 'cat /proc/sys/c' 2>/dev/null)\""));
        String[] many = new String[34];
        many[0] = "shell";
        for (int i = 1; i < many.length; i++) many[i] = "/sys/a/" + i;
        assertThrows(Ops.Rejected.class, () -> run("sysfs.read", many));
        assertThrows(Ops.Rejected.class, () -> run("sysfs.read", "shell"));
    }

    @Test public void installsOnlyApksFromTheAllowedFoldersAsTheCaller() {
        assertEquals("pm install -r -i com.meridian.gaming '/storage/emulated/0/Download/Meridian/meridian-core-4.0.0.apk' 2>&1 | tail -n 2",
            run("pm.install", "/storage/emulated/0/Download/Meridian/meridian-core-4.0.0.apk"));
        for (String bad : new String[] { "/data/data/x/a.apk", "/storage/emulated/0/a.zip", "/storage/emulated/0/../../data/a.apk", "/storage/emulated/0/a'.apk",
            "/storage/emulated/0/$(id).apk", "relative.apk", "/storage/emulated/0/a.apk; reboot" })
            assertThrows(bad, Ops.Rejected.class, () -> run("pm.install", bad));
        assertThrows(Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { "/sdcard/a.apk" }, "uid:2000", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { "/sdcard/a.apk" }, APP, p -> "/data/app/a.apk"));
    }

    @Test public void missingArgumentsAreRefused() {
        assertThrows(Ops.Rejected.class, () -> run("sysfs.read", "shell", null));
        assertFalse(Ops.under("/proc/sys"));
    }
}
