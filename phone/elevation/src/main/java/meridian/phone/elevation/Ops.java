package meridian.phone.elevation;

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
 * <li>pm.install PATH: installs an .apk under /storage/emulated/0, /sdcard or /data/local/tmp, the calling app as installer.</li>
 * <li>sysfs.read LEVEL PATH...: each file as "N=value" (up to 32 paths).</li>
 * <li>sysfs.write LEVEL PATH VALUE: keeps the original (once) in $HOME/.meridian/tuning-orig, writes, reads back
 *     ("NOW=..."; "MERIDIAN_REFUSED PATH" when the kernel kept another value).</li>
 * <li>sysfs.restore LEVEL PATH: puts the kept original back, after checking it is a plain value.</li>
 * <li>tune.probe: Gaming's tuning scan (CPU policies, the GPU and its nodes, thermal, zram, SoC), read only.</li>
 * </ul>
 * LEVEL is "shell" (Core's helper, the shell user) or "root" (through su on a rooted phone). A path must be absolute,
 * under /sys/ or /proc/sys/, made of [A-Za-z0-9_.,:@+-] segments without "." or "..", and still under those roots after
 * the phone resolves its links (Canon). A value is 1 to 64 characters of [A-Za-z0-9_.,:@+ -] without a leading or
 * trailing space.
 * Sources: https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges (give a page narrow,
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

    static final Pattern SEGMENT = Pattern.compile("[A-Za-z0-9_.,:@+-]{1,128}");
    static final Pattern VALUE = Pattern.compile("[A-Za-z0-9_.,:@+-]([A-Za-z0-9_.,:@+ -]{0,62}[A-Za-z0-9_.,:@+-])?");
    static final Pattern APK = Pattern.compile("/(storage/emulated/0|sdcard|data/local/tmp)(/[A-Za-z0-9_.()@+ -]{1,128}){1,8}\\.apk");
    static final Pattern PACKAGE = Pattern.compile("[a-zA-Z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+");
    static final int MAX_READS = 32;

    static final String GPU_INFO = "dumpsys gpu 2>/dev/null | head -n 45; echo \"== properties ==\"; getprop | grep -iE \"vulkan|ro.hardware.egl|ro.board.platform|sgpu|xclipse\"";
    static final String LOGS = "logcat -d -b all 2>/dev/null | tail -n 8000; echo __DM; dmesg 2>/dev/null | tail -n 3000; echo __GP; getprop";
    /* the same home and originals folder Gaming's tuning always used, so values kept by older versions still restore */
    static final String HOME = "for d in /data/local/tmp /sdcard; do if mkdir -p \"$d/.meridian\" 2>/dev/null && [ -w \"$d/.meridian\" ]; then HOME=$d; break; fi; done\n";
    static final String ORIG = "O=\"$HOME/.meridian/tuning-orig\"; if [ -z \"$HOME\" ] || [ \"$HOME\" = / ] || ! mkdir -p \"$O\" 2>/dev/null || [ ! -w \"$O\" ]; then echo \"MERIDIAN_NOACCESS\"; echo \"CORE_WHY=no writable folder to keep the original values\"; exit 1; fi\n";

    /* Gaming's tuning scan, as the page built it before it moved here (read only: cat, getprop, cmd thermalservice) */
    static final String PROBE = "echo TUNE_BEGIN\nr=0; [ -x \"$HOME/rish\" ] && r=1; command -v rish >/dev/null 2>&1 && r=1\nu=0; [ \"$(timeout 5 su -c \"id -u\" 2>/dev/null)\" = 0 ] && u=1\necho \"ACCESS|rish=$r|su=$u\"\nfor p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d \"$p\" ] || continue; i=${p##*/policy};\n  echo \"CPU|$i|gov=$(cat $p/scaling_governor 2>/dev/null)|govs=$(cat $p/scaling_available_governors 2>/dev/null)|max=$(cat $p/scaling_max_freq 2>/dev/null)|min=$(cat $p/scaling_min_freq 2>/dev/null)|cur=$(cat $p/scaling_cur_freq 2>/dev/null)|freqs=$(cat $p/scaling_available_frequencies 2>/dev/null)\"; done\nif [ -d /sys/kernel/gpu ]; then\n  if [ -e /sys/kernel/gpu/sgpu_dgs_enable ] || [ -e /sys/kernel/gpu/sgpu_ifpo_disable ]; then echo \"GPUKIND|sgpu\"; else echo \"GPUKIND|mali\"; fi\n  echo \"GPU|path=/sys/kernel/gpu|gnode=gpu_governor|minnode=gpu_min_clock|maxnode=gpu_max_clock|curnode=gpu_clock|div=1000|gov=$(cat /sys/kernel/gpu/gpu_governor 2>/dev/null)|govs=$(cat /sys/kernel/gpu/gpu_available_governor 2>/dev/null)|min=$(cat /sys/kernel/gpu/gpu_min_clock 2>/dev/null)|max=$(cat /sys/kernel/gpu/gpu_max_clock 2>/dev/null)|cur=$(cat /sys/kernel/gpu/gpu_clock 2>/dev/null)|freqs=$(cat /sys/kernel/gpu/gpu_freq_table 2>/dev/null)\"\n  for x in gpu_cl_boost_disable sgpu_dgs_enable sgpu_ifpo_disable; do [ -e /sys/kernel/gpu/$x ] && echo \"GPUX|$x|$(cat /sys/kernel/gpu/$x 2>/dev/null)\"; done\nelif [ -d /sys/class/kgsl/kgsl-3d0 ]; then echo \"GPUKIND|adreno\"\n  echo \"GPU|path=/sys/class/kgsl/kgsl-3d0/devfreq|gnode=governor|minnode=min_freq|maxnode=max_freq|curnode=/sys/class/kgsl/kgsl-3d0/gpuclk|div=1000000|gov=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/governor 2>/dev/null)|govs=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/available_governors 2>/dev/null)|min=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/min_freq 2>/dev/null)|max=$(cat /sys/class/kgsl/kgsl-3d0/devfreq/max_freq 2>/dev/null)|cur=$(cat /sys/class/kgsl/kgsl-3d0/gpuclk 2>/dev/null)|freqs=$(cat /sys/class/kgsl/kgsl-3d0/gpu_available_frequencies 2>/dev/null)\"\nelse g=$(ls -d /sys/class/devfreq/*gpu* /sys/class/devfreq/*mali* /sys/class/devfreq/*g3d* 2>/dev/null | head -1);\n  if [ -n \"$g\" ]; then echo \"GPUKIND|devfreq\"; echo \"GPU|path=$g|gnode=governor|minnode=min_freq|maxnode=max_freq|curnode=$g/cur_freq|div=1000000|gov=$(cat $g/governor 2>/dev/null)|govs=$(cat $g/available_governors 2>/dev/null)|min=$(cat $g/min_freq 2>/dev/null)|max=$(cat $g/max_freq 2>/dev/null)|cur=$(cat $g/cur_freq 2>/dev/null)|freqs=$(cat $g/available_frequencies 2>/dev/null)\"; else echo \"GPUKIND|none\"; fi\nfi\necho \"THERMAL|$(cmd thermalservice 2>/dev/null | head -1)\"\necho \"ZRAM|$(cat /sys/block/zram0/disksize 2>/dev/null)\"\necho \"SOC|$(getprop ro.board.platform 2>/dev/null) $(getprop ro.hardware 2>/dev/null)\"\necho TUNE_END";

    /**
     * The one place a checked value is written to a checked sysfs or /proc/sys path: an echo through R (the path and the
     * value already passed sysPath and value). When Core's helper gets a typed write request, this method is the change.
     */
    static String write(String path, String value) { return "R 'echo " + value + " > " + path + "'\n"; }

    /** The command for op with args, called by caller (its package); throws Rejected for anything not accepted. */
    public static String command(String op, String[] args, String caller, Canon canon) {
        if (op == null) throw new Rejected("no operation");
        String[] a = args == null ? new String[0] : args;
        for (String x : a) if (x == null) throw new Rejected(op + ": an argument is missing");
        switch (op) {
            case "gpu.info": count(op, a, 0, 0); return GPU_INFO;
            case "logs.collect": count(op, a, 0, 0); return LOGS;
            case "tune.probe": count(op, a, 0, 0); return PROBE;
            case "pm.install": {
                count(op, a, 1, 1);
                if (caller == null || !PACKAGE.matcher(caller).matches()) throw new Rejected("pm.install: the caller is not an app");
                return "pm install -r -i " + caller + " '" + apk(a[0], canon) + "' 2>&1 | tail -n 2";
            }
            case "sysfs.read": {
                count(op, a, 2, MAX_READS + 1);
                StringBuilder b = new StringBuilder(runner(a[0]));
                for (int i = 1; i < a.length; i++) b.append("echo \"").append(i - 1).append("=$(R 'cat ").append(sysPath(a[i], canon)).append("' 2>/dev/null)\"\n");
                return b.toString();
            }
            case "sysfs.write": {
                count(op, a, 3, 3);
                String r = runner(a[0]), p = sysPath(a[1], canon), v = value(a[2]), k = key(p);
                return r + HOME + ORIG
                    + "if [ ! -f \"$O/" + k + "\" ]; then R 'cat " + p + "' > \"$O/" + k + "\" 2>/dev/null; echo '" + k + " " + p + "' >> \"$O/.index\"; fi\n"
                    + write(p, v)
                    + "n=$(R 'cat " + p + "' 2>/dev/null); echo \"NOW=$n\"; [ \"$n\" = '" + v + "' ] || echo 'MERIDIAN_REFUSED " + p + "'\n";
            }
            case "sysfs.restore": {
                count(op, a, 2, 2);
                String r = runner(a[0]), p = sysPath(a[1], canon), k = key(p);
                return r + HOME
                    + "O=\"$HOME/.meridian/tuning-orig\"\n"
                    + "if [ -f \"$O/" + k + "\" ]; then v=$(cat \"$O/" + k + "\"); case \"$v\" in *[!A-Za-z0-9_.,:@+\\ -]*|'') echo 'MERIDIAN_REFUSED " + p + "';; *) R \"echo $v > " + p + "\";; esac; fi\n"
                    + "echo \"NOW=$(R 'cat " + p + "' 2>/dev/null)\"\n";
            }
            default: throw new Rejected("unknown operation " + op);
        }
    }

    /** "shell" or "root": the R function every sysfs operation runs its file commands through. */
    static String runner(String level) {
        if ("shell".equals(level)) return "R(){ sh -c \"$1\"; }\n";
        if ("root".equals(level)) return "R(){ su -c \"$1\"; }\n";
        throw new Rejected("unknown level " + level);
    }

    /** A sysfs or /proc/sys path that stays there after its links are resolved. */
    public static String sysPath(String path, Canon canon) {
        if (!under(path)) throw new Rejected("not an allowed path: " + path);
        String c;
        try { c = canon.canonical(path); } catch (IOException e) { throw new Rejected("cannot resolve " + path); }
        if (c == null || !under(c)) throw new Rejected(path + " leads outside /sys and /proc/sys");
        return c;
    }

    static boolean under(String p) {
        String rest;
        if (p == null) return false;
        if (p.startsWith("/sys/")) rest = p.substring(5);
        else if (p.startsWith("/proc/sys/")) rest = p.substring(10);
        else return false;
        if (rest.isEmpty() || rest.length() > 512) return false;
        for (String s : rest.split("/", -1)) if (s.equals(".") || s.equals("..") || !SEGMENT.matcher(s).matches()) return false;
        return true;
    }

    public static String value(String v) {
        if (v == null || !VALUE.matcher(v).matches()) throw new Rejected("not an allowed value: " + v);
        return v;
    }

    static String apk(String path, Canon canon) {
        if (path == null || !APK.matcher(path).matches() || path.contains("/./") || path.contains("/../") || path.endsWith("/..apk")) throw new Rejected("not an allowed package file: " + path);
        String c;
        try { c = canon.canonical(path); } catch (IOException e) { throw new Rejected("cannot resolve " + path); }
        if (c == null || !APK.matcher(c).matches() || c.contains("/../") || c.contains("/./")) throw new Rejected(path + " leads outside the allowed folders");
        return c;
    }

    /** The name Gaming's tuning keeps a file's original under (the same as before, so old originals still restore). */
    static String key(String path) { return path.replaceAll("[^A-Za-z0-9]+", "_"); }

    private static void count(String op, String[] a, int min, int max) {
        if (a.length < min || a.length > max)
            throw new Rejected(String.format(Locale.ROOT, "%s takes %d to %d arguments, not %d", op, min, max, a.length));
    }
}
