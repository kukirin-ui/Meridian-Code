package meridian.hardware.system;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Core's reading of the phone for the tlm.phone port: the suite's one reader of the phone's sensors and facts. Core runs
 * {@link #cmd()} through its helper every 2 s while an app wants readings and publishes {@link #json(String, long)};
 * every page (Chat, Gaming, the bench, the Deck) reads tlm.phone through core-telemetry.js and reads nothing itself.
 *
 * tlm.phone: { at, zones:[{n,t,type}], cpu, gpu, battery, status, memTotal, memAvail, swapTotal, swapFree (kB),
 *              batt:{level,status,health}, net:{rxBytes,txBytes,rxPackets,txPackets}, load1 (the 1-minute load),
 *              stat:{total,idle} (jiffies from the first line of /proc/stat), clk (MClock rows), gpuBusy,
 *              heat (the phone's one temperature: heat() below), disk:{dataTotal,dataFree,sharedTotal,sharedFree} (kB: /data holds the apps and Termux's home, the other is shared storage) }
 * cpu is a temperature in °C, not a load. A percent (cpuPct) and byte rates (rx, tx) need two readings; core-telemetry.js
 * computes them. Only what changes is here. What does not (the device's names, the chip, the CPU's features) is the profile on prm.platform
 * (hardware/platform Platform), built once.
 * Plain Java: the JVM tests run it.
 */
public final class PhoneTlm {
    private PhoneTlm() { }

    /** GPU and CPU clocks (rows GN|GL|GT|C|P, parsed on the page by MClock.parse), and the GPU's busy share (GB|) */
    static final String CLOCKS = String.join("\n",
        "gn=; gl=; gt=",
        "if [ -r /sys/kernel/gpu/gpu_clock ]; then d=/sys/kernel/gpu; gn=$d/gpu_clock; gl=$d/gpu_max_clock; gt=$d/gpu_freq_table; [ -r $gt ] || gt=$d/gpu_available_frequencies",
        "elif [ -r /sys/class/kgsl/kgsl-3d0/gpuclk ]; then d=/sys/class/kgsl/kgsl-3d0; gn=$d/gpuclk; gl=$d/devfreq/max_freq; [ -r $gl ] || gl=$d/max_gpuclk; gt=$d/gpu_available_frequencies; [ -r $gt ] || gt=$d/devfreq/available_frequencies",
        "else d=$(ls -d /sys/class/devfreq/*gpu* /sys/class/devfreq/*mali* /sys/class/devfreq/*g3d* 2>/dev/null | head -n 1)",
        "  if [ -n \"$d\" ]; then gn=$d/cur_freq; gl=$d/max_freq; gt=$d/available_frequencies",
        "  else for f in /sys/class/misc/mali0/device/clock /sys/devices/platform/gpu/clock; do [ -r $f ] && { gn=$f; break; }; done; fi",
        "fi",
        "[ -n \"$gn\" ] && echo \"GN|$gn|$(head -c 40 $gn 2>/dev/null)\"",
        "[ -n \"$gl\" ] && echo \"GL|$gl|$(head -c 40 $gl 2>/dev/null)\"",
        "[ -n \"$gt\" ] && echo \"GT|$gt|$(cat $gt 2>/dev/null | tr '\\n' ' ' | head -c 600)\"",
        "for p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d $p ] || continue; r=$(cat $p/related_cpus 2>/dev/null); f=${r%% *}; echo \"C|$p|$r|$(cat $p/scaling_cur_freq 2>/dev/null)|$(cat $p/scaling_max_freq 2>/dev/null)|$(cat $p/cpuinfo_max_freq 2>/dev/null)|$(cat $p/scaling_min_freq 2>/dev/null)|$(cat /sys/devices/system/cpu/cpu$f/cpu_capacity 2>/dev/null)\"; done",
        "echo \"P|$(grep -E \"^(processor|CPU part)\" /proc/cpuinfo 2>/dev/null | tr -d \" \\t\" | tr \"\\n\" \" \")\"",
        // Samsung, Qualcomm, MediaTek, Tensor and other Mali kernels: each has its own file, the first number in it is the share in percent
        "for f in /sys/kernel/gpu/gpu_busy /sys/kernel/gpu/gpu_utilization /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage /sys/kernel/ged/hal/gpu_utilization /sys/class/misc/mali0/device/utilization /sys/kernel/gpu/gpu_load; do"
            + " [ -r $f ] && g=$(head -c 40 $f 2>/dev/null) && [ -n \"$g\" ] && echo \"GB|$g\" && break; done");

    /** the helper's command: Android's thermal service (live HAL readings and the throttling status), memory and swap,
     *  the battery service, network bytes, the clocks */
    public static String cmd() {
        StringBuilder b = new StringBuilder();
        // the live values; a phone whose service has none now still tells the last ones it kept
        b.append("th=$(dumpsys thermalservice 2>/dev/null); tl=$(echo \"$th\" | sed -n '/Current temperatures from HAL/,/Current cooling devices/p')\n");
        b.append("case \"$tl\" in *mValue=*) echo \"$tl\";; *) echo \"$th\" | grep 'Temperature{mValue=';; esac\n");
        b.append("echo \"TS|$(echo \"$th\" | grep -m1 -i 'Thermal Status' | grep -oE '[0-9]+' | head -n 1)\"\n");
        b.append("echo MEM; grep -E '^(MemTotal|MemAvailable|GpuFreePagePool|GPUReclaim|SwapTotal|SwapFree):' /proc/meminfo\n");
        b.append("echo \"PSIM|$(cat /proc/pressure/memory 2>/dev/null | tr '\\n' ' ')\"\n");
        b.append("echo RAMPLUS; settings get global ram_expand_size 2>/dev/null; settings get global zram_size 2>/dev/null\n");
        b.append("echo BATT; dumpsys battery 2>/dev/null | grep -E '^  (level|status|health|temperature):'\n");
        b.append(CLOCKS).append('\n');
        b.append("df -k /data /storage/emulated/0 2>/dev/null | awk 'NR>1{print \"DF|\" $NF \"|\" $2 \"|\" $4}'\n");
        b.append("echo NETDEV; cat /proc/net/dev\n");
        b.append("echo \"LOAD|$(cut -d' ' -f1 /proc/loadavg 2>/dev/null)\"\n");
        b.append("echo \"STAT|$(head -n 1 /proc/stat 2>/dev/null)\"");
        return b.toString();
    }

    private static final Pattern T = Pattern.compile("mValue=(-?[\\d.]+), mType=(-?\\d+), mName=([^,}]+)");
    private static final Pattern M = Pattern.compile("^(MemTotal|MemAvailable|GpuFreePagePool|GPUReclaim|SwapTotal|SwapFree):\\s+(\\d+)", Pattern.MULTILINE);
    private static final Pattern B = Pattern.compile("^  (level|status|health|temperature):\\s*(-?\\d+)", Pattern.MULTILINE);

    /** the kernel's pressure on memory (docs.kernel.org/accounting/psi.html): the share of the last ten seconds in which some,
        or all, working programs waited for memory */
    private static final Pattern PSI = Pattern.compile("some avg10=(\\d{1,3}\\.\\d+).*?full avg10=(\\d{1,3}\\.\\d+)");

    private static final Pattern NOT_THE_PHONE = Pattern.compile("usb|charg|chg|pa_therm|bcl", Pattern.CASE_INSENSITIVE);
    private static final java.util.Set<Integer> INSIDE = java.util.Set.of(0, 1, 2, 9, 10, 11, 13);

    /**
     * The phone's temperature, the one number every screen shows: its skin (type 3, what you feel and what Android itself uses
     * for heat warnings); without a skin sensor the hottest of CPU, GPU, battery, NPU, TPU, display and chip. Never the USB port
     * or the charger (they warm up while charging), nor the battery-limit values (BCL: volts, amps, percent, not degrees).
     * Android's own type numbers: 0 CPU, 1 GPU, 2 battery, 3 skin, 9 NPU, 10 TPU, 11 display, 13 chip.
     * -999 when no sensor of the kind answered.
     */
    static double heat(Map<String, double[]> zones) {
        double skin = -999, inside = -999;
        for (Map.Entry<String, double[]> e : zones.entrySet()) {
            double t = e.getValue()[0]; int type = (int) e.getValue()[1];
            if (t <= 0 || t >= 120) continue;
            if (type == 3) skin = Math.max(skin, t);
            else if (INSIDE.contains(type) && !NOT_THE_PHONE.matcher(e.getKey()).find()) inside = Math.max(inside, t);
        }
        return skin > -999 ? skin : inside;
    }

    /** the tlm.phone value from the helper's output, or null when nothing was read. The last reading of a sensor wins. */
    public static String json(String out, long at) {
        Map<String, double[]> z = new LinkedHashMap<String, double[]>();
        Matcher m = T.matcher(out);
        while (m.find()) {
            double v; int type;
            try { v = Double.parseDouble(m.group(1)); type = Integer.parseInt(m.group(2)); } catch (NumberFormatException e) { continue; }
            if (v <= -30 || v >= 150) continue;
            z.put(m.group(3).trim(), new double[] { Math.round(v * 10) / 10.0, type });
        }
        Map<String, Long> mem = new LinkedHashMap<String, Long>();
        Matcher mm = M.matcher(out);
        while (mm.find()) mem.put(mm.group(1), Long.parseLong(mm.group(2)));
        Map<String, Integer> batt = new LinkedHashMap<String, Integer>();
        int bi = out.indexOf("\nBATT\n");
        if (bi < 0 && out.startsWith("BATT\n")) bi = 0;
        if (bi >= 0) {
            Matcher bm = B.matcher(out.substring(bi));
            while (bm.find()) { try { batt.put(bm.group(1), Integer.parseInt(bm.group(2))); } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ } }
        }
        if (z.isEmpty() && mem.isEmpty() && batt.isEmpty()) return null;
        long ramPlusMb = ramPlusMb(out);

        double cpu = -999, gpu = -999, bat = -999;
        StringBuilder sb = new StringBuilder("{\"at\":").append(at).append(",\"zones\":[");
        boolean first = true;
        for (Map.Entry<String, double[]> e : z.entrySet()) {
            double t = e.getValue()[0]; int type = (int) e.getValue()[1];
            if (type == 0) cpu = Math.max(cpu, t); else if (type == 1) gpu = Math.max(gpu, t);
            else if (type == 2 && !e.getKey().toLowerCase().contains("sub")) bat = Math.max(bat, t);
            String n = e.getKey().replaceAll("[^A-Za-z0-9_ .-]", "");
            if (!first) sb.append(','); first = false;
            sb.append("{\"n\":\"").append(n.substring(0, Math.min(64, n.length()))).append("\",\"t\":").append(t).append(",\"type\":").append(type).append('}');
        }
        sb.append(']');
        /* the battery service's own temperature (tenths of a degree) only when the thermal service gave no battery */
        if (bat <= -999 && batt.containsKey("temperature")) { double t = batt.get("temperature") / 10.0; if (t > -30 && t < 150) bat = t; }
        if (cpu > -999) sb.append(",\"cpu\":").append(cpu);
        if (gpu > -999) sb.append(",\"gpu\":").append(gpu);
        if (bat > -999) sb.append(",\"battery\":").append(bat);
        double heat = heat(z);
        if (heat > -999) sb.append(",\"heat\":").append(heat);
        String ts = row(out, "TS|");
        if (ts != null && ts.matches("\\d+")) sb.append(",\"status\":").append(ts);
        /* What the graphics driver keeps ready after a model on the GPU ended is not in MemAvailable, yet the kernel takes it back
           the moment somebody needs it (Samsung: GpuFreePagePool, 2.4 GB on the S26 on 28 December; mainline: GPUReclaim,
           patchwork.kernel.org/series/1254046). It is free memory, so it is counted as such in the one place that reads it. */
        long pool = mem.getOrDefault("GpuFreePagePool", 0L) + mem.getOrDefault("GPUReclaim", 0L);
        if (pool > 0 && mem.containsKey("MemAvailable") && mem.containsKey("MemTotal")) {
            mem.put("MemAvailable", Math.min(mem.get("MemTotal"), mem.get("MemAvailable") + pool));
            sb.append(",\"gpuPool\":").append(pool);
        }
        String[][] names = { { "MemTotal", "memTotal" }, { "MemAvailable", "memAvail" }, { "SwapTotal", "swapTotal" }, { "SwapFree", "swapFree" } };
        for (String[] n : names) if (mem.containsKey(n[0])) sb.append(",\"").append(n[1]).append("\":").append(mem.get(n[0]));
        if (ramPlusMb >= 0) sb.append(",\"ramPlusMB\":").append(ramPlusMb);
        String psi = row(out, "PSIM|");
        Matcher pm = psi == null ? null : PSI.matcher(psi);
        if (pm != null && pm.find()) sb.append(",\"psi\":{\"some\":").append(pm.group(1)).append(",\"full\":").append(pm.group(2)).append('}');
        long memTotal = mem.containsKey("MemTotal") ? mem.get("MemTotal") : -1;
        long memAvailable = mem.containsKey("MemAvailable") ? mem.get("MemAvailable") : -1;
        long swapTotal = mem.containsKey("SwapTotal") ? mem.get("SwapTotal") : -1;
        long swapFree = mem.containsKey("SwapFree") ? mem.get("SwapFree") : -1;
        double physicalAvailPct = memoryPercent(memAvailable, memTotal, -1, -1, 0);
        double combinedAvailPct = memoryPercent(memAvailable, memTotal, swapFree, swapTotal, ramPlusMb);
        if (physicalAvailPct >= 0) sb.append(",\"physicalAvailPct\":").append(round1(physicalAvailPct));
        if (combinedAvailPct >= 0) {
            sb.append(",\"availPct\":").append(round1(combinedAvailPct));
            sb.append(",\"physicalUsedPct\":").append(round1(100 - physicalAvailPct));
            sb.append(",\"memUsedPct\":").append(round1(100 - combinedAvailPct));
            sb.append(",\"ramPlusEnabled\":").append(ramPlusMb > 0 && swapTotal > 0 && swapFree >= 0 && swapFree <= swapTotal);
        }
        if (batt.containsKey("level") || batt.containsKey("status") || batt.containsKey("health")) {
            sb.append(",\"batt\":{"); boolean f = true;
            for (String k : new String[] { "level", "status", "health" }) if (batt.containsKey(k)) { if (!f) sb.append(','); f = false; sb.append('"').append(k).append("\":").append(batt.get(k)); }
            sb.append('}');
        }
        /* /proc/net/dev: "iface: rxBytes rxPackets errs drop fifo frame compressed multicast txBytes txPackets ..." */
        int at0 = out.indexOf("NETDEV");
        if (at0 >= 0) {
            long rb = 0, rp = 0, tb = 0, tp = 0; boolean any = false;
            for (String l : out.substring(at0).split("\n")) {
                int c = l.indexOf(':'); if (c < 0) continue;
                String name = l.substring(0, c).trim(); if (name.equals("lo") || name.contains(" ") || name.length() == 0) continue;
                String[] f = l.substring(c + 1).trim().split("\\s+"); if (f.length < 10) continue;
                try { rb += Long.parseLong(f[0]); rp += Long.parseLong(f[1]); tb += Long.parseLong(f[8]); tp += Long.parseLong(f[9]); any = true; } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Long.html#parseLong(java.lang.String) */ }
            }
            if (any) sb.append(",\"net\":{\"rxBytes\":").append(rb).append(",\"txBytes\":").append(tb).append(",\"rxPackets\":").append(rp).append(",\"txPackets\":").append(tp).append('}');
        }
        StringBuilder clk = new StringBuilder();
        String gb = null;
        for (String l : out.split("\n")) {
            if (l.startsWith("GN|") || l.startsWith("GL|") || l.startsWith("GT|") || l.startsWith("C|") || l.startsWith("P|")) clk.append(l).append('\n');
            else if (l.startsWith("GB|")) gb = l.substring(3).trim();
        }
        if (clk.length() > 0) sb.append(",\"clk\":\"").append(esc(clk.toString())).append('"');
        if (gb != null) { Matcher g = Pattern.compile("(\\d+(?:\\.\\d+)?)").matcher(gb); if (g.find()) sb.append(",\"gpuBusy\":").append(Double.parseDouble(g.group(1))); }
        long[] disk = { -1, -1, -1, -1 };
        for (String l : out.split("\n")) {
            if (!l.startsWith("DF|")) continue;
            String[] f = l.split("\\|"); if (f.length < 4) continue;
            int at1 = f[1].equals("/data") ? 0 : f[1].startsWith("/storage/emulated") ? 2 : -1; if (at1 < 0) continue;
            try { disk[at1] = Long.parseLong(f[2].trim()); disk[at1 + 1] = Long.parseLong(f[3].trim()); } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Long.html#parseLong(java.lang.String) */ }
        }
        if (disk[0] >= 0 || disk[2] >= 0) {
            sb.append(",\"disk\":{"); boolean f = true; String[] dn = { "dataTotal", "dataFree", "sharedTotal", "sharedFree" };
            for (int i = 0; i < 4; i++) if (disk[i] >= 0) { if (!f) sb.append(','); f = false; sb.append('"').append(dn[i]).append("\":").append(disk[i]); }
            sb.append('}');
        }
        String load = row(out, "LOAD|");
        if (load != null && load.matches("[0-9]+(\\.[0-9]+)?")) sb.append(",\"load1\":").append(load);
        String stat = row(out, "STAT|");
        if (stat != null) {
            String[] f = stat.trim().split("\\s+");
            if (f.length >= 5 && "cpu".equals(f[0])) {
                try {
                    long total = 0;
                    int n = Math.min(8, f.length - 1);
                    for (int i = 1; i <= n; i++) total += Long.parseLong(f[i]);
                    long idle = Long.parseLong(f[4]);
                    if (f.length > 5) idle += Long.parseLong(f[5]);
                    sb.append(",\"stat\":{\"total\":").append(total).append(",\"idle\":").append(idle).append('}');
                } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Long.html#parseLong(java.lang.String) */ }
            }
        }
        return sb.append('}').toString();
    }

    /** One authoritative available-memory calculation for the UI and Memory Governor. Inputs and swap are kB. */
    public static double memoryPercent(long available, long total, long swapFree, long swapTotal, long ramPlusMb) {
        double physical = percent(available, total);
        if (physical < 0 || ramPlusMb <= 0) return physical;
        if (swapTotal <= 0 || swapFree < 0 || swapFree > swapTotal) return physical;
        long virtualKb = Math.min(swapTotal, ramPlusMb * 1024L);
        long freeKb = Math.min(swapFree, virtualKb);
        if (Long.MAX_VALUE - total < virtualKb || Long.MAX_VALUE - available < freeKb) return physical;
        double combined = percent(available + freeKb, total + virtualKb);
        return combined >= 0 ? combined : physical;
    }

    private static double percent(long available, long total) {
        if (total <= 0 || available < 0 || available > total) return -1;
        double p = (double) available * 100.0 / total;
        return Double.isFinite(p) && p >= 0 && p <= 100 ? p : -1;
    }

    private static double round1(double n) { return Math.round(n * 10.0) / 10.0; }

    /** Samsung RAM Plus setting, in MiB; -1 when the helper could not read a supported setting. */
    static long ramPlusMb(String out) {
        if (out == null) return -1;
        int at = out.indexOf("RAMPLUS\n");
        if (at < 0) return -1;
        String[] lines = out.substring(at + 8).split("\n");
        for (String line : lines) {
            String s = line.trim();
            if (s.isEmpty() || "null".equalsIgnoreCase(s) || "-1".equals(s)) continue;
            try {
                long n = Long.parseLong(s);
                if (n == 0) return 0;
                if (n == 2 || n == 4 || n == 6 || n == 8 || n == 12) return n * 1024;
                if (n == 2048 || n == 4096 || n == 6144 || n == 8192 || n == 12288) return n;
            } catch (NumberFormatException ignored) { }
        }
        return -1;
    }

    private static String row(String out, String tag) {
        for (String l : out.split("\n")) if (l.startsWith(tag)) return l.substring(tag.length()).trim();
        return null;
    }

    static String esc(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c == '\n') b.append("\\n");
            else if (c == '\t') b.append("\\t");
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.toString();
    }
}
