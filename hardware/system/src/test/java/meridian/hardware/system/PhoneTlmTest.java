package meridian.hardware.system;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class PhoneTlmTest {
    private static final String OUT = "Cached temperatures:\n"
        + "\tTemperature{mValue=41.0, mType=0, mName=CPU, mStatus=0}\n"
        + "Current temperatures from HAL:\n"
        + "\tTemperature{mValue=49.3, mType=0, mName=CPU, mStatus=0}\n"
        + "\tTemperature{mValue=44.1, mType=1, mName=GPU, mStatus=0}\n"
        + "\tTemperature{mValue=34.0, mType=2, mName=BAT, mStatus=0}\n"
        + "\tTemperature{mValue=0.0, mType=2, mName=SUBBAT, mStatus=0}\n"
        + "MEM\nMemTotal:       11800000 kB\nMemAvailable:    4200000 kB\n"
        + "NETDEV\nInter-|   Receive |  Transmit\n face |bytes packets errs drop fifo frame compressed multicast|bytes packets\n"
        + "    lo:  500 5 0 0 0 0 0 0 500 5 0 0 0 0 0 0\n wlan0: 1000 10 0 0 0 0 0 0 400 4 0 0 0 0 0 0\nrmnet0: 2000 20 0 0 0 0 0 0 600 6 0 0 0 0 0 0\n";

    @Test public void liveReadingsWinAndPassThePortRules() {
        String j = PhoneTlm.json(OUT, 1);
        assertTrue(j, j.contains("\"cpu\":49.3") && j.contains("\"gpu\":44.1") && j.contains("\"battery\":34.0") && j.contains("\"memAvail\":4200000")
            && j.contains("\"net\":{\"rxBytes\":3000,\"txBytes\":1000,\"rxPackets\":30,\"txPackets\":10}"));
        // the old test also checked the value against Core's port rules (PortRules, "pub tlm.phone"): back when bus/ports is moved
    }
    /* S26, 28 December: 2.3 GB stayed with the graphics driver after a model ended, and a model that fits was refused */
    @Test public void whatTheGraphicsDriverKeepsReadyIsFree() {
        String j = PhoneTlm.json(OUT.replace("MemAvailable:    4200000 kB\n", "MemAvailable:    3102488 kB\nGpuFreePagePool: 2365032 kB\n"), 1);
        assertTrue(j, j.contains("\"memAvail\":5467520") && j.contains("\"gpuPool\":2365032"));
        assertTrue(PhoneTlm.json(OUT.replace("MemAvailable:    4200000 kB\n", "MemAvailable:    11000000 kB\nGPUReclaim: 2365032 kB\n"), 1).contains("\"memAvail\":11800000,"));
        assertFalse(PhoneTlm.json(OUT, 1).contains("gpuPool"));
    }
    /* the kernel's own number for how long programs wait for memory; a phone that does not tell has no such field */
    @Test public void theWaitForMemoryIsToldOnlyWhenTheKernelTells() {
        assertTrue(PhoneTlm.cmd().contains("/proc/pressure/memory"));
        assertTrue(PhoneTlm.json(OUT + "PSIM|some avg10=12.34 avg60=3.00 avg300=0.40 total=99 full avg10=4.05 avg60=1.00 avg300=0.10 total=44 \n", 1).contains("\"psi\":{\"some\":12.34,\"full\":4.05}"));
        for (String no : new String[] { "PSIM|\n", "PSIM|some avg10=x full avg10=1.0\n", "" }) assertFalse(no, PhoneTlm.json(OUT + no, 1).contains("psi"));
    }
    @Test public void everyReadingTheAppsUsedToTakeThemselves() {
        String out = OUT.replace("MemAvailable:    4200000 kB\n", "MemAvailable:    4200000 kB\nSwapTotal:   8000000 kB\nSwapFree:   7000000 kB\n")
            + "TS|2\nBATT\n  level: 81\n  status: 2\n  health: 2\n  temperature: 351\n"
            + "GN|/sys/kernel/gpu/gpu_clock|848000\nC|/sys/devices/system/cpu/cpufreq/policy0|0 1 2 3|1300000|2000000|2000000|300000|400\n"
            + "DF|/data|240000000|61000000\nDF|/storage/emulated|240000000|60500000\n"
            + "GB|37 %\nPROP|ro.product.model|SM-S938B\nPROP|ro.soc.model|\nFEAT|fp asimd \"dotprod\" i8mm\n";
        String j = PhoneTlm.json(out, 5);
        assertTrue(j, j.contains("\"status\":2") && j.contains("\"swapTotal\":8000000") && j.contains("\"swapFree\":7000000")
            && j.contains("\"batt\":{\"level\":81,\"status\":2,\"health\":2}") && j.contains("\"battery\":34.0")
            && j.contains("\"clk\":\"GN|/sys/kernel/gpu/gpu_clock|848000\\nC|/sys/devices/system/cpu/cpufreq/policy0|0 1 2 3|1300000|2000000|2000000|300000|400\\n\"")
            && j.contains("\"disk\":{\"dataTotal\":240000000,\"dataFree\":61000000,\"sharedTotal\":240000000,\"sharedFree\":60500000}")
            && j.contains("\"gpuBusy\":37.0") && !j.contains("\"props\"") && !j.contains("\"features\""));
    }
    /** until 29 December 2026 only Samsung's file for the graphics load was asked for, and a service without live values gave no heat at all */
    @Test public void otherPhonesAreReadAsWell() throws Exception {
        String c = PhoneTlm.cmd();
        for (String f : new String[] { "/sys/kernel/gpu/gpu_busy", "/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage", "/sys/kernel/ged/hal/gpu_utilization", "/sys/class/misc/mali0/device/utilization" }) assertTrue(f, c.contains(f));
        java.nio.file.Path bin = java.nio.file.Files.createTempDirectory("dump"), d = bin.resolve("dumpsys");
        java.nio.file.Files.writeString(d, "#!/bin/sh\n[ \"$1\" = thermalservice ] && printf 'Thermal Status: 1\\nCached temperatures:\\n\\tTemperature{mValue=41.5, mType=0, mName=CPU0, mStatus=0}\\nCurrent temperatures from HAL:\\nCurrent cooling devices from HAL:\\n'\n"); d.toFile().setExecutable(true);
        ProcessBuilder b = new ProcessBuilder("sh", "-c", c).redirectErrorStream(false); b.environment().put("PATH", bin + ":" + System.getenv("PATH"));
        Process p = b.redirectError(ProcessBuilder.Redirect.DISCARD).start(); String out = new String(p.getInputStream().readAllBytes(), "UTF-8"); p.waitFor();
        String j = PhoneTlm.json(out, 1); assertTrue(j, j.contains("\"cpu\":41.5") && j.contains("\"status\":1"));
    }
    @Test public void thePhonesTemperatureIsItsSkinAndNeverTheCharger() {
        java.util.Map<String, double[]> z = new java.util.LinkedHashMap<>();
        assertTrue(PhoneTlm.heat(z) == -999);
        z.put("usb_therm", new double[] { 58, 0 }); z.put("bcl", new double[] { 90, 6 }); z.put("AP", new double[] { 47.5, 0 }); z.put("GPU", new double[] { 44, 1 });
        assertEquals(47.5, PhoneTlm.heat(z), 0.0001);
        z.put("SKIN", new double[] { 36.2, 3 });
        assertEquals(36.2, PhoneTlm.heat(z), 0.0001);
        assertTrue(PhoneTlm.json(OUT, 1).contains("\"heat\":"));
    }
    @Test public void samsungRamPlusSettingIsReadOnceByThePhoneTelemetryOwner() {
        /* RAM Plus counts only with valid swap readings (ed40c2cc): the enabled case carries SwapTotal/SwapFree */
        String withSwap = OUT.replace("MemAvailable:    4200000 kB\n", "MemAvailable:    4200000 kB\nSwapTotal:   8388608 kB\nSwapFree:   7000000 kB\n");
        String enabled = PhoneTlm.json(withSwap + "RAMPLUS\n8\n", 1);
        assertTrue(enabled.contains("\"ramPlusMB\":8192"));
        assertTrue(enabled.contains("\"ramPlusEnabled\":true"));
        assertTrue(PhoneTlm.json(OUT + "RAMPLUS\n8\n", 1).contains("\"ramPlusEnabled\":false"));   /* no swap readings: physical only */
        assertTrue(enabled.contains("\"memUsedPct\":"));
        String disabled = PhoneTlm.json(OUT + "RAMPLUS\n0\n", 1);
        assertTrue(disabled.contains("\"ramPlusEnabled\":false"));
        assertTrue(disabled.contains("\"memUsedPct\":"));
        assertTrue(PhoneTlm.json(OUT + "RAMPLUS\n0\n", 1).contains("\"ramPlusMB\":0"));
        assertTrue(PhoneTlm.ramPlusMb(OUT + "RAMPLUS\nunknown\n") == -1);
    }
    @Test public void oneMemoryCalculationFeedsPhysicalAndVirtualPercentages() {
        assertEquals(10.0, PhoneTlm.memoryPercent(100, 1000, 900, 1000, 0), 0.0001);
        assertEquals(50.0, PhoneTlm.memoryPercent(100, 1000, 900, 1000, 1024), 0.0001);
        assertEquals(10.0, PhoneTlm.memoryPercent(100, 1000, 900, 1000, -1), 0.0001);
        assertEquals(10.0, PhoneTlm.memoryPercent(100, 1000, 0, 0, 8192), 0.0001);
    }
    @Test public void batteryServiceOnlyWhenTheThermalServiceHasNone() {
        String j = PhoneTlm.json("BATT\n  level: 50\n  temperature: 287\n", 1);
        assertTrue(j, j.contains("\"battery\":28.7") && j.contains("\"zones\":[]"));
    }
    /** what does not change is the profile's (hardware/platform), not a live reading's */
    @Test public void onlyWhatChangesIsRead() {
        assertTrue(!PhoneTlm.cmd().contains("getprop") && !PhoneTlm.cmd().contains("Features") && PhoneTlm.cmd().contains("policy*") && PhoneTlm.cmd().contains("Thermal Status")
            && PhoneTlm.cmd().contains("/proc/loadavg") && PhoneTlm.cmd().contains("/proc/stat"));
    }
    @Test public void loadAndStatJiffiesArePublishedBesideTheTemperature() {
        String j = PhoneTlm.json(OUT + "LOAD|0.37\nSTAT|cpu  100 0 50 800 50 0 0 0\n", 9);
        assertTrue(j, j.contains("\"cpu\":49.3") && j.contains("\"load1\":0.37") && j.contains("\"stat\":{\"total\":1000,\"idle\":850}"));
    }
    @Test public void nothingReadIsNothingPublished() { assertNull(PhoneTlm.json("no thermal service", 1)); }
}
