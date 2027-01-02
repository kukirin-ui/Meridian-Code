package meridian.hardware.platform;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import meridian.kernel.json.Json;

/**
 * The Hardware Capability Profile: what this phone is and what it can do, built once and kept. Core is the only builder;
 * Core's PLATFORM screen and the apps read the profile (port prm.platform) and probe nothing themselves. Live readings
 * (temperatures, clocks, load, memory in use, battery) are not here: they change every second and stay on tlm.phone
 * (hardware/system PhoneTlm).
 *
 * Two reads go in, in one text of tagged sections ("==NAME" lines), parsed the same way:
 *   app    what any app may read: Android's own answers (Build, PackageManager features, ActivityManager, displays, codecs)
 *          and the kernel files apps can open (/proc/cpuinfo, cpufreq, /proc/meminfo); written by PlatformApp on the phone
 *   shell  what needs shell rights, read through Core's helper when wireless debugging is paired ({@link #cmd()}): all
 *          system properties, the GPU driver strings (SurfaceFlinger), Vulkan in full (cmd gpu vkjson), the NPU's
 *          libraries and services, storage, SELinux
 * A section the shell read replaces the app's. Every row says where its value came from (src): app, prop, sys (a kernel
 * file), shell, derived (worked out from other rows) or none; a row the app level cannot read says need: "shell". Nothing is
 * guessed: an unknown value stays empty and says so.
 *
 * Every row also says how far it can be trusted and what follows from it:
 *   at            when it was read (the profile's time; a measurement keeps its own)
 *   verification  verified (Meridian measured it on this phone: a model port's run, from the Mind's build cards),
 *                 observed (Android, the kernel or the driver said so), inferred (worked out from other rows); none when unknown
 *   capability    what Meridian may conclude from it ("ggml-vulkan can use fp16 shaders"), only where that follows
 *   limitation    what is not supported or not proven yet ("needs wireless debugging", "declared, not measured")
 * There is no confidence number: a made-up 0.87 would look precise without being measured. The verification level is the
 * confidence, as everywhere in Meridian.
 *
 * The profile is rebuilt only when {@link #key} changes: the build fingerprint, the security patch, the read level or this
 * format. Measurements (==MEASURED) are added again whenever they change, from the kept read. Plain Java: the JVM tests run it.
 */
public final class Platform {
    private Platform() { }

    /** the profile's format; a new format rebuilds every kept profile */
    public static final int FORMAT = 3;

    /** what the profile rests on: a change rebuilds it. level: "app" or "shell" */
    public static String key(String fingerprint, String patch, String level) {
        return FORMAT + "|" + (fingerprint == null ? "" : fingerprint) + "|" + (patch == null ? "" : patch) + "|" + (level == null ? "app" : level);
    }

    /** the shell's read, run once through Core's helper. Read only: every command here only prints. */
    public static String cmd() {
        return String.join("\n",
            "echo '==SRC shell'",
            "echo '==PROPS'; getprop 2>/dev/null",
            "echo '==CPUINFO'; grep -E '^(processor|CPU implementer|CPU part|CPU variant|Features|Hardware)' /proc/cpuinfo 2>/dev/null",
            "echo '==POLICY'; for p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d $p ] || continue; r=$(cat $p/related_cpus 2>/dev/null); f=${r%% *};"
                + " echo \"$p|$r|$(cat $p/cpuinfo_min_freq 2>/dev/null)|$(cat $p/cpuinfo_max_freq 2>/dev/null)|$(cat $p/scaling_governor 2>/dev/null)|$(cat /sys/devices/system/cpu/cpu$f/cpu_capacity 2>/dev/null)\"; done",
            "echo '==MEM'; grep -E '^(MemTotal|SwapTotal):' /proc/meminfo 2>/dev/null",
            "echo '==ZRAM'; echo \"$(cat /sys/block/zram0/disksize 2>/dev/null)|$(cat /sys/block/zram0/comp_algorithm 2>/dev/null)\"",
            "echo '==BLOCK'; for d in /sys/block/sd? /sys/block/mmcblk?; do [ -d $d ] || continue; echo \"BLK|${d##*/}|$(cat $d/size 2>/dev/null)|$(cat $d/device/model 2>/dev/null | tr -s ' ')|$(cat $d/device/rev 2>/dev/null | tr -s ' ')|$(cat $d/device/vendor 2>/dev/null | tr -s ' ')\"; done;"
                + " for f in /sys/devices/platform/*ufs*/device_descriptor/specification_version /sys/devices/platform/*/*ufs*/device_descriptor/specification_version /sys/bus/platform/drivers/*ufs*/*/device_descriptor/specification_version; do [ -r $f ] && { echo \"UFS|$(cat $f 2>/dev/null)\"; break; }; done",
            "echo '==MOUNT'; grep -m1 ' /data ' /proc/mounts 2>/dev/null",
            "echo '==DF'; df -k /data 2>/dev/null | tail -n 1",
            "echo '==KERNEL'; cat /proc/version 2>/dev/null",
            "echo '==LIMITS'; echo \"phantom=$(device_config get activity_manager max_phantom_processes 2>/dev/null)\"; echo \"watch=$(settings get global settings_enable_monitor_phantom_procs 2>/dev/null)\";"
                + " echo \"psi=$(head -n 1 /proc/pressure/memory 2>/dev/null | cut -c1-80)\"",
            "echo '==SELINUX'; getenforce 2>/dev/null",
            "echo '==GLES'; dumpsys SurfaceFlinger 2>/dev/null | grep -m1 -E '^GLES:'",
            "echo '==NN'; service list 2>/dev/null | grep -i neuralnetworks | head -n 12",
            "echo '==LIBS'; ls /vendor/lib64 /vendor/lib64/hw /system/vendor/lib64 2>/dev/null | grep -i -E '^lib(QnnHtp|QnnSystem|cdsprpc|SNPE|eden|enn|neuron|apunn|apusys|edgetpu|OpenCL|vulkan)|^vulkan\\.' | sort -u",
            "echo '==VKJSON'; cmd gpu vkjson 2>/dev/null | head -c 700000",
            "echo '==END'");
    }

    /* ---------------------------------------------------------------- reading the sections */

    static final class Sec { final String src; final String text; Sec(String s, String t) { src = s; text = t; } }

    /** the tagged text -> section name -> (who read it, its text). A later section of the same name (the shell's) wins. */
    static Map<String, Sec> sections(String raw) {
        Map<String, Sec> out = new LinkedHashMap<>();
        String src = "app", name = null; StringBuilder b = null;
        for (String l : (raw == null ? "" : raw).split("\n", -1)) {
            if (l.startsWith("==")) {
                if (name != null && b != null) out.put(name, new Sec(src, b.toString()));
                String t = l.substring(2).trim();
                if (t.startsWith("SRC ")) { src = t.substring(4).trim(); name = null; b = null; continue; }
                name = "END".equals(t) ? null : t; b = name == null ? null : new StringBuilder();
                continue;
            }
            if (b != null) b.append(l).append('\n');
        }
        if (name != null && b != null) out.put(name, new Sec(src, b.toString()));
        return out;
    }

    /** key=value lines (the app's own answers) */
    static Map<String, String> kv(Sec s) {
        Map<String, String> m = new LinkedHashMap<>();
        if (s == null) return m;
        for (String l : s.text.split("\n")) { int i = l.indexOf('='); if (i > 0) m.put(l.substring(0, i).trim(), l.substring(i + 1).trim()); }
        return m;
    }

    private static final Pattern PROP = Pattern.compile("^\\[([^\\]]+)\\]: \\[(.*)\\]$");
    /** the system properties the profile keeps: names and versions, never an identifier of this one phone */
    private static final Pattern KEEP = Pattern.compile("^ro\\.(product\\.|soc\\.|hardware|board\\.|build\\.|vendor\\.build\\.|boot\\.(verifiedbootstate|flash\\.locked|vbmeta\\.device_state)$|gfx\\.|crypto\\.(state|type)$|config\\.marketing_name$|opengles\\.version$|vulkan\\.|chipname$|arch$|vendor\\.api_level$|treble\\.enabled$|debuggable$|boot\\.hypervisor\\.)");
    private static final Pattern PRIVATE = Pattern.compile("(?i)serial|imei|meid|iccid|mac|uuid|bt\\.addr|wifi\\.addr|android_id");

    static Map<String, String> props(Sec s) {
        Map<String, String> m = new TreeMap<>();
        if (s == null) return m;
        for (String l : s.text.split("\n")) {
            Matcher x = PROP.matcher(l.trim());
            if (!x.find()) continue;
            String k = x.group(1), v = x.group(2).trim();
            if (v.isEmpty() || !KEEP.matcher(k).find() || PRIVATE.matcher(k).find() || v.length() > 200) continue;
            m.put(k, v);
        }
        return m;
    }

    /* ---------------------------------------------------------------- the profile */

    /** the profile from the tagged text (the app's read, then the shell's when there is one) */
    public static Map<String, Object> build(String raw, long at, String key) {
        Map<String, Sec> s = sections(raw);
        Map<String, String> app = kv(s.get("APP"));
        Map<String, String> pr = props(s.get("PROPS"));
        boolean shell = false;
        for (Sec x : s.values()) if ("shell".equals(x.src)) shell = true;
        Ctx c = new Ctx(s, app, pr, shell);

        List<Object> secs = new ArrayList<>();
        secs.add(c.section("identity", "Device Identity", identity(c)));
        secs.add(c.section("oem", "Manufacturer & OEM", oem(c)));
        secs.add(c.section("android", "Android & Firmware", android(c)));
        secs.add(c.section("soc", "SoC Information", soc(c)));
        Cpu cpu = cpu(c);
        secs.add(c.section("cpu", "CPU Architecture", cpu.rows));
        Vk vk = vk(s.get("VKJSON"));
        Gles gl = gles(s.get("GLES"));
        secs.add(c.section("gpu", "GPU Architecture", gpu(c, vk, gl)));
        secs.add(c.section("drivers", "Graphics Drivers", drivers(c, vk, gl)));
        Npu npu = npu(c);
        secs.add(c.section("npu", "NPU & AI Acceleration", npu.rows));
        secs.add(c.section("memory", "Memory Architecture", memory(c)));
        Map<String, Object> st = new LinkedHashMap<>();
        secs.add(c.section("storage", "Storage Controller", storage(c, st)));
        secs.add(c.section("display", "Display", display(c)));
        secs.add(c.section("apis", "Supported APIs & Capabilities", apis(c, vk)));
        secs.add(c.section("engine", "For the AI Engine", engine(c, cpu, vk, npu)));
        secs.add(c.section("limits", "What Can Stop a Job", limits(c)));
        List<Object> ch = changed(s.get("CHANGED"));
        if (!ch.isEmpty()) secs.add(0, c.section("changed", "Changed by the Last Update", ch));
        List<Object> meas = measured(s.get("MEASURED"));
        Map<String, Object> measCaps = measuredCaps(meas);
        if (!meas.isEmpty()) secs.add(c.section("measured", "Measured by Meridian", meas));
        for (Object o : secs) { @SuppressWarnings("unchecked") Map<String, Object> sec = (Map<String, Object>) o; annotate(c, String.valueOf(sec.get("id")), sec, at, vk); }

        Map<String, Object> caps = new LinkedHashMap<>();
        caps.put("model", first(pr.get("ro.product.model"), app.get("model")));
        caps.put("name", marketName(pr, app));
        caps.put("soc", first(pr.get("ro.soc.model"), app.get("socModel"), pr.get("ro.hardware.chipname"), pr.get("ro.board.platform")));
        caps.put("maker", first(pr.get("ro.product.manufacturer"), app.get("manufacturer")));   // what Setup says about this maker's own switches
        caps.put("brand", first(pr.get("ro.product.brand"), app.get("brand")));
        caps.put("socMaker", first(pr.get("ro.soc.manufacturer"), app.get("socMaker")));
        caps.put("abi", first(app.get("abis"), pr.get("ro.product.cpu.abi")).split(",")[0]);
        caps.put("cores", cpu.cores);
        caps.put("clusters", cpu.clusters);
        caps.put("cpuFlags", cpu.flags);
        caps.put("gpu", first(vk.name, gl.renderer));
        caps.put("gpuVendor", gpuVendor(vk, gl));
        caps.put("gles", first(gl.version, glEs(app.get("glEs"))));
        caps.put("vulkan", vk.api.isEmpty() ? vkFeature(app.get("vkVersion")) : vk.api);
        Map<String, Object> v = new LinkedHashMap<>();
        if (vk.found) { v.put("fp16", vk.fp16); v.put("int8", vk.int8); v.put("intDot", vk.intDot); v.put("coopmat", vk.coopmat); v.put("bf16", vk.bf16); v.put("subgroup", vk.subgroup); v.put("sharedMem", vk.sharedMem); }
        caps.put("vk", v);
        caps.put("ramMb", ramMb(c));
        caps.put("storage", st.get("type") == null ? "" : st.get("type"));
        caps.put("npu", npu.caps);
        caps.put("measured", measCaps);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("v", FORMAT); out.put("at", at); out.put("key", key == null ? "" : key); out.put("level", shell ? "shell" : "app");
        out.put("sections", secs); out.put("caps", caps); out.put("props", new LinkedHashMap<String, Object>(pr));
        out.put("features", cpu.featureLine);
        out.put("kernel", kernel(s.get("KERNEL")));
        return out;
    }

    public static String json(Map<String, Object> profile) { return Json.json(profile); }

    /** /proc/version as uname gives it: {release (uname -r), version (uname -v)} */
    static Map<String, Object> kernel(Sec k) {
        Map<String, Object> m = new LinkedHashMap<>();
        String t = k == null ? "" : k.text.trim();
        Matcher r = Pattern.compile("Linux version (\\S+)").matcher(t);
        m.put("release", r.find() ? r.group(1) : "");
        int h = t.indexOf(" #");
        m.put("version", h >= 0 ? t.substring(h + 1).trim() : "");
        return m;
    }

    /* ---------------------------------------------------------------- what Meridian measured, and what each row means */

    /** ==MEASURED, written by Core from the Mind's build cards that ran: B|port|role|model|build|method|ok|pp|tg|rssMb|at|trust */
    static List<Object> measured(Sec s) {
        List<Object> r = new ArrayList<>();
        if (s == null) return r;
        for (String l : s.text.split("\n")) {
            String[] f = l.split("\\|", -1);
            if (f.length < 12 || !"B".equals(f[0]) || !"true".equals(f[6])) continue;
            Map<String, Object> m = row("Port " + f[1] + " · " + f[4] + " build",
                f[3] + " · reading " + f[7] + " t/s · writing " + f[8] + " t/s" + (num(f[9]) > 0 ? " · " + f[9] + " MB RAM" : "") + ("llama-bench".equals(f[5]) ? " (llama-bench)" : ""), "measured");
            m.put("at", (long) num(f[10])); m.put("port", f[1]); m.put("build", f[4]); m.put("tg", num(f[8])); m.put("trust", f[11]);
            r.add(m);
        }
        return r;
    }
    static Map<String, Object> measuredCaps(List<Object> meas) {
        Map<String, Object> m = new LinkedHashMap<>();
        boolean gpu = false, cpu = false; double best = 0;
        for (Object o : meas) { @SuppressWarnings("unchecked") Map<String, Object> r = (Map<String, Object>) o;
            if ("gpu".equals(r.get("build"))) gpu = true; else cpu = true; best = Math.max(best, dbl(r.get("tg"))); }
        m.put("gpuRan", gpu); m.put("cpuRan", cpu); m.put("bestWriteTps", best);
        return m;
    }

    /** verification and time for every row; capability and limitation where they follow from the value */
    @SuppressWarnings("unchecked")
    static void annotate(Ctx c, String sec, Map<String, Object> s, long at, Vk vk) {
        for (Object o : (List<Object>) s.get("rows")) {
            Map<String, Object> r = (Map<String, Object>) o;
            String src = String.valueOf(r.get("src")), k = String.valueOf(r.get("k")), v = String.valueOf(r.get("v"));
            r.put("verification", "measured".equals(src) ? "verified" : "derived".equals(src) ? "inferred" : "none".equals(src) ? "" : "observed");
            if (!r.containsKey("at")) r.put("at", at);
            if ("shell".equals(r.get("need"))) r.put("limitation", "Needs wireless debugging (Core › Setup › Security) to be read.");
            String cap = null, lim = null;
            if (sec.equals("cpu") && k.equals("AI features") && !v.isEmpty()) {
                cap = v.contains("i8mm") ? "llama.cpp's CPU kernels can use int8 matrix instructions (i8mm)." : v.contains("asimddp") ? "llama.cpp's CPU kernels can use dot-product instructions." : null;
                if (!v.contains("i8mm")) lim = "No int8 matrix instructions: CPU decoding is slower than on cores that have them.";
            } else if (sec.equals("engine")) {
                if (k.equals("Vulkan fp16")) { if ("yes".equals(v)) cap = "ggml-vulkan can run fp16 shaders."; else lim = "No fp16 in shaders: the GPU build runs at fp32 and slower."; }
                if (k.equals("Vulkan integer dot")) { if ("yes".equals(v)) cap = "Quantized matrix products can use integer dot instructions on the GPU."; else lim = "No integer dot product: quantized GPU kernels are slower."; }
                if (k.equals("Vulkan matrix cores")) { if (v.startsWith("yes")) cap = "ggml-vulkan can use the cooperative-matrix path."; else lim = "No cooperative-matrix path for ggml-vulkan."; }
                if (k.startsWith("Vulkan") && !v.isEmpty()) lim = (lim == null ? "" : lim + " ") + "The driver's answer to Android; a run of the GPU build proves it.";
                if (k.equals("NPU")) lim = "llama.cpp runs on the CPU and the GPU; the NPU is reached only by LiteRT-LM (port 8087), with the vendor's dispatch libraries and a model compiled for the chip.";
            } else if (sec.equals("apis") && k.equals("Vulkan (declared)") && !v.isEmpty()) {
                cap = "The engine's GPU build may run here."; lim = "Declared by the phone, not measured; Measured by Meridian shows a real run.";
            } else if (sec.equals("npu") && k.equals("NPU") && !v.isEmpty() && !v.equals("none found")) {
                lim = "Present; used only through LiteRT-LM (port 8087) once its dispatch libraries and a model for this chip are on the phone.";
            } else if (sec.equals("memory") && k.equals("RAM type")) {
                lim = "Android does not tell apps the RAM type.";
            } else if (sec.equals("limits") && !v.isEmpty()) {
                if (k.equals("Linux machines")) { if (v.startsWith("yes")) cap = "Android Lab can start a Linux machine."; else lim = "Android Lab cannot start a Linux machine on this phone."; }
                if (k.equals("Memory page") && !v.equals("4 KB")) lim = "A program built only for 4 KB pages does not start here.";
                if (k.equals("Background programs") && v.startsWith("at most") && num(v.replaceAll("\\D", "")) < 1000) lim = "Android ends more of them than that: a long build can stop in the middle. Fixer's Termux check lifts the limit.";
                if (k.equals("Memory pressure") && v.startsWith("can")) cap = "Core sees how long programs wait for memory, before Android ends one.";
            } else if (sec.equals("changed")) {
                r.put("verification", "");
            } else if (sec.equals("measured")) {
                cap = "This build ran on this phone with these numbers.";
                if (!"VERIFIED".equals(r.get("trust"))) lim = "Measured by a benchmark; real use has not confirmed it yet.";
                r.remove("trust"); r.remove("tg"); r.remove("port"); r.remove("build");
            }
            if (cap != null) r.put("capability", cap);
            if (lim != null) r.put("limitation", r.containsKey("limitation") ? r.get("limitation") + " " + lim : lim);
        }
    }

    /* ---------------------------------------------------------------- rows */

    static final class Ctx {
        final Map<String, Sec> s; final Map<String, String> app; final Map<String, String> pr; final boolean shell;
        Ctx(Map<String, Sec> s, Map<String, String> app, Map<String, String> pr, boolean shell) { this.s = s; this.app = app; this.pr = pr; this.shell = shell; }
        String srcOf(String sec) { Sec x = s.get(sec); return x == null ? "none" : ("shell".equals(x.src) ? "shell" : "sys"); }
        Map<String, Object> section(String id, String title, List<Object> rows) {
            Map<String, Object> m = new LinkedHashMap<>(); m.put("id", id); m.put("title", title); m.put("rows", rows); return m;
        }
    }

    static Map<String, Object> row(String k, Object v, String src) {
        Map<String, Object> m = new LinkedHashMap<>(); m.put("k", k);
        String t = v == null ? "" : String.valueOf(v).trim();
        m.put("v", t); m.put("src", t.isEmpty() ? "none" : src);
        return m;
    }
    /** a row only the shell can read: empty with need: "shell" when the shell did not run */
    static Map<String, Object> shellRow(Ctx c, String k, Object v, String src) {
        Map<String, Object> m = row(k, v, src);
        if (String.valueOf(m.get("v")).isEmpty() && !c.shell) m.put("need", "shell");
        return m;
    }
    /** a property row: the shell's getprop, else the app's own answer for the same thing */
    static Map<String, Object> prop(Ctx c, String k, String propName, String appKey) {
        String p = propName == null ? null : c.pr.get(propName);
        if (p != null && !p.isEmpty()) return row(k, p, "prop");
        String a = appKey == null ? null : c.app.get(appKey);
        if (a != null && !a.isEmpty()) return row(k, a, "app");
        return shellRow(c, k, "", "prop");
    }

    static String first(String... v) { for (String x : v) if (x != null && !x.trim().isEmpty()) return x.trim(); return ""; }

    static String marketName(Map<String, String> pr, Map<String, String> app) {
        return first(pr.get("ro.product.marketname"), pr.get("ro.product.vendor.marketname"), pr.get("ro.product.odm.marketname"), pr.get("ro.config.marketing_name"));
    }

    static List<Object> identity(Ctx c) {
        List<Object> r = new ArrayList<>();
        r.add(shellRow(c, "Marketing name", marketName(c.pr, c.app), "prop"));
        r.add(prop(c, "Model", "ro.product.model", "model"));
        r.add(prop(c, "Device", "ro.product.device", "device"));
        r.add(prop(c, "Product", "ro.product.name", "product"));
        r.add(prop(c, "Board", "ro.product.board", "board"));
        r.add(prop(c, "Build", "ro.build.display.id", "display"));
        r.add(prop(c, "Build type", "ro.build.type", "type"));
        r.add(prop(c, "Fingerprint", "ro.build.fingerprint", "fingerprint"));
        return r;
    }

    static List<Object> oem(Ctx c) {
        List<Object> r = new ArrayList<>();
        r.add(prop(c, "Manufacturer", "ro.product.manufacturer", "manufacturer"));
        r.add(prop(c, "Brand", "ro.product.brand", "brand"));
        String oneui = c.pr.get("ro.build.version.oneui");
        if (oneui != null && oneui.matches("\\d{5,}")) { long n = Long.parseLong(oneui); oneui = (n / 10000) + "." + (n / 100 % 100) + (n % 100 > 0 ? "." + (n % 100) : ""); }
        String skin = oneui != null && !oneui.isEmpty() ? "One UI " + oneui : first(c.pr.get("ro.build.version.emui"), c.pr.get("ro.miui.ui.version.name"), c.pr.get("ro.build.version.opporom"));
        r.add(shellRow(c, "OEM software", skin, "prop"));
        r.add(row("Bootloader", c.app.get("bootloader"), "app"));
        r.add(row("Radio", c.app.get("radio"), "app"));
        r.add(row("Media performance class", "0".equals(c.app.get("mpc")) ? "" : c.app.get("mpc"), "app"));
        return r;
    }

    static List<Object> android(Ctx c) {
        List<Object> r = new ArrayList<>();
        r.add(prop(c, "Android", "ro.build.version.release", "release"));
        r.add(prop(c, "API level", "ro.build.version.sdk", "sdk"));
        r.add(prop(c, "Security patch", "ro.build.version.security_patch", "patch"));
        r.add(shellRow(c, "Vendor patch", c.pr.get("ro.vendor.build.security_patch"), "prop"));
        r.add(shellRow(c, "Build date", c.pr.get("ro.build.date"), "prop"));
        Sec k = c.s.get("KERNEL");
        String kern = k == null ? "" : k.text.trim();
        Matcher m = Pattern.compile("Linux version (\\S+)").matcher(kern);
        r.add(row("Kernel", m.find() ? m.group(1) : kern, c.srcOf("KERNEL")));
        Sec se = c.s.get("SELINUX");
        r.add(shellRow(c, "SELinux", se == null ? "" : se.text.trim(), "shell"));
        r.add(shellRow(c, "Verified boot", c.pr.get("ro.boot.verifiedbootstate"), "prop"));
        String lock = c.pr.get("ro.boot.flash.locked");
        r.add(shellRow(c, "Bootloader lock", lock == null ? "" : "1".equals(lock) ? "locked" : "0".equals(lock) ? "unlocked" : lock, "prop"));
        return r;
    }

    static List<Object> soc(Ctx c) {
        List<Object> r = new ArrayList<>();
        r.add(prop(c, "SoC", "ro.soc.model", "socModel"));
        r.add(prop(c, "SoC maker", "ro.soc.manufacturer", "socMaker"));
        r.add(prop(c, "Platform", "ro.board.platform", null));
        r.add(prop(c, "Hardware", "ro.hardware", "hardware"));
        r.add(shellRow(c, "Chip name", c.pr.get("ro.hardware.chipname"), "prop"));
        Sec ci = c.s.get("CPUINFO");
        Matcher h = Pattern.compile("(?m)^Hardware\\s*:\\s*(.+)$").matcher(ci == null ? "" : ci.text);
        if (h.find()) r.add(row("Kernel's name", h.group(1), c.srcOf("CPUINFO")));
        return r;
    }

    /* ---------------------------------------------------------------- CPU */

    static final class Cpu { List<Object> rows = new ArrayList<>(); int cores; List<Object> clusters = new ArrayList<>(); List<Object> flags = new ArrayList<>(); String featureLine = ""; }

    /** Arm's own core part numbers (implementer 0x41), as the Linux kernel names them; a part not listed shows its number */
    static final Map<String, String> ARM = new LinkedHashMap<>();
    static {
        String[][] t = { { "d05", "Cortex-A55" }, { "d0b", "Cortex-A76" }, { "d0d", "Cortex-A77" }, { "d41", "Cortex-A78" }, { "d44", "Cortex-X1" },
            { "d46", "Cortex-A510" }, { "d47", "Cortex-A710" }, { "d48", "Cortex-X2" }, { "d4d", "Cortex-A715" }, { "d4e", "Cortex-X3" },
            { "d80", "Cortex-A520" }, { "d81", "Cortex-A720" }, { "d82", "Cortex-X4" }, { "d85", "Cortex-X925" }, { "d87", "Cortex-A725" } };
        for (String[] x : t) ARM.put(x[0], x[1]);
    }
    /** the CPU features llama.cpp's CPU kernels use, in the order they matter */
    static final String[] AI_FLAGS = { "asimddp", "i8mm", "bf16", "sve", "sve2", "sme", "sme2", "fphp", "asimdhp" };

    static Cpu cpu(Ctx c) {
        Cpu out = new Cpu();
        Sec ci = c.s.get("CPUINFO");
        String text = ci == null ? "" : ci.text;
        Map<Integer, String> part = new TreeMap<>();
        int cur = -1; String impl = "";
        for (String l : text.split("\n")) {
            String[] kv = l.split(":", 2); if (kv.length < 2) continue;
            String k = kv[0].trim(), v = kv[1].trim();
            if (k.equals("processor")) { try { cur = Integer.parseInt(v); } catch (NumberFormatException e) { cur = -1; } }
            else if (k.equals("CPU implementer")) impl = v.toLowerCase(Locale.ROOT);
            else if (k.equals("CPU part") && cur >= 0) part.put(cur, partName(impl, v.toLowerCase(Locale.ROOT)));
            else if (k.equals("Features") && out.featureLine.isEmpty()) out.featureLine = v;
        }
        Set<String> have = new LinkedHashSet<>();
        for (String f : out.featureLine.split("\\s+")) if (!f.isEmpty()) have.add(f);
        for (String f : AI_FLAGS) if (have.contains(f)) out.flags.add(f);
        Sec po = c.s.get("POLICY");
        for (String l : po == null ? new String[0] : po.text.split("\n")) {
            String[] f = l.split("\\|", -1); if (f.length < 6) continue;
            String cpus = f[1].trim(); if (cpus.isEmpty()) continue;
            Map<String, Object> cl = new LinkedHashMap<>();
            cl.put("cpus", cpus);
            String[] ids = cpus.split("\\s+");
            cl.put("n", ids.length);
            cl.put("minMHz", khzToMhz(f[2])); cl.put("maxMHz", khzToMhz(f[3]));
            cl.put("governor", f[4].trim()); cl.put("capacity", (long) num(f[5]));
            String p = ""; try { p = part.getOrDefault(Integer.parseInt(ids[0]), ""); } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ }
            cl.put("part", p);
            out.clusters.add(cl);
            out.cores += ids.length;
        }
        if (out.cores == 0) out.cores = part.size() > 0 ? part.size() : (int) num(c.app.get("cores"));
        String src = c.srcOf("POLICY");
        out.rows.add(row("ABIs", first(c.app.get("abis"), c.pr.get("ro.product.cpu.abilist")), c.app.containsKey("abis") ? "app" : "prop"));
        out.rows.add(row("Cores", out.cores > 0 ? String.valueOf(out.cores) : "", out.clusters.isEmpty() ? c.srcOf("CPUINFO") : src));
        int i = 0;
        for (Object o : out.clusters) {
            @SuppressWarnings("unchecked") Map<String, Object> cl = (Map<String, Object>) o;
            String name = "Cluster " + (++i);
            String part0 = String.valueOf(cl.get("part"));
            String v = cl.get("n") + " × " + (part0.isEmpty() ? "core" : part0) + " · " + cl.get("minMHz") + "–" + cl.get("maxMHz") + " MHz"
                + (num(String.valueOf(cl.get("capacity"))) > 0 ? " · capacity " + cl.get("capacity") : "") + " · cpus " + cl.get("cpus");
            out.rows.add(row(name, v, src));
            if (i == 1) out.rows.add(row("Governor", cl.get("governor"), src));
        }
        out.rows.add(row("AI features", String.join(" ", flagList(out.flags)), c.srcOf("CPUINFO")));
        out.rows.add(row("All features", out.featureLine, c.srcOf("CPUINFO")));
        return out;
    }
    static List<String> flagList(List<Object> l) { List<String> o = new ArrayList<>(); for (Object x : l) o.add(String.valueOf(x)); return o; }

    static String partName(String impl, String part) {
        String p = part.replaceFirst("^0x", "");
        if ("0x41".equals(impl) && ARM.containsKey(p)) return ARM.get(p);
        return (impl.equals("0x41") ? "Arm" : impl.equals("0x51") ? "Qualcomm" : impl.equals("0x53") ? "Samsung" : "vendor " + impl) + " part 0x" + p;
    }
    static long khzToMhz(String s) { long k = (long) num(s); return k > 0 ? Math.round(k / 1000.0) : 0; }
    static double num(String s) { try { return s == null ? 0 : Double.parseDouble(s.trim()); } catch (NumberFormatException e) { return 0; } }

    /* ---------------------------------------------------------------- GPU */

    static final class Gles { String vendor = "", renderer = "", version = "", line = ""; }
    /** SurfaceFlinger's "GLES: ARM, Mali-G720, OpenGL ES 3.2 v1.r46p0..." */
    static Gles gles(Sec s) {
        Gles g = new Gles();
        if (s == null) return g;
        String l = s.text.trim();
        if (!l.startsWith("GLES:")) return g;
        g.line = l.substring(5).trim();
        String[] f = g.line.split(",", 3);
        if (f.length > 0) g.vendor = f[0].trim();
        if (f.length > 1) g.renderer = f[1].trim();
        if (f.length > 2) { Matcher m = Pattern.compile("OpenGL ES (\\d+\\.\\d+)").matcher(f[2]); g.version = m.find() ? m.group(1) : ""; }
        return g;
    }

    static final class Vk {
        boolean found; String name = "", api = "", driver = "", driverName = "", driverInfo = "", type = ""; long vendor = -1;
        boolean fp16, int8, intDot, coopmat, bf16; long subgroup, sharedMem, localHeap;
        List<String> ext = new ArrayList<>();
    }

    /** cmd gpu vkjson: the first device's properties, features and extensions; keys are found wherever this Android puts them */
    @SuppressWarnings("unchecked")
    static Vk vk(Sec s) {
        Vk v = new Vk();
        if (s == null) return v;
        String t = s.text.trim();
        int b = t.indexOf('{');
        if (b < 0) return v;
        Object root;
        try { root = Json.parse(t.substring(b)); } catch (RuntimeException e) { return v; }
        if (!(root instanceof Map)) return v;
        Object devs = ((Map<String, Object>) root).get("devices");
        if (!(devs instanceof List) || ((List<Object>) devs).isEmpty() || !(((List<Object>) devs).get(0) instanceof Map)) return v;
        Map<String, Object> d = (Map<String, Object>) ((List<Object>) devs).get(0);
        v.found = true;
        Object props = d.get("properties");
        Map<String, Object> p = props instanceof Map ? (Map<String, Object>) props : d;
        v.name = str(find(p, "deviceName"));
        long api = (long) dbl(find(p, "apiVersion"));
        if (api > 0) v.api = ((api >> 22) & 0x7F) + "." + ((api >> 12) & 0x3FF) + "." + (api & 0xFFF);
        long drv = (long) dbl(find(p, "driverVersion"));
        if (drv > 0) v.driver = "0x" + Long.toHexString(drv);
        v.vendor = (long) dbl(find(p, "vendorID"));
        long ty = (long) dbl(find(p, "deviceType"));
        v.type = ty == 1 ? "integrated" : ty == 2 ? "discrete" : ty == 3 ? "virtual" : ty == 4 ? "CPU" : "";
        v.driverName = str(find(d, "driverName")); v.driverInfo = str(find(d, "driverInfo"));
        v.fp16 = truthy(find(d, "shaderFloat16")); v.int8 = truthy(find(d, "shaderInt8"));
        v.subgroup = (long) dbl(find(d, "subgroupSize"));
        v.sharedMem = (long) dbl(find(d, "maxComputeSharedMemorySize"));
        Object ex = d.get("extensions");
        if (ex instanceof List) for (Object e : (List<Object>) ex) { Object n = e instanceof Map ? ((Map<String, Object>) e).get("extensionName") : e; if (n != null) v.ext.add(String.valueOf(n)); }
        v.intDot = v.ext.contains("VK_KHR_shader_integer_dot_product") || truthy(find(d, "shaderIntegerDotProduct"));
        v.coopmat = v.ext.contains("VK_KHR_cooperative_matrix");
        v.bf16 = v.ext.contains("VK_KHR_shader_bfloat16");
        if (!v.fp16 && v.ext.contains("VK_KHR_shader_float16_int8")) v.fp16 = truthy(find(d, "shaderFloat16"));
        Object mem = find(d, "memoryHeaps");
        if (mem instanceof List) for (Object h : (List<Object>) mem) if (h instanceof Map) {
            long fl = (long) dbl(((Map<String, Object>) h).get("flags")), sz = (long) dbl(((Map<String, Object>) h).get("size"));
            if ((fl & 1) != 0 && sz > v.localHeap) v.localHeap = sz;
        }
        return v;
    }

    /** the first value under this key anywhere below o (depth first) */
    @SuppressWarnings("unchecked")
    static Object find(Object o, String key) {
        if (o instanceof Map) {
            Map<String, Object> m = (Map<String, Object>) o;
            if (m.containsKey(key)) return m.get(key);
            for (Object x : m.values()) { Object r = find(x, key); if (r != null) return r; }
        } else if (o instanceof List) {
            for (Object x : (List<Object>) o) { Object r = find(x, key); if (r != null) return r; }
        }
        return null;
    }
    static String str(Object o) { return o == null ? "" : String.valueOf(o).trim(); }
    static double dbl(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : num(o == null ? null : String.valueOf(o)); }
    static boolean truthy(Object o) { return o instanceof Boolean ? (Boolean) o : dbl(o) != 0; }

    static String gpuVendor(Vk v, Gles g) {
        long id = v.vendor;
        if (id == 0x5143) return "Qualcomm";
        if (id == 0x13B5) return "ARM";
        if (id == 0x1002 || id == 0x144D) return id == 0x144D ? "Samsung" : "AMD";
        if (id == 0x1010) return "Imagination";
        if (id == 0x10DE) return "NVIDIA";
        String n = (v.name + " " + g.renderer + " " + g.vendor).toLowerCase(Locale.ROOT);
        if (n.contains("adreno")) return "Qualcomm";
        if (n.contains("mali") || n.contains("immortalis")) return "ARM";
        if (n.contains("xclipse")) return "Samsung (AMD RDNA)";
        if (n.contains("powervr")) return "Imagination";
        return g.vendor;
    }

    static List<Object> gpu(Ctx c, Vk v, Gles g) {
        List<Object> r = new ArrayList<>();
        r.add(shellRow(c, "GPU", first(v.name, g.renderer), v.found ? "shell" : "shell"));
        r.add(shellRow(c, "Vendor", gpuVendor(v, g), "derived"));
        r.add(shellRow(c, "Type", v.type, "shell"));
        r.add(shellRow(c, "Subgroup size", v.subgroup > 0 ? String.valueOf(v.subgroup) : "", "shell"));
        r.add(shellRow(c, "Shared memory (compute)", v.sharedMem > 0 ? (v.sharedMem / 1024) + " KB" : "", "shell"));
        r.add(shellRow(c, "Device-local memory", v.localHeap > 0 ? (v.localHeap / 1048576) + " MB" : "", "shell"));
        r.add(prop(c, "EGL driver", "ro.hardware.egl", null));
        return r;
    }

    static List<Object> drivers(Ctx c, Vk v, Gles g) {
        List<Object> r = new ArrayList<>();
        r.add(shellRow(c, "OpenGL ES driver", g.line, "shell"));
        r.add(shellRow(c, "Vulkan API", v.api, "shell"));
        r.add(shellRow(c, "Vulkan driver", first(v.driverName, ""), "shell"));
        r.add(shellRow(c, "Vulkan driver info", v.driverInfo, "shell"));
        r.add(shellRow(c, "Vulkan driver version", v.driver, "shell"));
        r.add(prop(c, "Vulkan module", "ro.hardware.vulkan", null));
        r.add(shellRow(c, "Updatable driver", first(c.pr.get("ro.gfx.driver.0"), c.pr.get("ro.gfx.driver.1")), "prop"));
        return r;
    }

    /* ---------------------------------------------------------------- NPU */

    static final class Npu { List<Object> rows = new ArrayList<>(); Map<String, Object> caps = new LinkedHashMap<>(); }

    static Npu npu(Ctx c) {
        Npu n = new Npu();
        Sec libs = c.s.get("LIBS"), nn = c.s.get("NN");
        String l = libs == null ? "" : libs.text.toLowerCase(Locale.ROOT);
        String vendor = "", runtime = "", use;
        if (l.contains("libqnnhtp") || l.contains("libcdsprpc")) { vendor = "Qualcomm Hexagon (HTP)"; runtime = l.contains("libqnnhtp") ? "QNN" : "FastRPC"; }
        else if (l.contains("libeden") || l.contains("libenn")) { vendor = "Samsung NPU (Exynos AI)"; runtime = l.contains("libenn") ? "ENN" : "EDEN"; }
        else if (l.contains("libneuron") || l.contains("libapunn") || l.contains("libapusys")) { vendor = "MediaTek APU (NeuroPilot)"; runtime = "Neuron"; }
        else if (l.contains("libedgetpu")) { vendor = "Google TPU"; runtime = "EdgeTPU"; }
        boolean read = libs != null && "shell".equals(libs.src);
        /* LiteRT-LM (port 8087, engine/start-port's litert-server.py) opens Qualcomm's and MediaTek's NPUs through their
           dispatch libraries, with a model compiled for the chip; neither ships with Meridian, so "usable" stays false */
        if (vendor.startsWith("Qualcomm")) use = "Not used yet: LiteRT-LM (port 8087) can run on it with Qualcomm's QAIRT dispatch libraries and a model compiled for this chip; Meridian ships neither. llama.cpp's Hexagon backend is not in Meridian's builds.";
        else if (vendor.startsWith("MediaTek")) use = "Not used yet: LiteRT-LM (port 8087) can run on it with MediaTek's dispatch library and a model compiled for this chip; Meridian ships neither.";
        else if (vendor.startsWith("Samsung")) use = "Not used: this NPU is reached through Samsung's runtime (LiteRT with Exynos AI LiteCore, or ENN), not llama.cpp.";
        else if (vendor.isEmpty()) use = read ? "No NPU library was found." : "";
        else use = "Not used: Meridian's engine is llama.cpp (CPU and Vulkan).";
        List<String> svc = new ArrayList<>();
        if (nn != null) for (String x : nn.text.split("\n")) { Matcher m = Pattern.compile("[\\w.]*neuralnetworks[^:\\s]*").matcher(x); if (m.find()) svc.add(m.group()); }
        n.rows.add(shellRow(c, "NPU", vendor.isEmpty() && read ? "none found" : vendor, "shell"));
        n.rows.add(shellRow(c, "Runtime library", runtime, "shell"));
        n.rows.add(shellRow(c, "NNAPI services", read || nn != null ? (svc.isEmpty() ? "none" : String.join(", ", svc)) : "", "shell"));
        n.rows.add(row("NNAPI", "Deprecated since Android 15; vendors move to their own runtimes.", "derived"));
        n.rows.add(shellRow(c, "Used by Meridian", use, "derived"));
        n.caps.put("present", !vendor.isEmpty()); n.caps.put("vendor", vendor); n.caps.put("usable", false); n.caps.put("why", use);
        n.caps.put("read", read);
        return n;
    }

    /* ---------------------------------------------------------------- memory, storage, display */

    static long ramMb(Ctx c) {
        Sec m = c.s.get("MEM");
        Matcher x = Pattern.compile("MemTotal:\\s+(\\d+)").matcher(m == null ? "" : m.text);
        if (x.find()) return Math.round(Long.parseLong(x.group(1)) / 1024.0);
        double b = num(c.app.get("ramTotal"));
        return b > 0 ? Math.round(b / 1048576.0) : 0;
    }

    static List<Object> memory(Ctx c) {
        List<Object> r = new ArrayList<>();
        long mb = ramMb(c);
        r.add(row("RAM (the kernel's total)", mb > 0 ? String.format(Locale.ROOT, "%,d MB", mb) : "", c.s.containsKey("MEM") ? c.srcOf("MEM") : "app"));
        Sec m = c.s.get("MEM");
        Matcher sw = Pattern.compile("SwapTotal:\\s+(\\d+)").matcher(m == null ? "" : m.text);
        r.add(row("Swap", sw.find() ? String.format(Locale.ROOT, "%,d MB", Math.round(Long.parseLong(sw.group(1)) / 1024.0)) : "", c.srcOf("MEM")));
        Sec z = c.s.get("ZRAM");
        String[] zf = z == null ? new String[0] : z.text.trim().split("\\|", -1);
        long zs = zf.length > 0 ? (long) num(zf[0]) : 0;
        String algo = "";
        if (zf.length > 1) { Matcher a = Pattern.compile("\\[(\\w+)\\]").matcher(zf[1]); algo = a.find() ? a.group(1) : zf[1].trim(); }
        r.add(shellRow(c, "zram", zs > 0 ? (zs / 1048576) + " MB" + (algo.isEmpty() ? "" : " · " + algo) : "", c.srcOf("ZRAM")));
        r.add(row("Low-RAM device", c.app.get("lowRam"), "app"));
        r.add(row("App memory class", c.app.containsKey("memClass") ? c.app.get("memClass") + " MB (large " + c.app.get("largeMemClass") + " MB)" : "", "app"));
        r.add(row("RAM type", "", "none"));
        return r;
    }

    static List<Object> storage(Ctx c, Map<String, Object> out) {
        List<Object> r = new ArrayList<>();
        Sec b = c.s.get("BLOCK");
        String type = "", model = "", spec = "";
        long sectors = 0;
        for (String l : b == null ? new String[0] : b.text.split("\n")) {
            String[] f = l.split("\\|", -1);
            if (f[0].equals("BLK") && f.length >= 6) {
                if (type.isEmpty()) type = f[1].startsWith("mmcblk") ? "eMMC" : "UFS";
                if (model.isEmpty()) model = (f[5].trim() + " " + f[3].trim()).trim() + (f[4].trim().isEmpty() ? "" : " (rev " + f[4].trim() + ")");
                sectors += (long) num(f[2]);
            } else if (f[0].equals("UFS") && f.length >= 2) {
                long v; try { v = Long.decode(f[1].trim()); } catch (NumberFormatException e) { v = 0; }
                if (v > 0) spec = "UFS " + ((v >> 8) & 0xFF) + "." + ((v >> 4) & 0xF);
            }
        }
        if (!spec.isEmpty()) type = spec;
        out.put("type", type);
        r.add(shellRow(c, "Type", type, "shell"));
        r.add(shellRow(c, "Device", model, "shell"));
        r.add(shellRow(c, "Raw size", sectors > 0 ? Math.round(sectors * 512.0 / 1e9) + " GB" : "", "shell"));
        Sec mo = c.s.get("MOUNT");
        String[] mf = mo == null ? new String[0] : mo.text.trim().split("\\s+");
        r.add(shellRow(c, "/data file system", mf.length > 2 ? mf[2] : "", "shell"));
        Sec df = c.s.get("DF");
        String[] d = df == null ? new String[0] : df.text.trim().split("\\s+");
        r.add(shellRow(c, "/data size", d.length > 2 && num(d[1]) > 0 ? Math.round(num(d[1]) / 1048576.0) + " GB" : "", "shell"));
        r.add(shellRow(c, "Encryption", c.pr.containsKey("ro.crypto.type") ? c.pr.get("ro.crypto.type") + " (" + first(c.pr.get("ro.crypto.state"), "?") + ")" : "", "prop"));
        return r;
    }

    static List<Object> display(Ctx c) {
        List<Object> r = new ArrayList<>();
        r.add(row("Resolution", c.app.get("screen"), "app"));
        r.add(row("Density", c.app.containsKey("dpi") ? c.app.get("dpi") + " dpi" : "", "app"));
        r.add(row("Refresh rates", c.app.containsKey("refresh") ? c.app.get("refresh") + " Hz" : "", "app"));
        r.add(row("HDR", c.app.get("hdr"), "app"));
        return r;
    }

    /* ---------------------------------------------------------------- APIs, the engine's view */

    static String glEs(String hex) {
        if (hex == null || hex.isEmpty()) return "";
        try { long v = Long.decode(hex); return (v >> 16) + "." + (v & 0xFFFF); } catch (NumberFormatException e) { return ""; }
    }
    /** PackageManager's vulkan hardware version feature (0x00403000 = 1.3.0) */
    static String vkFeature(String v) {
        if (v == null || v.isEmpty()) return "";
        try { long x = Long.decode(v); return x <= 0 ? "" : ((x >> 22) & 0x7F) + "." + ((x >> 12) & 0x3FF); } catch (NumberFormatException e) { return ""; }
    }

    static List<Object> apis(Ctx c, Vk v) {
        List<Object> r = new ArrayList<>();
        r.add(row("OpenGL ES", glEs(c.app.get("glEs")), "app"));
        r.add(row("Vulkan (declared)", vkFeature(c.app.get("vkVersion")) + (c.app.containsKey("vkLevel") ? " · level " + c.app.get("vkLevel") : ""), "app"));
        r.add(row("Vulkan compute", c.app.get("vkCompute"), "app"));
        Sec libs = c.s.get("LIBS");
        String l = libs == null ? "" : libs.text.toLowerCase(Locale.ROOT);
        r.add(shellRow(c, "OpenCL", libs == null ? "" : l.contains("libopencl") ? "library present" : "not found", "shell"));
        Sec co = c.s.get("CODECS");
        Set<String> dec = new LinkedHashSet<>(), enc = new LinkedHashSet<>();
        for (String x : co == null ? new String[0] : co.text.split("\n")) {
            String[] f = x.split("\\|", -1); if (f.length < 4 || !"hw".equals(f[3])) continue;
            String fam = codecFamily(f[1]); if (fam.isEmpty()) continue;
            ("enc".equals(f[2]) ? enc : dec).add(fam);
        }
        r.add(row("Hardware video decode", String.join(" ", dec), "app"));
        r.add(row("Hardware video encode", String.join(" ", enc), "app"));
        r.add(shellRow(c, "Vulkan extensions", v.found ? String.valueOf(v.ext.size()) : "", "shell"));
        return r;
    }
    static String codecFamily(String mime) {
        String m = mime.toLowerCase(Locale.ROOT);
        if (m.endsWith("/avc")) return "H.264"; if (m.endsWith("/hevc")) return "HEVC"; if (m.endsWith("/av01")) return "AV1";
        if (m.endsWith("x-vnd.on2.vp9")) return "VP9"; if (m.endsWith("x-vnd.on2.vp8")) return "VP8"; if (m.endsWith("dolby-vision")) return "Dolby Vision";
        return "";
    }

    /** what Android or the kernel can stop a model, a build or a machine with; an answer that is not there stays empty */
    static List<Object> limits(Ctx c) {
        List<Object> r = new ArrayList<>();
        String avf = c.app.get("avf"), vm = c.pr.get("ro.boot.hypervisor.vm.supported");
        r.add(row("Linux machines", "yes".equals(avf) ? "yes" + ("0".equals(vm) ? ", but the boot loader says no" : "") : "no".equals(avf) ? "no" : "", "app"));
        long page = (long) num(c.app.get("pageBytes"));
        r.add(row("Memory page", page >= 1024 ? (page / 1024) + " KB" : "", "app"));
        Map<String, String> l = kv(c.s.get("LIMITS"));
        String ph = l.get("phantom"), w = l.get("watch");
        r.add(shellRow(c, "Background programs", "false".equals(w) ? "not limited" : ph != null && ph.matches("\\d+") ? "at most " + ph : c.s.containsKey("LIMITS") ? "Android's own limit" : "", "shell"));
        String psi = l.get("psi");
        r.add(shellRow(c, "Memory pressure", psi == null ? "" : psi.startsWith("some ") ? "can be read" : "cannot be read", "shell"));
        return r;
    }

    /* ---------------------------------------------------------------- what an update changed */

    /** the rows that say which firmware it is, not what it does; and those that differ from one look to the next */
    private static final Set<String> NOT_A_CHANGE = Set.of("Fingerprint", "Build", "Governor", "Product");

    /** the lines of ==CHANGED between two profiles of one phone: section, row, before, now. Only values both reads had: a row
        that was empty before is news from the read, not from the update. */
    public static String changedLines(Map<String, Object> was, Map<String, Object> now) {
        Map<String, String> old = new LinkedHashMap<>();
        each(was, (sec, r) -> old.put(sec + "\t" + r.get("k"), String.valueOf(r.get("v"))));
        StringBuilder b = new StringBuilder();
        each(now, (sec, r) -> {
            String k = String.valueOf(r.get("k")), v = String.valueOf(r.get("v")), o = old.get(sec + "\t" + k);
            if (o == null || o.isEmpty() || v.isEmpty() || o.equals(v) || NOT_A_CHANGE.contains(k) || sec.equals("measured") || sec.equals("changed")) return;
            b.append(sec).append('\t').append(line(k)).append('\t').append(line(o)).append('\t').append(line(v)).append('\n');
        });
        return b.toString();
    }
    private static String line(String s) { return s.replaceAll("[\\t\\n]", " "); }
    @SuppressWarnings("unchecked")
    private static void each(Map<String, Object> p, java.util.function.BiConsumer<String, Map<String, Object>> f) {
        Object secs = p == null ? null : p.get("sections");
        if (!(secs instanceof List)) return;
        for (Object o : (List<Object>) secs) { Map<String, Object> s = (Map<String, Object>) o; for (Object r : (List<Object>) s.get("rows")) f.accept(String.valueOf(s.get("id")), (Map<String, Object>) r); }
    }
    /** the firmware and its patch in a key; "" when the key is none of ours */
    public static String firmware(String key) { String[] f = key == null ? new String[0] : key.split("\\|", -1); return f.length == 4 ? f[1] + "|" + f[2] : ""; }
    static List<Object> changed(Sec s) {
        List<Object> r = new ArrayList<>();
        for (String l : s == null ? new String[0] : s.text.split("\n")) { String[] f = l.split("\t", -1); if (f.length == 4) r.add(row(f[1], f[3] + " (before: " + f[2] + ")", "derived")); }
        return r;
    }

    static List<Object> engine(Ctx c, Cpu cpu, Vk v, Npu n) {
        List<Object> r = new ArrayList<>();
        List<String> f = flagList(cpu.flags);
        r.add(row("CPU kernels", f.isEmpty() ? "" : (f.contains("i8mm") ? "int8 matrix (i8mm)" : f.contains("asimddp") ? "dot product (dotprod)" : "NEON")
            + (f.contains("sme2") ? " · SME2" : f.contains("sve2") ? " · SVE2" : "") + (f.contains("bf16") ? " · bf16" : ""), "derived"));
        if (v.found) {
            r.add(row("Vulkan fp16", v.fp16 ? "yes" : "no", "derived"));
            r.add(row("Vulkan integer dot", v.intDot ? "yes" : "no", "derived"));
            r.add(row("Vulkan matrix cores", v.coopmat ? "yes (VK_KHR_cooperative_matrix)" : "no", "derived"));
            r.add(row("Vulkan bf16", v.bf16 ? "yes" : "no", "derived"));
        } else r.add(shellRow(c, "Vulkan features", "", "derived"));
        r.add(row("Note", "These are the driver's answers to Android. The engine's own Vulkan in Termux can load another driver; it reports its devices when a port starts.", "derived"));
        r.add(shellRow(c, "NPU", String.valueOf(n.caps.get("why")), "derived"));
        return r;
    }
}
