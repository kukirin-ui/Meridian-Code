package meridian.phone.elevation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/** Core's typed operations: only named operations, only checked arguments; sysfs only through typed requests. */
public class OpsTest {
    static final Ops.Canon SAME = p -> p;
    static final String APP = "com.meridian.shell.gaming";

    static String run(String op, String... a) { return Ops.command(op, a, APP, SAME); }
    static Ops.Answer kernel(String op, String[] args, FakeKernel k, Kept o) throws java.io.IOException { return Ops.kernel(op, args, APP, k, o); }

    /** the helper's typed requests, on a map of files */
    static final class FakeKernel implements Ops.Kernel {
        final Map<String, String> files = new HashMap<>();
        final List<String> calls = new ArrayList<>();
        String stuck;   /* a file the kernel keeps at its own value */
        String unreadable; /* a file that exists but cannot be read back */
        public Ops.Answer read(String p) { calls.add("read " + p); if (p.equals(unreadable)) return new Ops.Answer(2, "", "not readable: " + p); String v = files.get(p); return v == null ? new Ops.Answer(2, "", "not a file: " + p) : new Ops.Answer(0, v + "\n", ""); }
        public Ops.Answer write(String p, String v) { calls.add("write " + p + " " + v); if (!files.containsKey(p)) return new Ops.Answer(2, "", "not a file: " + p); if (!p.equals(stuck)) files.put(p, v); return new Ops.Answer(0, "", ""); }
    }
    static final class Kept implements Ops.Originals {
        final Map<String, String> m = new HashMap<>();
        public String get(String p) { return m.get(p); }
        public void keep(String p, String v) { m.put(p, v); }
        public java.util.Set<String> paths() { return m.keySet(); }
    }

    @Test public void unknownAndFreeTextOperationsAreRefused() {
        for (String op : new String[] { "run", "shell", "sh -c id", "id", "", "GPU.INFO", "gpu.info; id" })
            assertThrows(op, Ops.Rejected.class, () -> run(op));
        assertThrows(Ops.Rejected.class, () -> Ops.command(null, new String[0], APP, SAME));
        assertThrows(Ops.Rejected.class, () -> kernel("run", new String[] { "id" }, new FakeKernel(), new Kept()));
    }

    @Test public void fixedOperationsTakeNoArguments() {
        assertTrue(run("gpu.info").startsWith("dumpsys gpu"));
        assertTrue(Ops.command("logs.collect", new String[0], Ops.CORE, SAME).startsWith("logcat -d -b all"));   /* Core and Parallel only */
        assertTrue(run("tune.probe").startsWith("echo TUNE_BEGIN\n") && run("tune.probe").endsWith("echo TUNE_END"));
        assertFalse(run("tune.probe").contains(" > /sys") || run("tune.probe").contains("echo 1 >"));
        assertThrows(Ops.Rejected.class, () -> run("tune.probe", "/sys/x"));
        assertThrows(Ops.Rejected.class, () -> run("gpu.info", "x"));
        assertThrows(Ops.Rejected.class, () -> Ops.command("logs.collect", new String[] { "; reboot" }, Ops.CORE, SAME));
    }

    @Test public void scriptCatalogIsScopedToItsOwningFamilyApp() {
        assertThrows(Ops.Rejected.class, () -> Ops.command("tune.profile", new String[] { "normal" }, "com.meridian.chat", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("doctor.wifiCycle", new String[0], "com.meridian.gaming", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("iso.stop", new String[0], "com.meridian.parallel", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("apps.stop", new String[] { "kill", "1", "1", "0" }, "com.meridian.nullcloud", SAME));
        for (String app : new String[] { "com.meridian.chat", "com.meridian.parallel", "com.meridian.shell.gaming" })   /* the pages with a Release RAM button */
            assertTrue(app, Ops.command("apps.stop", new String[] { "kill", "0", "1", "0" }, app, SAME).contains("STOPPED"));
        assertThrows(Ops.Rejected.class, () -> Ops.command("mode.apply", new String[] { "" }, Ops.PARALLEL, SAME));
        assertTrue(Ops.command("mode.apply", new String[] { "" }, Ops.CORE, SAME).contains("RUN_ANY_IN_BACKGROUND ignore"));
        assertTrue(Ops.command("mode.restore", new String[0], Ops.CORE, SAME).contains("RESTORE_PARTIAL"));
        assertTrue(Ops.command("tune.therm", new String[] { "3" }, Ops.GAMING, SAME).startsWith("set --"));
        assertTrue(Ops.command("tune.therm", new String[] { "3" }, Ops.PARALLEL, SAME).startsWith("set --"));
        assertTrue(Ops.command("doctor.wifiCycle", new String[0], Ops.PARALLEL, SAME).startsWith("set --"));
    }

    @Test public void logAndPackageInstallOperationsAreRestricted() {
        assertThrows(Ops.Rejected.class, () -> Ops.command("logs.collect", new String[0], "com.meridian.chat", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { "/sdcard/Download/a.apk" }, "com.meridian.gaming", SAME));
    }

    @Test public void sysfsAccessIsRestrictedToCoreGamingAndParallel() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put("/sys/a", "1");
        assertThrows(Ops.Rejected.class, () -> Ops.kernel("sysfs.read", new String[] { "/sys/a" }, "com.meridian.chat", k, o));
        assertThrows(Ops.Rejected.class, () -> Ops.kernel("sysfs.write", new String[] { "/sys/a", "2" }, "com.meridian.chat", k, o));
        assertEquals("0=1\n", Ops.kernel("sysfs.read", new String[] { "/sys/a" }, Ops.GAMING, k, o).out);
        assertEquals(0, Ops.kernel("sysfs.read", new String[] { "/sys/a" }, Ops.GAMING, k, o).exit);
        assertEquals("0=1\n", Ops.kernel("sysfs.read", new String[] { "/sys/a" }, Ops.PARALLEL, k, o).out);
        assertEquals("0=1\n", Ops.kernel("sysfs.read", new String[] { "/sys/a" }, Ops.CORE, k, o).out);
    }

    @Test public void dropCachesIsRestrictedToCoreGamingAndParallel() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put(Ops.DROP_CACHES, "0");   /* the file is there, as on the phone; the fake refuses a write to a missing one */
        assertThrows(Ops.Rejected.class, () -> Ops.kernel("vm.dropCaches", new String[0], "com.meridian.chat", k, o));
        assertEquals("NOW=done\n", Ops.kernel("vm.dropCaches", new String[0], Ops.GAMING, k, o).out);
        assertEquals("NOW=done\n", Ops.kernel("vm.dropCaches", new String[0], Ops.PARALLEL, k, o).out);
    }

    @Test public void sysfsIsNeverACommand() {
        for (String op : new String[] { "sysfs.read", "sysfs.write", "sysfs.restore" }) {
            assertTrue(Ops.typed(op));
            assertThrows(op, Ops.Rejected.class, () -> run(op, "/sys/a"));
        }
        assertFalse(Ops.typed("gpu.info"));
    }

    @Test public void pathsOutsideSysAndProcSysNeverReachTheHelper() throws Exception {
        FakeKernel k = new FakeKernel();
        for (String bad : new String[] { "/data/system/x", "/sys/", "/proc/1/mem", "/proc/sysrq-trigger", "sys/kernel/x", "relative" }) {
            assertThrows(bad, Ops.Rejected.class, () -> kernel("sysfs.read", new String[] { bad }, k, new Kept()));
            assertThrows(bad, Ops.Rejected.class, () -> kernel("sysfs.write", new String[] { bad, "1" }, k, new Kept()));
        }
        assertTrue(k.calls.isEmpty());
    }

    @Test public void badValuesNeverReachTheHelper() throws Exception {
        FakeKernel k = new FakeKernel();
        k.files.put("/proc/sys/vm/swappiness", "60");
        for (String bad : new String[] { "", " 1", "1 ", "a'b", "a\"b", "$(id)", "\u0060id\u0060", "a;b", "a|b", "a>b", "a\nb", "a\\b", "x".repeat(65) })
            assertThrows(bad, Ops.Rejected.class, () -> kernel("sysfs.write", new String[] { "/proc/sys/vm/swappiness", bad }, k, new Kept()));
        assertTrue(k.calls.isEmpty());
    }

    @Test public void aWriteKeepsTheOriginalOnceWritesAndReadsBack() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put("/proc/sys/vm/swappiness", "60");
        Ops.Answer a = kernel("sysfs.write", new String[] { "/proc/sys/vm/swappiness", "100" }, k, o);
        assertEquals(0, a.exit);
        assertEquals("NOW=100\n", a.out);
        assertEquals("60", o.get("/proc/sys/vm/swappiness"));
        kernel("sysfs.write", new String[] { "/proc/sys/vm/swappiness", "10" }, k, o);
        assertEquals("60", o.get("/proc/sys/vm/swappiness"));   /* the first original stays */
        Ops.Answer back = kernel("sysfs.restore", new String[] { "/proc/sys/vm/swappiness" }, k, o);
        assertEquals("NOW=60\n", back.out);
        assertEquals("60", k.files.get("/proc/sys/vm/swappiness"));
    }

    @Test public void aValueTheKernelDoesNotKeepIsReported() throws Exception {
        FakeKernel k = new FakeKernel(); k.files.put("/sys/kernel/gpu/gpu_max_clock", "900000"); k.stuck = "/sys/kernel/gpu/gpu_max_clock";
        Ops.Answer a = kernel("sysfs.write", new String[] { "/sys/kernel/gpu/gpu_max_clock", "800000" }, k, new Kept());
        assertEquals(1, a.exit);
        assertEquals("NOW=900000\nMERIDIAN_REFUSED /sys/kernel/gpu/gpu_max_clock\n", a.out);
    }

    @Test public void noWriteWhenTheOriginalCannotBeKept() throws Exception {
        FakeKernel k = new FakeKernel();
        Ops.Answer a = kernel("sysfs.write", new String[] { "/sys/missing", "1" }, k, new Kept());
        assertEquals(2, a.exit);
        assertTrue(a.out.startsWith("MERIDIAN_NOACCESS"));
        assertEquals(List.of("read /sys/missing"), k.calls);
    }

    @Test public void readsNumberEachPathAndSayWhatFailed() throws Exception {
        FakeKernel k = new FakeKernel(); k.files.put("/sys/a/b", "1");
        Ops.Answer a = kernel("sysfs.read", new String[] { "/sys/a/b", "/proc/sys/c" }, k, new Kept());
        assertEquals("0=1\n1=\n", a.out);
        assertTrue(a.err.contains("not a file: /proc/sys/c"));
        assertEquals(2, a.exit);
        String[] many = new String[33];
        for (int i = 0; i < many.length; i++) many[i] = "/sys/a/" + i;
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.read", many, k, new Kept()));
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.read", new String[0], k, new Kept()));
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.read", new String[] { null }, k, new Kept()));
    }

    @Test public void restoreWithoutAKeptValueOnlyReads() throws Exception {
        FakeKernel k = new FakeKernel(); k.files.put("/sys/a", "5");
        assertEquals("NOW=5\n", kernel("sysfs.restore", new String[] { "/sys/a" }, k, new Kept()).out);
        assertEquals(List.of("read /sys/a"), k.calls);
    }

    @Test public void resetAllWritesEveryKeptOriginalBack() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put("/sys/a", "1"); k.files.put("/proc/sys/b", "2"); k.files.put("/sys/c", "3");
        kernel("sysfs.write", new String[] { "/sys/a", "10" }, k, o);
        kernel("sysfs.write", new String[] { "/proc/sys/b", "20" }, k, o);
        k.stuck = "/sys/a"; k.files.remove("/proc/sys/b"); k.files.put("/proc/sys/b", "20");
        Ops.Answer all = kernel("sysfs.restoreAll", new String[0], k, o);
        assertEquals("2", k.files.get("/proc/sys/b"));
        assertEquals("3", k.files.get("/sys/c"));   /* never changed, never touched */
        assertEquals(1, all.exit);
        assertTrue(all.out.endsWith("NOW=partial\n"));
        assertTrue(all.out.contains("MERIDIAN_REFUSED /sys/a"));
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.restoreAll", new String[] { "/sys/a" }, k, o));
    }

    @Test public void readBackFailureAndMismatchAreNonZero() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put("/sys/a", "1");
        k.stuck = "/sys/a";
        Ops.Answer mismatch = kernel("sysfs.write", new String[] { "/sys/a", "2" }, k, o);
        assertEquals(1, mismatch.exit);
        assertTrue(mismatch.out.contains("MERIDIAN_REFUSED /sys/a"));
        k.unreadable = "/sys/a";
        Ops.Answer unreadable = kernel("sysfs.restore", new String[] { "/sys/a" }, k, o);
        assertEquals(2, unreadable.exit);
        assertTrue(unreadable.out.contains("MERIDIAN_NOACCESS /sys/a"));
    }

    @Test public void writeAllWritesEachPairInOrderAndKeepsEachOriginal() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        k.files.put("/sys/p0/scaling_min_freq", "400"); k.files.put("/sys/p0/scaling_max_freq", "2000"); k.files.put("/sys/g/max", "900");
        k.stuck = "/sys/g/max";
        Ops.Answer a = kernel("sysfs.writeAll", new String[] { "/sys/p0/scaling_min_freq", "1500", "/sys/p0/scaling_max_freq", "1500", "/sys/g/max", "700" }, k, o);
        assertEquals(1, a.exit);
        assertEquals("MERIDIAN_REFUSED /sys/g/max\nNOW=partial\n", a.out);
        assertEquals("400", o.get("/sys/p0/scaling_min_freq"));
        assertEquals("900", o.get("/sys/g/max"));
        assertEquals("write /sys/p0/scaling_min_freq 1500", k.calls.get(1));
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.writeAll", new String[] { "/sys/a" }, k, o));
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.writeAll", new String[] { "/sys/a", "1", "/data/x", "1" }, k, o));
        int before = k.calls.size();
        assertThrows(Ops.Rejected.class, () -> kernel("sysfs.writeAll", new String[] { "/sys/a", "1", "/sys/b", "1; reboot" }, k, o));
        assertEquals("nothing is written when one pair is wrong", before, k.calls.size());
    }

    @Test public void dropCachesWritesThreeOnlyAndSaysWhenRefused() throws Exception {
        FakeKernel k = new FakeKernel(); Kept o = new Kept();
        assertEquals("MERIDIAN_REFUSED /proc/sys/vm/drop_caches\n", Ops.kernel("vm.dropCaches", new String[0], Ops.PARALLEL, k, o).out);
        k.files.put("/proc/sys/vm/drop_caches", "");
        assertEquals("NOW=done\n", Ops.kernel("vm.dropCaches", new String[0], Ops.PARALLEL, k, o).out);
        assertEquals(List.of("write /proc/sys/vm/drop_caches 3", "write /proc/sys/vm/drop_caches 3"), k.calls);
        assertTrue(o.paths().isEmpty());
        assertThrows(Ops.Rejected.class, () -> Ops.kernel("vm.dropCaches", new String[] { "1" }, Ops.PARALLEL, k, o));
    }

    @Test public void installsOnlyApksFromTheAllowedFoldersAsTheCaller() {
        assertEquals("pm install -r -i com.meridian.parallel '/storage/emulated/0/Download/Meridian/meridian-core-4.0.0.apk' 2>&1 | tail -n 2",
            Ops.command("pm.install", new String[] { "/storage/emulated/0/Download/Meridian/meridian-core-4.0.0.apk" }, Ops.PARALLEL, SAME));
        for (String bad : new String[] { "/data/data/x/a.apk", "/storage/emulated/0/a.zip", "/storage/emulated/0/../../data/a.apk", "/storage/emulated/0/a'.apk",
            "/storage/emulated/0/$(id).apk", "relative.apk", "/storage/emulated/0/a.apk; reboot" })
            assertThrows(bad, Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { bad }, Ops.PARALLEL, SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { "/sdcard/a.apk" }, "uid:2000", SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("pm.install", new String[] { "/sdcard/a.apk" }, Ops.PARALLEL, p -> "/data/app/a.apk"));
    }

    @Test(timeout = 30000) public void onlyParallelIsGivenItsTwoVmPermissions() {
        assertEquals(Ops.VM_GRANT, Ops.command("vm.grant", new String[0], "com.meridian.parallel", SAME));
        assertEquals(Ops.VM_REVOKE, Ops.command("vm.revoke", new String[0], "com.meridian.parallel", SAME));
        assertTrue("revoke must attempt both permissions and report partial failure", Ops.VM_REVOKE.contains("pm revoke com.meridian.parallel android.permission.MANAGE_VIRTUAL_MACHINE || r1=$?") && Ops.VM_REVOKE.contains("pm revoke com.meridian.parallel android.permission.USE_CUSTOM_VIRTUAL_MACHINE || r2=$?") && Ops.VM_REVOKE.contains("echo NOW=revoked") && Ops.VM_REVOKE.contains("echo NOW=failed; exit 1"));
        assertTrue(Ops.VM_GRANT.contains("MANAGE_VIRTUAL_MACHINE") && Ops.VM_GRANT.contains("USE_CUSTOM_VIRTUAL_MACHINE"));
        assertTrue("a failed second grant must revoke both permissions", Ops.VM_GRANT.contains("echo NOW=granted || {") && Ops.VM_GRANT.contains("pm revoke com.meridian.parallel android.permission.MANAGE_VIRTUAL_MACHINE") && Ops.VM_GRANT.contains("pm revoke com.meridian.parallel android.permission.USE_CUSTOM_VIRTUAL_MACHINE") && Ops.VM_GRANT.contains("echo NOW=failed; exit 1"));
        for (String caller : new String[] { APP, "com.meridian.chat", "uid:2000", null })
            assertThrows(String.valueOf(caller), Ops.Rejected.class, () -> Ops.command("vm.grant", new String[0], caller, SAME));
        assertThrows(Ops.Rejected.class, () -> Ops.command("vm.grant", new String[] { "android.permission.WRITE_SECURE_SETTINGS" }, "com.meridian.parallel", SAME));
    }
}
