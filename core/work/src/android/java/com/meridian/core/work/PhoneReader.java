package com.meridian.core.work;

import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import meridian.hardware.system.PhoneTlm;

/**
 * tlm.phone: the family's one reader of the phone. An app that shows readings asks with kind "phone" (on) and renews every
 * 10 s; each ask is a lease of 30 s. While a lease is alive Core reads through its own helper every 2 s
 * (hardware/system PhoneTlm.cmd) and publishes tlm.phone. The device's names and the CPU's features are read on the
 * first reading and sent with every reading after. Core's own users (the game watch's battery guard, the wake's free
 * memory) take a lease too and read latest(). The old WorkService's phone part.
 */
final class PhoneReader {
    private PhoneReader() { }

    static final Map<String, Long> LEASE = new ConcurrentHashMap<>();
    private static HandlerThread thread; private static Handler h;
    private static volatile JSONObject last;
    private static JSONObject facts;   /* props and features, from the first reading */

    static boolean on() { long now = System.currentTimeMillis(); for (Long t : LEASE.values()) if (t > now) return true; return false; }

    /** the newest reading, or null when none in the past minute */
    static JSONObject latest() { JSONObject l = last; return l != null && System.currentTimeMillis() - l.optLong("at", 0) < 60000 ? l : null; }

    static synchronized void lease(Context c, String who, boolean want, Runnable whenIdle) {
        if (who == null || who.length() == 0) who = "app";
        if (want) LEASE.put(who, System.currentTimeMillis() + 30000L); else LEASE.remove(who);
        if (on() && h == null) {
            thread = new HandlerThread("core-phone"); thread.start();
            h = new Handler(thread.getLooper());
            final Context ac = c.getApplicationContext();
            h.post(new Runnable() { public void run() {
                Handler me = h; if (me == null) return;
                if (!on()) { stop(); if (whenIdle != null) whenIdle.run(); return; }
                try { read(ac); } catch (Throwable ignored) { }
                me.postDelayed(this, 2000);
            } });
        }
    }

    private static synchronized void stop() {
        h = null; if (thread != null) thread.quitSafely(); thread = null; LEASE.clear();
    }

    private static void read(Context c) throws Exception {
        boolean once = facts == null;
        Elev.Result r = Elev.run(c, PhoneTlm.cmd(once));
        String json = PhoneTlm.json(r.out == null ? "" : r.out, System.currentTimeMillis());
        if (json == null) return;
        JSONObject j = new JSONObject(json);
        if (once && (j.has("props") || j.has("features"))) { facts = new JSONObject(); if (j.has("props")) facts.put("props", j.get("props")); if (j.has("features")) facts.put("features", j.get("features")); }
        if (!once && facts != null) { if (facts.has("props")) j.put("props", facts.get("props")); if (facts.has("features")) j.put("features", facts.get("features")); }
        last = j;
        FamilyDataProvider.publish(c, "tlm.phone", j.toString());
    }
}
