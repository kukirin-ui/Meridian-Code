package com.meridian.core.work;

import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import meridian.hardware.profiles.GamePosture;
import meridian.hardware.profiles.ProfilePlan;

/**
 * Gaming's game profiles, run by Core (kind "watch"): when a game with a profile (Gaming's prm.games port) comes to the
 * front, Core saves the settings the profile changes and applies it with Gaming's helper posture (hardware/profiles
 * GamePosture: game mode, FPS cap, resolution, refresh, DND, Chat's models moved or paused, the flight recorder); when it
 * leaves, everything is put back. The battery guard reads Core's own phone reading (PhoneReader), not a second reader.
 * The old WorkService's game part.
 */
final class GameWatch {
    private final WorkService s;
    private HandlerThread thread; private Handler h;
    private volatile String pkg = "", recFile = "";
    private volatile boolean on, guarded, modelsMoved;
    private volatile double guardC;

    GameWatch(WorkService s) { this.s = s; }

    boolean running() { return h != null; }
    String game() { return pkg; }

    /** the tlm.watch port: watching or not, and the game whose profile is applied now ("" when none) */
    private void state(boolean watching, String game) {
        try { FamilyDataProvider.publish(s, "tlm.watch", new JSONObject().put("on", watching).put("game", game == null ? "" : game).toString()); } catch (Throwable ignored) { android.util.Log.w("core.work", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    void set(boolean want) {
        on = want;
        state(want, "");
        if (!want) {
            if (h != null) { h.removeCallbacksAndMessages(null); final String p = pkg; h.post(new Runnable() { public void run() { leave(p); } }); thread.quitSafely(); }
            h = null; thread = null; pkg = "";
            PhoneReader.lease(s, "watch", false, null);
            return;
        }
        if (h != null) return;
        thread = new HandlerThread("core-watch"); thread.start();
        h = new Handler(thread.getLooper());
        h.post(new Runnable() { public void run() { Elev.run(s, "appops set " + s.getPackageName() + " GET_USAGE_STATS allow"); } });   // Core reads which app is in front
        h.post(tick);
    }

    private final Runnable tick = new Runnable() { public void run() {
        Handler me = h; if (me == null) return;
        try {
            String fg = Front.app(s);
            if (fg != null && !fg.equals(pkg) && !fg.equals(s.getPackageName())) {
                JSONObject next = profile(fg);
                if (pkg.length() > 0) leave(pkg);
                pkg = "";
                if (next != null) { enter(fg, next); pkg = fg; }
            }
            guardCheck();
        } catch (Throwable ignored) { android.util.Log.w("core.work", "the package name was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        me.postDelayed(this, 5000);
    } };

    /** the battery guard: past the owner's temperature, the screen is capped at 60 Hz until the game closes (once per game) */
    private void guardCheck() {
        if (pkg.length() == 0 || guardC <= 0 || guarded) return;
        PhoneReader.lease(s, "watch", true, null);
        JSONObject r = PhoneReader.latest();
        double t = r == null ? -1 : r.optDouble("battery", -1);
        if (t <= 0 || t < guardC) return;
        guarded = true;
        Elev.run(s, GamePosture.guardCmd(recFile, t));
        WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "done", "watch", "Battery guard: " + t + " °C, screen capped at 60 Hz", 0, "", 0);
    }

    /** the models continue on their own cores (the owner's "resume now", or the game left) */
    void resumeModels() {
        if (modelsMoved) TermuxRunner.fire(s, GamePosture.termuxLeave(), null);
        modelsMoved = false;
        WorkService.PAUSED.clear();
        s.wakeGates();
    }

    private static GamePosture posture(String pkg, JSONObject p) {
        GamePosture g = new GamePosture();
        JSONObject h = p.optJSONObject("helper");
        g.pkg = pkg;
        if (h == null) return g;
        g.dnd = h.optString("dnd", ""); g.models = h.optString("models", "keep"); g.effMask = h.optString("effMask", ""); g.key = h.optString("key", "");
        g.gameMode = h.optInt("gameMode", 0); g.fps = h.optInt("fps", 0); g.refresh = h.optInt("refresh", 0);
        g.downscale = h.optDouble("downscale", 0); g.guard = h.optDouble("guard", 0); g.record = h.optBoolean("record", false);
        return g;
    }

    private JSONObject profile(String p) {
        try {
            JSONArray a = new JSONArray(String.valueOf(FamilyDataProvider.portData(s, "prm.games", null)));   /* Gaming's prm.games port */
            for (int i = 0; i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null && p.equals(x.optString("pkg"))) return x; }
        } catch (Throwable ignored) { android.util.Log.w("core.work", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return null;
    }

    /** saves the settings a profile changes, then applies the profile (one elevated command) */
    private void enter(String p, JSONObject prof) {
        /* the owner's settings are saved once and never overwritten before they are put back: after a Core restart in the
           middle of a game, the values on the phone are the game's, not the owner's. A leftover of another game is put back first. */
        String old = FamilyDataProvider.read(s, "core", "watch.prev");
        if (old != null && old.length() > 0 && !old.startsWith(p + "\n")) { leave(old.substring(0, Math.max(0, old.indexOf('\n')))); old = ""; }
        GamePosture g = posture(p, prof);
        if (old == null || !old.startsWith(p + "\n")) {
            Elev.Result was = Elev.run(s, "settings get system screen_brightness; settings get system screen_brightness_mode; settings get system accelerometer_rotation; settings get system screen_off_timeout; settings get global zen_mode");
            Elev.Result more = Elev.run(s, GamePosture.SAVE);
            String gm = g.mode() > 0 ? "1" : "0";
            /* Core's own: what leave() restores. Line 2: the profile's five values; line 3: refresh peak, refresh min, zen; line 4: game mode set */
            FamilyDataProvider.write(s, "core", "watch.prev", p + "\n" + (was.out == null ? "" : was.out.trim().replaceAll("\\s+", " "))
                + "\n" + (more.out == null ? "" : more.out.trim().replaceAll("\\s+", " ")) + "\n" + gm);
        }
        state(on, p);
        StringBuilder b = new StringBuilder();
        JSONArray kill = prof.optJSONArray("kill");
        for (int i = 0; kill != null && i < kill.length(); i++) { String k = kill.optString(i).replaceAll("[^A-Za-z0-9_.]", ""); if (k.length() > 0) b.append("am force-stop ").append(k).append("; "); }
        /* the screen: the one plan (hardware/profiles ProfilePlan), the same as Gaming's own watcher standalone */
        b.append(ProfilePlan.shell(ProfilePlan.settings(prof.has("brightness") ? prof.optInt("brightness", ProfilePlan.BRIGHT_DEFAULT) : null,
            prof.optBoolean("autoBright", false), prof.has("rotate") ? prof.optBoolean("rotate", false) : null,
            prof.has("timeout") ? prof.optInt("timeout", ProfilePlan.TIMEOUT_DEFAULT) : null)));
        if (prof.optBoolean("dnd", false)) b.append("cmd notification set_dnd priority; ");
        b.append("true");   // only what the profile sets: the owner controls performance
        Elev.Result r = Elev.run(s, b.toString());
        Elev.Result r2 = Elev.run(s, g.applyCmd());
        /* Chat's models: moved to the efficiency cores and/or stopped, in Termux (their own user); jobs to a stopped model wait */
        String tx = g.termuxEnter();
        if (tx.length() > 0) {
            for (int port : g.pausePorts()) if (!"0".equals(WorkService.quickGet("http://127.0.0.1:" + port + "/health")[0])) WorkService.PAUSED.add(port);
            modelsMoved = true;
            TermuxRunner.fire(s, tx, null);
        }
        guardC = g.guard; guarded = false; recFile = "";
        JSONArray kl = prof.optJSONArray("kill"); String[] ks = new String[kl == null ? 0 : kl.length()];
        for (int i = 0; i < ks.length; i++) ks[i] = kl.optString(i);
        String rs = g.recorderStart(System.currentTimeMillis() / 1000, ks);
        if (rs.length() > 0) { Elev.Result rr = Elev.run(s, rs); String f = rr.out == null ? "" : rr.out.trim(); if (f.startsWith(GamePosture.REC_DIR + "/")) recFile = f; }
        WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), r.ok && r2.ok ? "done" : "error", "watch", "Profile applied: " + p + (recFile.length() > 0 ? " · recording " + recFile : ""), r.ok ? r2.code : r.code, r.ok ? r2.err : r.err, 0);
    }

    /** puts back what enter() saved */
    private void leave(String p) {
        String prev = FamilyDataProvider.read(s, "core", "watch.prev");
        if (prev == null || !prev.startsWith(p + "\n")) return;
        String[] lines = prev.substring(p.length() + 1).split("\n");
        String[] v = lines[0].trim().split("\\s+");
        if (v.length < 5) return;
        /* zen_mode back as it was: 0 off, 1 priority only, 2 total silence, 3 alarms only */
        String cmd = "settings put system screen_brightness " + num(v[0], "128") + "; settings put system screen_brightness_mode " + num(v[1], "1")
            + "; settings put system accelerometer_rotation " + num(v[2], "1") + "; settings put system screen_off_timeout " + num(v[3], "60000")
            + "; cmd notification set_dnd " + GamePosture.zenArg(v[4]) + "; "
            + (lines.length >= 3 ? GamePosture.restoreCmd(p, lines[1].trim().split("\\s+"), "1".equals(lines[2].trim()), false) + "; " : "")
            + GamePosture.RECORDER_STOP;
        Elev.Result r = Elev.run(s, cmd);
        resumeModels();
        guardC = 0; guarded = false; recFile = "";
        PhoneReader.lease(s, "watch", false, null);
        FamilyDataProvider.write(s, "core", "watch.prev", "");
        state(on, "");
        WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), r.ok ? "done" : "error", "watch", "Profile undone: " + p, r.code, r.err, 0);
    }

    private static String num(String v, String d) { return v != null && v.matches("-?\\d+") ? v : d; }
}
