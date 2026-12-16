package com.meridian.shell;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The old bench engine (smali d, its worker c, the heat check D). One run at a time.
 * Status is idle, running:<kind>, done or aborted. The result object is whatever the run produced.
 */
public final class GamingBench {
    public final AtomicBoolean abort = new AtomicBoolean(false);
    public volatile String status = "idle";
    public volatile JSONObject result;

    /** d.a. durationMs is the number the page asked for, already clamped by the caller. */
    public void run(String kind, long durationMs, float heatC) throws Exception {
        abort.set(false);
        status = "running:" + kind;
        result = null;
        JSONObject out;
        if ("cpu1".equals(kind)) out = cpu(1, durationMs, heatC);
        else if ("cpuN".equals(kind)) out = cpu(Runtime.getRuntime().availableProcessors(), durationMs, heatC);
        else if ("ram".equals(kind)) out = ram(durationMs, heatC);
        else throw new IllegalArgumentException("kind");
        result = out;
        status = abort.get() ? "aborted" : "done";
    }

    /** A missing, malformed, or unreadable thermal set is unsafe for a heat-limited run. */
    boolean tooHot(float heatC) {
        return thermalLimitReached(thermalZones(), heatC);
    }

    /** Package-visible for deterministic policy tests without reading device sysfs. */
    static boolean thermalLimitReached(JSONArray zones, float heatC) {
        if (Float.isNaN(heatC) || Float.isInfinite(heatC) || zones == null) return true;
        double hottest = Double.NEGATIVE_INFINITY;
        boolean known = false;
        for (int i = 0; i < zones.length(); i++) {
            JSONObject zone = zones.optJSONObject(i);
            if (zone == null) continue;
            double value = zone.optDouble("c", Double.NaN);
            if (Double.isNaN(value) || Double.isInfinite(value)) continue;
            known = true;
            if (value > hottest) hottest = value;
        }
        return !known || hottest >= heatC;
    }

    /** MainActivity.R: up to 24 thermal_zone entries, {name, c}, millidegrees become °C, one decimal. */
    public static JSONArray thermalZones() {
        JSONArray out = new JSONArray();
        try {
            File[] all = new File("/sys/class/thermal").listFiles();
            if (all == null) return out;
            Arrays.sort(all);
            for (File z : all) {
                if (!z.getName().startsWith("thermal_zone")) continue;
                String raw = firstLine(new File(z, "temp").getPath());
                if (raw.length() == 0) continue;
                long n;
                try { n = Long.parseLong(raw.trim()); } catch (NumberFormatException malformed) { continue; }
                double c = n;
                if (n > 1000 || n < -1000) c = n / 1000.0;
                String type = firstLine(new File(z, "type").getPath());
                if (type.length() == 0) type = z.getName();
                JSONObject o = new JSONObject();
                o.put("name", type);
                o.put("c", Math.round(c * 10.0) / 10.0);
                out.put(o);
                if (out.length() >= 24) break;
            }
        } catch (Exception e) { /* The file is not on every phone; a missing node leaves the fallback. https://developer.android.com/reference/java/io/FileInputStream#FileInputStream(java.io.File) */ }
        return out;
    }

    /** MainActivity.I: the first line of a file, trimmed, or "". */
    public static String firstLine(String path) {
        BufferedReader r = null;
        String line = "";
        try {
            r = new BufferedReader(new FileReader(path));
            String s = r.readLine();
            if (s != null) line = s.trim();
        } catch (Exception e) { /* The file is not on every phone; a missing node leaves the fallback. https://developer.android.com/reference/java/io/FileInputStream#FileInputStream(java.io.File) */ } finally { try { if (r != null) r.close(); } catch (Exception e) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
        return line;
    }

    /** MainActivity.A: the leading integer, or 0. */
    public static long leadingLong(String s) {
        if (s == null) return 0;
        s = s.trim();
        if (s.length() == 0) return 0;
        int i = 0;
        if (s.charAt(0) == '-') i = 1;
        int end = i;
        while (end < s.length() && Character.isDigit(s.charAt(end))) end++;
        if (end == 0 || (s.charAt(0) == '-' && end == 1)) return 0;
        try { return Long.parseLong(s.substring(0, end)); } catch (Exception e) { return 0; }
    }

    /** d.b: n threads of the integer mix in c, score is thousands of ops per second. */
    JSONObject cpu(int n, long durationMs, float heatC) throws Exception {
        n = Math.max(1, n);
        AtomicLong[] counts = new AtomicLong[n];
        for (int i = 0; i < n; i++) counts[i] = new AtomicLong();
        CountDownLatch latch = new CountDownLatch(n);
        long end = System.nanoTime() + durationMs * 1_000_000L;
        Thread[] threads = new Thread[n];
        for (int i = 0; i < n; i++) {
            final int core = i;
            Thread t = new Thread(() -> cpuWorker(core, end, heatC, counts, latch), "bench-cpu-" + i);
            t.setPriority(5);
            threads[i] = t;
            t.start();
        }
        while (!latch.await(200, TimeUnit.MILLISECONDS)) {
            if (tooHot(heatC)) abort.set(true);
            if (abort.get()) for (Thread t : threads) t.interrupt();
        }
        JSONArray per = new JSONArray();
        double seconds = Math.max(0.001, durationMs / 1000.0);
        long sum = 0;
        for (int i = 0; i < n; i++) {
            long ops = counts[i].get();
            sum += ops;
            double score = (ops / seconds) / 1000.0;
            JSONObject one = new JSONObject();
            one.put("core", i);
            one.put("ops", ops);
            one.put("score", Math.round(score * 10.0) / 10.0);
            per.put(one);
        }
        double total = (sum / seconds) / 1000.0;
        double avg = 0;
        for (int i = 0; i < per.length(); i++) avg += per.getJSONObject(i).optDouble("score", 0);
        if (per.length() > 0) avg /= per.length();
        double scaling = n == 1 ? 1.0 : (avg > 0 ? total / avg : 0);
        JSONObject o = new JSONObject();
        o.put("kind", n == 1 ? "cpu1" : "cpuN");
        o.put("threads", n);
        o.put("cores", Runtime.getRuntime().availableProcessors());
        o.put("score", Math.round(total * 10.0) / 10.0);
        o.put("perCore", per);
        o.put("scaling", Math.round(scaling * 100.0) / 100.0);
        o.put("durationMs", durationMs);
        o.put("aborted", abort.get());
        return o;
    }

    /** c.run. The mix is the old one; interrupt is noticed because the parent sets abort before interrupting. */
    void cpuWorker(int core, long end, float heatC, AtomicLong[] counts, CountDownLatch latch) {
        try {
            int seed = core * 0x11 + 1;
            double x = core * 1.0E-4 + 1.0000001;
            long ops = 0;
            while (!abort.get() && System.nanoTime() < end) {
                if ((ops & 0x3fffL) == 0 && tooHot(heatC)) { abort.set(true); break; }
                for (int i = 0; i < 0x100; i++) {
                    seed = seed * 0x19660d + 0x3c6ef35f;
                    x = x * 1.0000001;
                    double t = (seed & 0xff) * 1.0E-6 + x;
                    x = t > 1.0E9 ? 1.0000001 : t;
                }
                ops += 0x100;
            }
            ops += (seed & 1);
            ops += (long) (x % 2.0);
            counts[core].set(ops);
        } finally { latch.countDown(); }
    }

    /** the ram half of d.a: copy a 2_097_152-long buffer, then 4096 random reads. Bytes counted are the old constant, 33_554_432 a copy. */
    JSONObject ram(long durationMs, float heatC) throws Exception {
        final int n = 0x200000;
        long[] src = new long[n];
        long[] dst = new long[n];
        for (int i = 0; i < n; i++) src[i] = i * -0x61c8864680b583ebL;
        AtomicLong copied = new AtomicLong();
        AtomicLong latNs = new AtomicLong();
        AtomicLong samples = new AtomicLong();
        abort.set(false);
        long end = System.nanoTime() + durationMs * 1_000_000L;
        long rng = 1;
        while (!abort.get() && System.nanoTime() < end) {
            if (tooHot(heatC)) { abort.set(true); break; }
            System.arraycopy(src, 0, dst, 0, n);
            copied.addAndGet(0x2000000L);
            long t0 = System.nanoTime();
            for (int i = 0; i < 0x1000; i++) {
                rng = rng * 0x19660dL + 0x3c6ef35fL;
                int idx = (int) ((rng >>> 1) & 0x1fffffL);
                rng ^= dst[idx];
            }
            latNs.addAndGet(System.nanoTime() - t0);
            samples.addAndGet(0x1000L);
            if (rng == 0) rng = 1;
        }
        double seconds = Math.max(0.001, durationMs / 1000.0);
        double bw = copied.get() / seconds / 1048576.0;
        double latency = samples.get() > 0 ? (double) latNs.get() / samples.get() : 0;
        JSONObject o = new JSONObject();
        o.put("kind", "ram");
        o.put("score", Math.round(bw * 10.0) / 10.0);
        o.put("bandwidthMBs", Math.round(bw * 10.0) / 10.0);
        o.put("latencyNs", Math.round(latency * 10.0) / 10.0);
        o.put("durationMs", durationMs);
        o.put("aborted", abort.get());
        return o;
    }
}
