package meridian.phone.elevation;

import com.meridian.core.elevation.server.SysFile;
import java.io.IOException;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Core's typed operations for the family apps: an app names an operation and gives its arguments; Core checks every
 * argument here and builds the command from text that ships in Core, so no page can hand Core's helper a script of its
 * own. Arguments only ever appear inside single quotes in that text, and every pattern below excludes the quote, so an
 * argument can never end the quoting.
 * <ul>
 * <li>gpu.info: the GPU's dumpsys and its graphics properties.</li>
 * <li>logs.collect: the last 8000 log lines, 3000 kernel lines and the properties (Labs' symptom search).</li>
 * <li>pm.install PATH: Core/Parallel only; installs an .apk under /storage/emulated/0, /sdcard or /data/local/tmp.</li>
 * <li>logs.collect: Core/Parallel only; returns the bounded diagnostic log sample.</li>
 * <li>sysfs.read PATH...: each file as "N=value" (up to 32 paths).</li>
 * <li>sysfs.write PATH VALUE: keeps the original (once, in Core), writes, reads back ("NOW=..."; "MERIDIAN_REFUSED PATH"
 *     when the kernel kept another value).</li>
 * <li>sysfs.restore PATH: writes the kept original back.</li>
 * <li>sysfs.writeAll PATH VALUE...: sysfs.write for each pair in order (up to 16), "NOW=done" only when all pairs verify; otherwise exit is non-zero and the response says "NOW=partial" (the CPU and GPU
 *     lock and step-down buttons, whose values the page takes from the scan).</li>
 * <li>sysfs.restoreAll: writes and verifies every kept original back; reports a non-zero partial result if any path cannot be restored (Gaming's Reset all).</li>
 * <li>vm.dropCaches: writes 3 to /proc/sys/vm/drop_caches; nothing is kept or read back, the file is write-only
 *     (https://docs.kernel.org/admin-guide/sysctl/vm.html#drop-caches).</li>
 * <li>tune.probe: Gaming's tuning scan (CPU policies, the GPU and its nodes, thermal, zram, SoC), read only.</li>
 * <li>vm.grant / vm.revoke: gives Parallel (and only Parallel, as the caller) or takes back MANAGE_VIRTUAL_MACHINE and
 *     USE_CUSTOM_VIRTUAL_MACHINE for its Android VM lab (lab/vm). AVF does not give them to a sideloaded app; pm grant gives
 *     them "for development purposes" (framework-virtualization README,
 *     https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/libs/framework-virtualization/README.md).
 *     The text is fixed: no argument reaches it.</li>
 * <li>every entry of {@link Scripts}, Core's script catalog: fixed text, checked positional parameters and a caller allowlist.</li>
 * </ul>
 * The sysfs operations never build a command: kernel() sends Core's helper its typed "read" and "write" requests, which
 * check the path (absolute, no . or .., a file under /sys/ or /proc/sys/ after every link is resolved) and the value
 * (SysFile.goodValue) and open the file without a shell.
 * Sources: https://wiki.sei.cmu.edu/confluence/display/java/FIO16-J.+Canonicalize+path+names+before+validating+them;
 * https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges (give a page narrow,
 * validated methods, not a general command runner); https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html#tag_18_02_02
 * (inside single quotes no character is special).
 */
public final class Ops {
    private Ops() { }

    /** An operation or argument Core does not accept; the message says which. */
    public static final class Rejected extends IllegalArgumentException {
        private static final long serialVersionUID = 1L;
        Rejected(String why) { super(why); }
    }

    /** Resolves a path's links on the phone (File.getCanonicalPath). */
    public interface Canon { String canonical(String path) throws IOException; }

    static final Pattern APK = Pattern.compile("/(storage/emulated/0|sdcard|data/local/tmp)(/[A-Za-z0-9_.()@+ -]{1,128}){1,8}\\.apk");
    static final Pattern PACKAGE = Pattern.compile("[a-zA-Z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+");
    static final int MAX_READS = 32;
    static final String CHAT = "com.meridian.chat";
    static final String PARALLEL = "com.meridian.parallel";
    static final String GAMING = "com.meridian.shell.gaming";
    static final String CORE = "com.meridian.core";
    static final String VM_GRANT = "pm grant com.meridian.parallel android.permission.MANAGE_VIRTUAL_MACHINE && pm grant com.meridian.parallel android.permission.USE_CUSTOM_VIRTUAL_MACHINE && echo NOW=granted || { pm revoke com.meridian.parallel android.permission.MANAGE_VIRTUAL_MACHINE >/dev/null 2>&1; pm revoke com.meridian.parallel android.permission.USE_CUSTOM_VIRTUAL_MACHINE >/dev/null 2>&1; echo NOW=failed; exit 1; }";
    static final String VM_REVOKE = "r1=0; r2=0; pm revoke com.meridian.parallel android.permission.MANAGE_VIRTUAL_MACHINE || r1=$?; pm revoke com.meridian.parallel android.permission.USE_CUSTOM_VIRTUAL_MACHINE || r2=$?; if [ \"$r1\" -eq 0 ] && [ \"$r2\" -eq 0 ]; then echo NOW=revoked; else echo NOW=failed; exit 1; fi";

    static final String GPU_INFO = "dumpsys gpu 2>/dev/null | head -n 45; echo \"== properties ==\"; getprop | grep -iE \"vulkan|ro.hardware.egl|ro.board.platform|sgpu|xclipse\"";
    static final String LOGS = "logcat -d -b all 2>/dev/null | tail -n 8000; echo __DM; dmesg 2>/dev/null | tail -n 3000; echo __GP; getprop";

    /* Gaming's tuning scan, as the page built it before it moved here (read only: cat, getprop, cmd thermalservice) */
    static final String PROBE = "echo TUNE_BEGIN\nr=0; [ -x \"$HOME/rish\" ] && r=1; command -v rish >/dev/null 2>&1 && r=1\nu=0; [ \"$(timeout 5 su -c \"id -u\" 2>/dev/null)\" = 0 ] && u=1\necho \"ACCESS|rish=$r|su=$u\"\nfor p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d \"$p\" ] || continue; i=${p##*/policy};\n  echo \"CPU|$i|gov=$(cat $p/scaling_governor 2>/dev/null)|govs=$(cat $p/scaling_available_governors 2>/dev/null)|max=$(cat $p/scaling_max_freq 2>/dev/null)|min=$(cat $p/scaling_min_freq 2>/dev/null)|cur=$(cat $p/scaling_cur_freq 2>/dev/null)|freqs=$(cat $p/scaling_available_frequencies 2>/dev/null)\"; done\nif [ -d /sys/kernel/gpu ]; then\n  if [ -e /sys/kernel/gpu/sgpu_dgs_enable ] || [ -e /sys/kernel/gpu/sgpu_ifpo_disable ]; then echo \"GPUKIND|sgpu\"; else echo \"GPUKIND|mali\"; fi\n  echo \"GPU|path=/sys/kernel/gpu|gnode=gpu_governor|minnode=gpu_min_clock|maxnode=gpu_max_clock|curnode=gpu_clock|div=1000|gov=$(cat /sys/kernel/gpu/gpu_governor 2>/dev/null)|govs=$(cat /sys/kernel/gpu/gpu_available_governor 2>/dev/null)|min=$(cat /sys/kernel/gpu/gpu_min_clock 2>/dev/null)|max=$(cat /sys/kernel/gpu/gpu_max_clock 2>/dev/null)|cur=$(cat /sys/kernel/gpu/gpu_clock 2>/dev/null)|freqs=$(cat /sys/kernel/gpu/gpu_freq_table 2>/dev/null)\"\n  for x in gpu_cl_boost_disable sgpu_dgs_enable sgpu_ifpo_disable; do [ -e /sys/kernel/gpu/$x ] && echo \"GPUX|$x|$(cat /sys/kernel/gpu/$x 2>/dev/null)\"; done\nelif [ -d /sys/class/kgsl/kgsl-3d0 ]; then echo \"GPUKIND|adreno\"\n  echo \"GPU|path=/sys/class/kgsl/kgsl-3d0/devfreq|gnode=governor|minnode=min_freq|maxnode=max_freq|curnode=/sys/class/kgsl/kgsl-3d0/gpuclk|div=1000000|gov=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/governor 2>/dev/null)|govs=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/available_governors 2>/dev/null)|min=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/min_freq 2>/dev/null)|max=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/max_freq 2>/dev/null)|cur=$(cat /sys/class/kgsl/kgsl-3d0/gpuclk 2>/dev/null)|freqs=$(cat /sys/class/kgsl/kgsl-3d0/gpu_available_frequencies 2>/dev/null)\"\nelse g=$(ls -d /sys/class/devfreq/*gpu* /sys/class/devfreq/*mali* /sys/class/devfreq/*g3d* 2>/dev/null | head -1);\n  if [ -n \"$g\" ]; then echo \"GPUKIND|devfreq\"; echo \"GPU|path=$g|gnode=governor|minnode=min_freq|maxnode=max_freq|curnode=$g/cur_freq|div=1000000|gov=$(cat $g/governor 2>/dev/null)|govs=$(cat $g/available_governors 2>/dev/null)|min=$(cat $g/min_freq 2>/dev/null)|max=$(cat $g/max_freq 2>/dev/null)|cur=$(cat $g/cur_freq 2>/dev/null)|freqs=$(cat $g/available_frequencies 2>/dev/null)\"; else echo \"GPUKIND|none\"; fi\nfi\necho \"THERMAL|$(cmd thermalservice 2>/dev/null | head -1)\"\necho \"ZRAM|$(cat /sys/block/zram0/disksize 2>/dev/null)\"\necho \"SOC|$(getprop ro.board.platform 2>/dev/null) $(getprop ro.hardware 2>/dev/null)\"\necho TUNE_END";

    /** The command for op with args, called by caller (its package); throws Rejected for anything not accepted. */
    public static String command(String op, String[] args, String caller, Canon canon) {
        if (op == null) throw new Rejected("no operation");
        String[] a = args == null ? new String[0] : args;
        for (String x : a) if (x == null) throw new Rejected(op + ": an argument is missing");
        switch (op) {
            case "gpu.info": count(op, a, 0, 0); return GPU_INFO;
            case "logs.collect":
                count(op, a, 0, 0);
                if (!(CORE.equals(caller) || PARALLEL.equals(caller))) throw new Rejected("logs.collect: only Core and Parallel may collect device logs");
                return LOGS;
            case "tune.probe": count(op, a, 0, 0); return PROBE;
            case "vm.grant":
            case "vm.revoke": {
                count(op, a, 0, 0);
                if (!PARALLEL.equals(caller)) throw new Rejected(op + ": only Parallel runs the Android VM lab, not " + caller);
                return op.equals("vm.grant") ? VM_GRANT : VM_REVOKE;
            }
            case "pm.install": {
                count(op, a, 1, 1);
                if (!(CORE.equals(caller) || PARALLEL.equals(caller))) throw new Rejected("pm.install: only Core and Parallel may install packages");
                if (caller == null || !PACKAGE.matcher(caller).matches()) throw new Rejected("pm.install: the caller is not an app");
                return "pm install -r -i " + caller + " '" + apk(a[0], canon) + "' 2>&1 | tail -n 2";
            }
            default:
                if (typed(op)) throw new Rejected(op + " is a typed request (kernel), not a command");
                return Scripts.command(op, a, caller);
        }
    }

    static String apk(String path, Canon canon) {
        if (path == null || !APK.matcher(path).matches() || path.contains("/./") || path.contains("/../") || path.endsWith("/..apk")) throw new Rejected("not an allowed package file: " + path);
        String c;
        try { c = canon.canonical(path); } catch (IOException e) { throw new Rejected("cannot resolve " + path); }
        if (c == null || !APK.matcher(c).matches() || c.contains("/../") || c.contains("/./")) throw new Rejected(path + " leads outside the allowed folders");
        return c;
    }

    /** Core's helper's typed requests (HelperClient "read" and "write"): exit 0, 2 refused, 1 failed. */
    public interface Kernel {
        Answer read(String path) throws IOException;
        Answer write(String path, String value) throws IOException;
    }

    /** Where Core keeps each file's value from before Meridian first changed it. */
    public interface Originals {
        String get(String path);
        void keep(String path, String value);
        /** every path with a kept value */
        java.util.Set<String> paths();
    }

    /** One answer: exit code, text, error. */
    public static final class Answer {
        public final int exit; public final String out, err;
        public Answer(int exit, String out, String err) { this.exit = exit; this.out = out == null ? "" : out; this.err = err == null ? "" : err; }
    }

    /** True for the operations kernel() answers. */
    public static boolean typed(String op) {
        return "sysfs.read".equals(op) || "sysfs.write".equals(op) || "sysfs.writeAll".equals(op) || "sysfs.restore".equals(op)
            || "sysfs.restoreAll".equals(op) || "vm.dropCaches".equals(op);
    }

    static final String DROP_CACHES = "/proc/sys/vm/drop_caches";
    static final int MAX_PAIRS = 16;

    /** A sysfs operation through the helper's typed requests; Rejected before any request for wrong arguments. */
    public static Answer kernel(String op, String[] args, String caller, Kernel k, Originals orig) throws IOException {
        String[] a = args == null ? new String[0] : args;
        for (String x : a) if (x == null) throw new Rejected(op + ": an argument is missing");
        if (op != null && op.startsWith("sysfs.")
                && !(CORE.equals(caller) || GAMING.equals(caller) || PARALLEL.equals(caller))) {
            throw new Rejected(op + ": only Core and Gaming may access hardware sysfs controls");
        }
        if ("vm.dropCaches".equals(op) && !(CORE.equals(caller) || GAMING.equals(caller) || PARALLEL.equals(caller))) {
            throw new Rejected(op + ": only Core and Parallel may drop VM caches");
        }
        switch (op == null ? "" : op) {
            case "sysfs.read": {
                count(op, a, 1, MAX_READS);
                StringBuilder out = new StringBuilder(), err = new StringBuilder();
                int exit = 0;
                for (int i = 0; i < a.length; i++) {
                    Answer r = k.read(path(a[i]));
                    out.append(i).append('=').append(r.exit == 0 ? r.out.trim() : "").append('\n');
                    if (r.exit != 0) {
                        if (exit == 0) exit = r.exit;
                        err.append(r.err).append('\n');
                    }
                }
                return new Answer(exit, out.toString(), err.toString().trim());
            }
            case "sysfs.write": {
                count(op, a, 2, 2);
                String p = path(a[0]), v = value(a[1]);
                return writeOne(k, orig, p, v);
            }
            case "sysfs.writeAll": {
                count(op, a, 2, 2 * MAX_PAIRS);
                if (a.length % 2 != 0) throw new Rejected(op + " takes PATH VALUE pairs");
                String[] ps = new String[a.length / 2], vs = new String[a.length / 2];
                for (int i = 0; i < ps.length; i++) { ps[i] = path(a[2 * i]); vs[i] = value(a[2 * i + 1]); }
                StringBuilder out = new StringBuilder(), err = new StringBuilder();
                int exit = 0;
                for (int i = 0; i < ps.length; i++) {
                    Answer r = writeOne(k, orig, ps[i], vs[i]);
                    for (String line : r.out.split("\n")) if (line.startsWith("MERIDIAN_") || line.startsWith("CORE_WHY=")) out.append(line).append('\n');
                    if (r.exit != 0) {
                        if (exit == 0) exit = r.exit;
                        if (!r.err.isEmpty()) err.append(r.err).append('\n');
                    }
                }
                return new Answer(exit, out.append(exit == 0 ? "NOW=done\n" : "NOW=partial\n").toString(), err.toString().trim());
            }
            case "vm.dropCaches": {
                count(op, a, 0, 0);
                Answer w = k.write(DROP_CACHES, "3");
                return w.exit == 0 ? new Answer(0, "NOW=done\n", w.err) : new Answer(w.exit, "MERIDIAN_REFUSED " + DROP_CACHES + "\n", w.err);
            }
            case "sysfs.restore": {
                count(op, a, 1, 1);
                String p = path(a[0]), v = orig.get(p);
                if (v != null && SysFile.goodValue(v)) {
                    Answer w = k.write(p, v);
                    if (w.exit != 0) return new Answer(w.exit, "MERIDIAN_REFUSED " + p + "\n", w.err);
                }
                return readBack(k, p, v);
            }
            case "sysfs.restoreAll": {
                count(op, a, 0, 0);
                StringBuilder out = new StringBuilder(), err = new StringBuilder();
                int exit = 0;
                for (String p : new java.util.TreeSet<>(orig.paths())) {
                    String v = orig.get(p);
                    if (v == null || !SysFile.goodValue(v)) continue;
                    Answer w = k.write(path(p), v);
                    Answer verified = w.exit == 0 ? readBack(k, p, v) : new Answer(w.exit, "MERIDIAN_REFUSED " + p + "\n", w.err);
                    if (verified.exit != 0) {
                        if (exit == 0) exit = verified.exit;
                        out.append("MERIDIAN_REFUSED ").append(p).append('\n');
                        if (!verified.err.isEmpty()) err.append(verified.err).append('\n');
                    }
                }
                return new Answer(exit, out.append(exit == 0 ? "NOW=done\n" : "NOW=partial\n").toString(), err.toString().trim());
            }
            default: throw new Rejected("unknown operation " + op);
        }
    }

    private static String value(String v) {
        if (!SysFile.goodValue(v) || !v.equals(v.trim())) throw new Rejected("not an allowed value: " + v);
        return v;
    }

    /* keeps the original once, writes, reads back */
    private static Answer writeOne(Kernel k, Originals orig, String p, String v) throws IOException {
        if (orig.get(p) == null) {
            Answer before = k.read(p);
            if (before.exit != 0) return new Answer(before.exit, "MERIDIAN_NOACCESS\nCORE_WHY=the original value cannot be read, so it could not be put back\n", before.err);
            orig.keep(p, before.out.trim());
        }
        Answer w = k.write(p, v);
        if (w.exit != 0) return new Answer(w.exit, "MERIDIAN_REFUSED " + p + "\n", w.err);
        return readBack(k, p, v);
    }

    private static Answer readBack(Kernel k, String p, String want) throws IOException {
        Answer r = k.read(p);
        if (r.exit != 0) return new Answer(r.exit, "MERIDIAN_NOACCESS " + p + "\n", r.err);
        String now = r.out.trim();
        boolean refused = want != null && !want.equals(now);
        return new Answer(refused ? 1 : 0,
            "NOW=" + now + "\n" + (refused ? "MERIDIAN_REFUSED " + p + "\n" : ""), r.err);
    }

    /** A first look at a path in Core (absolute, under /sys/ or /proc/sys/); the helper's SysFile decides after links. */
    static String path(String p) {
        boolean ok = false;
        for (String r : SysFile.ROOTS) if (p.startsWith(r) && p.length() > r.length()) ok = true;
        if (!ok) throw new Rejected("not an allowed path: " + p);
        return p;
    }

    private static void count(String op, String[] a, int min, int max) {
        if (a.length < min || a.length > max)
            throw new Rejected(String.format(Locale.ROOT, "%s takes %d to %d arguments, not %d", op, min, max, a.length));
    }
}
