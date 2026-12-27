package com.meridian.core.work;

import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import meridian.core.work.IdleCallback;
import meridian.hardware.system.PhoneRead;
import meridian.hardware.system.PhoneTlm;

/**
 * tlm.phone: the family's one reader of the phone. An app that shows readings asks with kind "phone" (on) and renews every
 * 10 s; each ask is a lease of 30 s. While a lease is alive Core reads every 2 s (every second while a page that shows live
 * readings is asking: Core's EZ and Monitor) and publishes tlm.phone: what any app may
 * read (hardware/system PhoneRead: probe and status, no ADB needed) and, when the elevated helper answers, what only it
 * can read (PhoneTlm.cmd: the thermal HAL, the clocks, the battery service). Without the helper the first part still
 * goes out, so a connected app never reads the phone itself. The device's names, the chip and the CPU's
 * features are the profile (PlatformKeeper, prm.platform). Core's own users (the game watch's battery guard, the wake's free
 * memory) take a lease too and read latest(). The old WorkService's phone part.
 */
final class PhoneReader {
    private PhoneReader() { }

    static final Map<String, Long> LEASE = new ConcurrentHashMap<>();
    private static HandlerThread thread; private static Handler h;
    private static volatile JSONObject last;
    private static final IdleCallback IDLE = new IdleCallback();

    /** a page that shows live readings asked within the last 3 s: read every second (the page's clock beats each second) */
    private static volatile long fastUntil;
    static void fast() { fastUntil = System.currentTimeMillis() + 3000L; }
    static long period() { return System.currentTimeMillis() < fastUntil ? 1000L : 2000L; }

    static boolean on() { long now = System.currentTimeMillis(); for (Long t : LEASE.values()) if (t > now) return true; return false; }

    /** the newest reading, or null when none in the past minute */
    static JSONObject latest() { JSONObject l = last; return l != null && System.currentTimeMillis() - l.optLong("at", 0) < 60000 ? l : null; }

    static synchronized void lease(Context c, String who, boolean want, Runnable whenIdle) {
        IDLE.set(whenIdle);   /* keep the latest service callback when Wake started the shared reader */
        if (who == null || who.length() == 0) who = "app";
        if (want) LEASE.put(who, System.currentTimeMillis() + 30000L); else LEASE.remove(who);
        if (on() && h == null) {
            thread = new HandlerThread("core-phone"); thread.start();
            h = new Handler(thread.getLooper());
            final Context ac = c.getApplicationContext();
            h.post(new Runnable() { public void run() {
                Handler me = h; if (me == null) return;
                Runnable idle = null;
                synchronized (PhoneReader.class) {
                    if (h != me) return;
                    if (!on()) { idle = IDLE.take(); stop(); }
                }
                if (h != me) { if (idle != null) idle.run(); return; }
                try { read(ac); } catch (Throwable ignored) { android.util.Log.w("core.work", "a phone reading was not taken", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                synchronized (PhoneReader.class) {
                    if (h == me && !on()) { idle = IDLE.take(); stop(); }
                    else if (h == me) me.postDelayed(this, period());
                }
                if (idle != null) idle.run();
            } });
        }
    }

    private static synchronized void stop() {
        h = null; if (thread != null) thread.quitSafely(); thread = null; LEASE.clear();
    }

    private static PhoneRead app;
    /** why the last reading was not taken, null when it was; said once */
    private static String refused;

    private static void read(Context c) throws Exception {
        long now = System.currentTimeMillis();
        JSONObject j = null;
        try {
            Elev.Result r = Elev.run(c, PhoneTlm.cmd());
            String json = PhoneTlm.json(r.out == null ? "" : r.out, now);
            if (json != null) j = new JSONObject(json);
        } catch (Throwable ignored) { }   /* no helper: the app-level part below still goes out */
        if (j == null) j = new JSONObject().put("at", now);
        if (app == null) app = new PhoneRead(c);
        try { j.put("probe", new JSONObject(app.probe())); } catch (Throwable ignored) { android.util.Log.w("core.work", "a phone reading was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        /* "about", not "status": that is the phone's heat level, a number. Written over it, the port's own rule refused every reading,
           so since 13 December no app had any (S26, 26 December: "117 readings in a row failed") */
        try { j.put("about", new JSONObject(app.status())); } catch (Throwable ignored) { android.util.Log.w("core.work", "a phone reading was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        /* memory in kB, as PhoneTlm writes it, when the helper gave none */
        JSONObject p = j.optJSONObject("probe");
        if (!j.has("memTotal") && p != null && p.optLong("memTotal") > 0) {
            j.put("memTotal", p.optLong("memTotal") / 1024); j.put("memAvail", p.optLong("memFree") / 1024);
        }
        /* storage in kB: Android's own numbers when df through the helper gave no /data row (S26, 27 December: "—" on EZ Mode) */
        JSONObject dk = j.optJSONObject("disk");
        if ((dk == null || dk.optLong("dataTotal") <= 0) && p != null && p.optLong("diskTotal") > 0) {
            if (dk == null) j.put("disk", dk = new JSONObject());
            dk.put("dataTotal", p.optLong("diskTotal") / 1024); dk.put("dataFree", p.optLong("diskFree") / 1024);
        }
        /* Keep the same memory percentages available even when the elevated helper is not paired. */
        if (!j.has("physicalAvailPct")) {
            long total = j.optLong("memTotal", -1), available = j.optLong("memAvail", -1);
            long swapTotal = j.optLong("swapTotal", -1), swapFree = j.optLong("swapFree", -1);
            double physical = PhoneTlm.memoryPercent(available, total, -1, -1, 0);
            double combined = PhoneTlm.memoryPercent(available, total, swapFree, swapTotal, j.optLong("ramPlusMB", 0));
            if (physical >= 0) {
                j.put("physicalAvailPct", physical);
                j.put("physicalUsedPct", Math.round((100 - physical) * 10.0) / 10.0);
            }
            if (combined >= 0) {
                j.put("availPct", combined);
                j.put("memUsedPct", Math.round((100 - combined) * 10.0) / 10.0);
                j.put("ramPlusEnabled", j.optLong("ramPlusMB", 0) > 0 && swapTotal > 0 && swapFree >= 0 && swapFree <= swapTotal);
            }
        }
        if (!j.has("zones")) j.put("zones", new org.json.JSONArray());   /* no helper: no sensors, and the memory still goes out */
        last = j;
        android.os.Bundle b = FamilyDataProvider.publish(c, "tlm.phone", j.toString());
        String no = b == null ? null : b.getString("err");
        if (no != null && !no.equals(refused)) android.util.Log.w("core.work", "Core's own phone reading was refused: " + no);
        refused = no;
    }
}
