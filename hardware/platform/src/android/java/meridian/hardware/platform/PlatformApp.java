package meridian.hardware.platform;

import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.ConfigurationInfo;
import android.content.pm.FeatureInfo;
import android.content.pm.PackageManager;
import android.hardware.display.DisplayManager;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.os.Build;
import android.view.Display;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * The app-level read for {@link Platform#build}: Android's own answers and the kernel files any app may open, in the same
 * tagged sections the shell's read uses, getprop included (the properties an app may read). Nothing here needs a
 * permission or the shell. Core calls it; no other app does.
 */
public final class PlatformApp {
    private PlatformApp() { }

    /** the build fingerprint and the security patch: with the read level, what the profile's key rests on */
    public static String fingerprint() { return Build.FINGERPRINT == null ? "" : Build.FINGERPRINT; }
    public static String patch() { return Build.VERSION.SECURITY_PATCH == null ? "" : Build.VERSION.SECURITY_PATCH; }

    public static String read(Context c) {
        StringBuilder b = new StringBuilder("==SRC app\n==APP\n");
        kv(b, "model", Build.MODEL); kv(b, "manufacturer", Build.MANUFACTURER); kv(b, "brand", Build.BRAND);
        kv(b, "device", Build.DEVICE); kv(b, "product", Build.PRODUCT); kv(b, "board", Build.BOARD); kv(b, "hardware", Build.HARDWARE);
        kv(b, "bootloader", Build.BOOTLOADER);
        try { kv(b, "radio", Build.getRadioVersion()); } catch (Throwable t) { android.util.Log.w("hardware.platform", "the radio version was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        kv(b, "display", Build.DISPLAY); kv(b, "fingerprint", Build.FINGERPRINT); kv(b, "type", Build.TYPE);
        kv(b, "release", Build.VERSION.RELEASE); kv(b, "sdk", String.valueOf(Build.VERSION.SDK_INT)); kv(b, "patch", Build.VERSION.SECURITY_PATCH);
        if (Build.VERSION.SDK_INT >= 31) {
            kv(b, "socMaker", Build.SOC_MANUFACTURER); kv(b, "socModel", Build.SOC_MODEL);
            kv(b, "mpc", String.valueOf(Build.VERSION.MEDIA_PERFORMANCE_CLASS));
        }
        kv(b, "abis", Build.SUPPORTED_ABIS == null ? "" : String.join(",", Build.SUPPORTED_ABIS));
        kv(b, "cores", String.valueOf(Runtime.getRuntime().availableProcessors()));
        try {
            ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
            ConfigurationInfo ci = am.getDeviceConfigurationInfo();
            if (ci != null) kv(b, "glEs", "0x" + Integer.toHexString(ci.reqGlEsVersion));
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo(); am.getMemoryInfo(mi);
            kv(b, "ramTotal", String.valueOf(mi.totalMem));
            kv(b, "lowRam", am.isLowRamDevice() ? "yes" : "no");
            kv(b, "memClass", String.valueOf(am.getMemoryClass())); kv(b, "largeMemClass", String.valueOf(am.getLargeMemoryClass()));
        } catch (Throwable t) { android.util.Log.w("hardware.platform", "a device fact was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            for (FeatureInfo f : c.getPackageManager().getSystemAvailableFeatures()) {
                if (f.name == null) continue;
                if (PackageManager.FEATURE_VULKAN_HARDWARE_VERSION.equals(f.name)) kv(b, "vkVersion", "0x" + Integer.toHexString(f.version));
                else if (PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL.equals(f.name)) kv(b, "vkLevel", String.valueOf(f.version));
                else if (PackageManager.FEATURE_VULKAN_HARDWARE_COMPUTE.equals(f.name)) kv(b, "vkCompute", String.valueOf(f.version));
            }
        } catch (Throwable t) { android.util.Log.w("hardware.platform", "a device fact was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try { kv(b, "avf", c.getPackageManager().hasSystemFeature("android.software.virtualization_framework") ? "yes" : "no"); } catch (Throwable t) { android.util.Log.w("hardware.platform", "virtual machines were not asked about", t); }
        try { kv(b, "pageBytes", String.valueOf(android.system.Os.sysconf(android.system.OsConstants._SC_PAGESIZE))); } catch (Throwable t) { android.util.Log.w("hardware.platform", "the page size was not read", t); }
        display(b, c);
        props(b);
        file(b, "CPUINFO", "/proc/cpuinfo", "^(processor|CPU implementer|CPU part|CPU variant|Features|Hardware).*");
        policies(b);
        file(b, "MEM", "/proc/meminfo", "^(MemTotal|SwapTotal):.*");
        file(b, "KERNEL", "/proc/version", null);
        codecs(b);
        return b.append("==END\n").toString();
    }

    /** getprop as this app: the build's names and versions are readable without the shell (Platform keeps only its list) */
    private static void props(StringBuilder b) {
        try {
            Process p = new ProcessBuilder("/system/bin/getprop").redirectErrorStream(true).start();
            StringBuilder s = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new java.io.InputStreamReader(p.getInputStream()))) {
                String l; int n = 0; while ((l = r.readLine()) != null && n++ < 4000) if (l.startsWith("[ro.")) s.append(l).append('\n');
            }
            if (!p.waitFor(3, java.util.concurrent.TimeUnit.SECONDS)) p.destroy();
            if (s.length() > 0) b.append("==PROPS\n").append(s);
        } catch (Throwable t) { android.util.Log.w("hardware.platform", "the command did not run", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    private static void kv(StringBuilder b, String k, String v) {
        if (v == null) return;
        v = v.replace('\n', ' ').trim();
        if (!v.isEmpty() && !"unknown".equalsIgnoreCase(v)) b.append(k).append('=').append(v).append('\n');
    }

    private static void display(StringBuilder b, Context c) {
        try {
            DisplayManager dm = (DisplayManager) c.getSystemService(Context.DISPLAY_SERVICE);
            Display d = dm.getDisplay(Display.DEFAULT_DISPLAY);
            if (d == null) return;
            Display.Mode m = d.getMode();
            int w = m.getPhysicalWidth(), h = m.getPhysicalHeight();
            kv(b, "screen", Math.min(w, h) + " x " + Math.max(w, h));
            kv(b, "dpi", String.valueOf(c.getResources().getDisplayMetrics().densityDpi));
            Set<String> hz = new LinkedHashSet<>();
            for (Display.Mode x : d.getSupportedModes()) if (x.getPhysicalWidth() == w && x.getPhysicalHeight() == h) hz.add(String.valueOf(Math.round(x.getRefreshRate())));
            kv(b, "refresh", String.join(", ", hz));
            Display.HdrCapabilities hc = d.getHdrCapabilities();
            if (hc != null) {
                Set<String> t = new LinkedHashSet<>();
                for (int x : hc.getSupportedHdrTypes()) t.add(x == 1 ? "Dolby Vision" : x == 2 ? "HDR10" : x == 3 ? "HLG" : x == 4 ? "HDR10+" : "type " + x);
                kv(b, "hdr", String.join(", ", t));
            }
        } catch (Throwable t) { android.util.Log.w("hardware.platform", "a device fact was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    private static void file(StringBuilder b, String sec, String path, String keep) {
        StringBuilder s = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new FileReader(path))) {
            String l; int n = 0;
            while ((l = r.readLine()) != null && n < 400) { if (keep == null || l.matches(keep)) { s.append(l).append('\n'); n++; } }
        } catch (Throwable t) { return; }
        if (s.length() > 0) b.append("==").append(sec).append('\n').append(s);
    }

    private static String one(String path) {
        try (BufferedReader r = new BufferedReader(new FileReader(path))) { String l = r.readLine(); return l == null ? "" : l.trim(); } catch (Throwable t) { return ""; }
    }

    private static void policies(StringBuilder b) {
        File[] ps = new File("/sys/devices/system/cpu/cpufreq").listFiles();
        if (ps == null) return;
        java.util.Arrays.sort(ps);
        StringBuilder s = new StringBuilder();
        for (File p : ps) {
            if (!p.getName().startsWith("policy")) continue;
            String rel = one(p + "/related_cpus"); if (rel.isEmpty()) continue;
            String first = rel.split("\\s+")[0];
            s.append(p).append('|').append(rel).append('|').append(one(p + "/cpuinfo_min_freq")).append('|').append(one(p + "/cpuinfo_max_freq"))
                .append('|').append(one(p + "/scaling_governor")).append('|').append(one("/sys/devices/system/cpu/cpu" + first + "/cpu_capacity")).append('\n');
        }
        if (s.length() > 0) b.append("==POLICY\n").append(s);
    }

    private static void codecs(StringBuilder b) {
        StringBuilder s = new StringBuilder();
        try {
            for (MediaCodecInfo i : new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos()) {
                boolean hw = Build.VERSION.SDK_INT >= 29 ? i.isHardwareAccelerated() : !i.getName().toLowerCase(Locale.ROOT).startsWith("omx.google.") && !i.getName().toLowerCase(Locale.ROOT).startsWith("c2.android.");
                for (String t : i.getSupportedTypes()) if (t.startsWith("video/")) s.append(i.getName()).append('|').append(t).append('|').append(i.isEncoder() ? "enc" : "dec").append('|').append(hw ? "hw" : "sw").append('\n');
            }
        } catch (Throwable t) { android.util.Log.w("hardware.platform", "the codec list was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        if (s.length() > 0) b.append("==CODECS\n").append(s);
    }
}
