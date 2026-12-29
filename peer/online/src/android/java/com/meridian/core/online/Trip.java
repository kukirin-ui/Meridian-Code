package com.meridian.core.online;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import com.meridian.core.elevation.Elevation;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Map;
import java.util.function.BooleanSupplier;

import meridian.kernel.json.Json;
import meridian.peer.online.TripLog;

/** The measuring while an agent is at work (TripLog): begins with its first step, one reading every 5 s, rests when it has been
 *  still for five minutes and ends with the online access. The last trip stays readable, in one small file of Core's. */
final class Trip {
    private static final long EVERY = 5000, STILL = 5 * 60_000L;
    private final Context c; private final BooleanSupplier open; private final TripLog log = new TripLog(); private final long t0 = SystemClock.elapsedRealtime();
    private volatile long used; private volatile boolean fresh; private Thread reader;
    Trip(Context c, BooleanSupplier open) { this.c = c; this.open = open; }

    void step(String client, String tool, Map<String, Object> args, long began, boolean ok, String why) {
        long ms = SystemClock.elapsedRealtime() - began; log.step(began - t0, System.currentTimeMillis() - ms, client, tool, args, ms, ok, why); fresh = true;
    }
    void note(String text) { log.note(SystemClock.elapsedRealtime() - t0, text); fresh = true; }
    /** an agent does something now: readings run */
    synchronized void awake() {
        used = SystemClock.elapsedRealtime();
        if (reader != null && reader.isAlive()) return;
        reader = new Thread(() -> {
            while (open.getAsBoolean() && SystemClock.elapsedRealtime() - used < STILL) {
                try { log.read(SystemClock.elapsedRealtime() - t0, read()); } catch (RuntimeException e) { Log.w("MeridianOnline", "a reading was missed", e); }
                if (fresh) { fresh = false; keep(); }   /* an update of Core ends it at once: what was done is already in the file */
                try { Thread.sleep(EVERY); } catch (InterruptedException e) { break; }
            }
            keep();
        }, "gate-trip"); reader.setDaemon(true); reader.start();
    }
    String text(int most) { return log.text(most); }

    Map<String, Object> data() { return log.data(); }

    private static File file(Context c) { return new File(c.getFilesDir(), "online-last-trip.txt"); }
    private static File steps(Context c) { return new File(c.getFilesDir(), "online-last-trip.json"); }
    private void keep() { try { Files.write(file(c).toPath(), log.text(2000).getBytes(StandardCharsets.UTF_8)); Files.write(steps(c).toPath(), Json.json(log.data()).getBytes(StandardCharsets.UTF_8)); } catch (IOException e) { Log.w("MeridianOnline", "the trip was not kept", e); } }
    static String before(Context c) { try { return file(c).isFile() ? new String(Files.readAllBytes(file(c).toPath()), StandardCharsets.UTF_8) : ""; } catch (IOException e) { return ""; } }

    /** the last visit's sums and steps, null when none is kept */
    static Object dataBefore(Context c) { try { return steps(c).isFile() ? Json.parse(new String(Files.readAllBytes(steps(c).toPath()), StandardCharsets.UTF_8)) : null; } catch (IOException | RuntimeException e) { Log.w("MeridianOnline", "the last trip was not read", e); return null; } }

    private TripLog.Reading read() {
        TripLog.Reading r = new TripLog.Reading();
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo(); ((ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(m); r.freeMb = m.availMem >> 20;
        Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (b != null) {
            int t = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0), l = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), of = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            if (t > 0) r.batteryC = t / 10.0; if (l >= 0 && of > 0) r.batteryPct = Math.round(l * 100f / of); r.charging = b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        }
        r.thermal = ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).getCurrentThermalStatus();
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < 16; i++) {
            File p = new File("/sys/devices/system/cpu/cpufreq/policy" + i); if (!p.isDirectory()) continue;
            long top = num(new File(p, "cpuinfo_max_freq")), lim = num(new File(p, "scaling_max_freq")); if (top <= 0 || lim <= 0) continue;
            s.append(s.length() == 0 ? "" : ", ").append("cpu").append(i).append(' ').append(lim / 1000).append('/').append(top / 1000).append(" MHz"); r.held = Math.max(r.held, 1 - lim / (double) top);
        }
        r.clocks = s.toString(); r.helper = Elevation.get(c).liveState() == Elevation.STATE_RUNNING;
        return r;
    }
    private static long num(File f) { try { return Long.parseLong(new String(Files.readAllBytes(f.toPath()), StandardCharsets.US_ASCII).trim()); } catch (IOException | RuntimeException e) { return -1; } }
}
