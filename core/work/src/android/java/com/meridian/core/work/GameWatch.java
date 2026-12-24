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
    private static final long POLL_MS = 5000L;
    private HandlerThread thread; private Handler h;
    private volatile String pkg = "", recFile = "";
    private volatile boolean on, guarded, modelsMoved, pendingRestore, resumeAfterRestore;
    private volatile double guardC;

    GameWatch(WorkService s) { this.s = s; }

    boolean running() { return h != null; }
    boolean restoring() { return pendingRestore || (h != null && !on); }
    String game() { return pkg; }

    private void startThread() {
        if (h != null) return;
        thread = new HandlerThread("core-watch");
        thread.start();
        h = new Handler(thread.getLooper());
    }

    private boolean hasSavedSnapshot() {
        String prev = FamilyDataProvider.read(s, "core", "watch.prev");
        return prev != null && prev.length() > 0;
    }

    private String savedPackage() {
        String prev = FamilyDataProvider.read(s, "core", "watch.prev");
        if (prev == null || prev.length() == 0) return "";
        int end = prev.indexOf('\n');
        return end > 0 ? prev.substring(0, end).trim() : "";
    }

    private boolean wanted() {
        return "1".equals(FamilyDataProvider.read(s, "core", "watch.enabled"));
    }

    private void wanted(boolean value) {
        FamilyDataProvider.write(s, "core", "watch.enabled", value ? "1" : "0");
    }

    /**
     * Reconcile durable watcher intent before accepting a new profile. A saved owner snapshot is always restored first;
     * only an explicit, persisted Watch-on request may resume polling after that restore succeeds.
     */
    boolean recover() {
        boolean resume = wanted(), snapshot = hasSavedSnapshot();
        if (!resume && !snapshot) return false;
        resumeAfterRestore = resume;
        if (snapshot) {
            on = false;
            String saved = savedPackage();
            state(false, saved.length() > 0 ? saved : "unknown", true);
            startThread();
            h.post(restorePending);
        } else {
            on = true;
            state(true, "", false);
            startThread();
            h.post(new Runnable() {
                @Override public void run() { Elev.run(s, "appops set " + s.getPackageName() + " GET_USAGE_STATS allow"); }
            });
            h.post(tick);
        }
        return true;
    }

    private void finishStop() {
        HandlerThread old = thread;
        h = null; thread = null; pkg = "";
        PhoneReader.lease(s, "watch", false, null);
        if (old != null) old.quitSafely();
        s.watchFinished();
    }

    /** the tlm.watch port: watching or not, and the game whose profile is applied now ("" when none) */
    private void state(boolean watching, String game) { state(watching, game, false); }

    private void state(boolean watching, String game, boolean pendingRestore) {
        this.pendingRestore = pendingRestore;
        try {
            FamilyDataProvider.publish(s, "tlm.watch", new JSONObject().put("on", watching)
                .put("game", game == null ? "" : game).put("pendingRestore", pendingRestore).toString());
        } catch (Throwable ignored) { android.util.Log.w("core.work", "watch state was not published", ignored); }
    }

    void set(boolean want) {
        if (!want) {
            wanted(false);
            on = false;
            resumeAfterRestore = false;
            String saved = savedPackage();
            if (saved.length() == 0) saved = pkg;
            state(false, saved, saved.length() > 0);
            startThread();
            h.removeCallbacks(tick);
            h.removeCallbacks(restorePending);
            h.post(restorePending);
            return;
        }
        wanted(true);
        /* A pending restore owns the phone settings. Do not start a second watcher over it. */
        if (h != null) {
            if (!on) {
                resumeAfterRestore = true; // remember Start while the previous owner snapshot is still being restored
                String saved = savedPackage();
                state(false, saved.length() > 0 ? saved : hasSavedSnapshot() ? "unknown" : "", true);
            }
            return;
        }
        on = true;
        state(true, "");
        startThread();
        h.post(new Runnable() { public void run() { Elev.run(s, "appops set " + s.getPackageName() + " GET_USAGE_STATS allow"); } });
        h.post(tick);
    }

    private final Runnable restorePending = new Runnable() {
        @Override public void run() {
            Handler me = h;
            if (me == null) return;
            String saved = savedPackage();
            if (saved.length() == 0) saved = pkg;
            if (saved.length() == 0) {
                if (hasSavedSnapshot()) {
                    state(false, "unknown", true);
                    android.util.Log.e("core.work", "watch.prev exists but its owner header is invalid; retaining it for manual recovery");
                    me.postDelayed(this, POLL_MS);
                    return;
                }
                if (resumeAfterRestore) {
                    resumeAfterRestore = false;
                    on = true;
                    state(true, "", false);
                    me.postDelayed(tick, POLL_MS);
                    return;
                }
                state(false, "", false); finishStop(); return;
            }
            if (!leave(saved)) {
                state(false, saved, true);
                WorkService.put(s, "gaming", "watch-restore-" + System.currentTimeMillis(), "error", "watch",
                    "Profile restore is still pending; the saved owner settings were kept.", 1,
                    "Android refused one or more restore operations. Grant the required access and retry.", 0);
                me.postDelayed(this, POLL_MS);
                return;
            }
            if (resumeAfterRestore) {
                resumeAfterRestore = false;
                on = true;
                state(true, "", false);
                me.postDelayed(tick, POLL_MS);   /* the same game is still in front: a profile that failed is not tried without a pause */
                return;
            }
            state(false, "", false);
            finishStop();
        }
    };

    private final Runnable tick = new Runnable() { public void run() {
        Handler me = h; if (me == null || !on) return;
        try {
            String fg = Front.app(s);
            if (fg == null || fg.equals(s.getPackageName())) { me.postDelayed(this, POLL_MS); return; }
            /* The durable owner snapshot survives a Core process/service restart; reconcile it before looking for a new profile. */
            String saved = savedPackage();
            if (saved.length() == 0 && hasSavedSnapshot()) {
                on = false; resumeAfterRestore = true;
                state(false, "unknown", true);
                android.util.Log.e("core.work", "watch.prev exists but its owner header is invalid; refusing to overwrite it");
                me.postDelayed(this, POLL_MS);
                return;
            }
            if (saved.length() > 0 && !saved.equals(fg)) {
                if (!leave(saved)) {
                    on = false; resumeAfterRestore = true; state(false, saved, true);
                    me.removeCallbacks(this); me.post(restorePending); return;
                }
                pkg = "";
            }
            if (pkg.length() > 0 && !pkg.equals(fg)) {
                if (!leave(pkg)) {
                    on = false; resumeAfterRestore = true; state(false, pkg, true);
                    me.removeCallbacks(this); me.post(restorePending); return;
                }
                pkg = "";
            }
            if (!fg.equals(pkg)) {
                JSONObject next = profile(fg);
                if (next != null) {
                    if (enter(fg, next)) pkg = fg;
                    else {
                        on = false; resumeAfterRestore = true; state(false, fg, true);
                        me.removeCallbacks(this); me.post(restorePending); return;
                    }
                } else if (saved.length() > 0 && saved.equals(fg)) {
                    if (!leave(saved)) {
                        on = false; resumeAfterRestore = true; state(false, saved, true);
                        me.removeCallbacks(this); me.post(restorePending); return;
                    }
                    pkg = "";
                }
            }
            guardCheck();
        } catch (Throwable ignored) { android.util.Log.w("core.work", "the package name was not read", ignored); }
        if (on && h == me) me.postDelayed(this, POLL_MS);
    } };

    /** the battery guard: past the owner's temperature, the screen is capped at 60 Hz until the game closes (once per game) */
    private void guardCheck() {
        if (pkg.length() == 0 || !Double.isFinite(guardC) || guardC <= 0 || guarded) return;
        PhoneReader.lease(s, "watch", true, null);
        JSONObject r = PhoneReader.latest();
        double t = r == null ? Double.NaN : r.optDouble("battery", Double.NaN);
        if (!Double.isFinite(t) || t <= 0 || t < guardC) return;
        Elev.Result applied = Elev.run(s, "set -e; " + GamePosture.guardCmd(recFile, t));
        if (!applied.ok || applied.code != 0) {
            WorkService.put(s, "gaming", "watch-guard-" + System.currentTimeMillis(), "error", "watch",
                "Battery guard could not be applied; it will retry.", applied.code, applied.err, 0);
            return;
        }
        guarded = true;
        WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "done", "watch", "Battery guard: " + t + " °C, screen capped at 60 Hz", 0, "", 0);
    }

    /** the owner's "resume now" from Core's question (WorkService.gateAnswer): the models leave their game cores if they
     *  were moved, the same step as below */
    void resumeModels() { resumeModels(false); }

    /** the models continue on their own cores (the owner's "resume now", or the game left) */
    private boolean resumeModels(boolean requested) {
        if (requested || modelsMoved) {
            TermuxRunner.Streamed result = TermuxRunner.stream(s, null, GamePosture.termuxLeave(), null, 3000);
            if (result.code != 0 || result.err.length() > 0) return false;
        }
        modelsMoved = false;
        WorkService.PAUSED.clear();
        s.wakeGates();
        return true;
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
    private boolean enter(String p, JSONObject prof) {
        if (prof == null) return false;
        try {
            String old = FamilyDataProvider.read(s, "core", "watch.prev");
            if (old != null && old.length() > 0 && !old.startsWith(p + "\n")) {
                int end = old.indexOf('\n');
                String oldPkg = end > 0 ? old.substring(0, end).trim() : "";
                if (oldPkg.length() == 0 || !leave(oldPkg)) return false;
                old = "";
            } else if (old != null && old.startsWith(p + "\n")) {
                String[] saved = old.substring(p.length() + 1).split("\n");
                if (saved.length < 2 || saved[0].trim().split("\\s+").length < 5
                        || saved[1].trim().split("\\s+").length < 3) return false;
            }
            GamePosture g = posture(p, prof);
            if (old == null || old.length() == 0) {
                Elev.Result was = Elev.run(s, "set -e; settings get system screen_brightness; settings get system screen_brightness_mode; settings get system accelerometer_rotation; settings get system screen_off_timeout; settings get global zen_mode");
                Elev.Result more = Elev.run(s, "set -e; " + GamePosture.SAVE);
                if (!was.ok || was.code != 0 || !more.ok || more.code != 0) return false;
                String[] base = was.out == null ? new String[0] : was.out.trim().split("\\s+");
                String[] posture = more.out == null ? new String[0] : more.out.trim().split("\\s+");
                if (base.length < 5 || posture.length < 3) return false;
                String flags = (g.mode() > 0 ? "1" : "0") + "|" + (!"keep".equals(g.models) ? "1" : "0");
                String snapshot = p + "\n" + was.out.trim().replaceAll("\\s+", " ")
                    + "\n" + more.out.trim().replaceAll("\\s+", " ") + "\n" + flags;
                FamilyDataProvider.write(s, "core", "watch.prev", snapshot);
                if (!snapshot.equals(FamilyDataProvider.read(s, "core", "watch.prev"))) return false;
            }
            StringBuilder b = new StringBuilder("set -e; ");
            JSONArray kill = prof.optJSONArray("kill");
            for (int i = 0; kill != null && i < kill.length(); i++) {
                String k = kill.optString(i).replaceAll("[^A-Za-z0-9_.]", "");
                if (k.length() > 0) b.append("am force-stop ").append(k).append("; ");
            }
            b.append(ProfilePlan.shell(ProfilePlan.settings(prof.has("brightness") ? prof.optInt("brightness", ProfilePlan.BRIGHT_DEFAULT) : null,
                prof.optBoolean("autoBright", false), prof.has("rotate") ? prof.optBoolean("rotate", false) : null,
                prof.has("timeout") ? prof.optInt("timeout", ProfilePlan.TIMEOUT_DEFAULT) : null)));
            if (prof.optBoolean("dnd", false)) b.append("cmd notification set_dnd priority; ");
            b.append("true");
            Elev.Result screen = Elev.run(s, b.toString());
            if (!screen.ok || screen.code != 0) {
                WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "error", "watch", "Profile screen settings were not fully applied: " + p, screen.code, screen.err, 0);
                return false;
            }
            Elev.Result posture = Elev.run(s, "set -e; " + g.applyCmd());
            if (!posture.ok || posture.code != 0) {
                WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "error", "watch", "Profile game posture was not fully applied: " + p, posture.code, posture.err, 0);
                return false;
            }
            String tx = g.termuxEnter();
            if (tx.length() > 0) {
                for (int port : g.pausePorts()) if (!"0".equals(WorkService.quickGet("http://127.0.0.1:" + port + "/health")[0])) WorkService.PAUSED.add(port);
                TermuxRunner.Streamed moved = TermuxRunner.stream(s, null, tx, null, 3000);
                if (moved.code != 0 || moved.err.length() > 0) {
                    for (int port : g.pausePorts()) WorkService.PAUSED.remove(Integer.valueOf(port));
                    WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "error", "watch", "Chat model posture could not be applied; retrying.", moved.code, moved.err, 0);
                    return false;
                }
                modelsMoved = true;
            }
            guardC = g.guard; guarded = false; recFile = "";
            String rs = g.recorderStart(System.currentTimeMillis() / 1000, killNames(prof));
            if (rs.length() > 0) {
                Elev.Result rr = Elev.run(s, "set -e; " + rs);
                String f = rr.out == null ? "" : rr.out.trim();
                if (rr.ok && rr.code == 0 && f.startsWith(GamePosture.REC_DIR + "/")) recFile = f;
                else WorkService.put(s, "gaming", "watch-rec-" + System.currentTimeMillis(), "error", "watch", "The flight recorder did not start.", rr.code, rr.err, 0);
            }
            state(on, p, false);
            WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "done", "watch", "Profile applied: " + p + (recFile.length() > 0 ? " · recording " + recFile : ""), 0, "", 0);
            return true;
        } catch (Exception e) {
            android.util.Log.w("core.work", "the game profile could not be fully applied; its owner snapshot was kept", e);
            return false;
        }
    }

    private static String[] killNames(JSONObject prof) {
        JSONArray list = prof.optJSONArray("kill");
        String[] names = new String[list == null ? 0 : list.length()];
        for (int i = 0; i < names.length; i++) names[i] = list.optString(i);
        return names;
    }

    /** puts back what enter() saved */
    private boolean leave(String p) {
        String prev = FamilyDataProvider.read(s, "core", "watch.prev");
        if (prev == null || prev.length() == 0) { pkg = ""; state(on, "", false); return true; }
        if (p == null || !prev.startsWith(p + "\n")) return false;
        String[] lines = prev.substring(p.length() + 1).split("\n");
        if (lines.length < 2 || lines[1].trim().split("\\s+").length < 3) return false;
        String[] v = lines[0].trim().split("\\s+");
        if (v.length < 5) return false;
        String[] flags = lines.length >= 3 ? lines[2].trim().split("\\|") : new String[0];
        boolean gameModeSet = flags.length > 0 && "1".equals(flags[0]);
        /* Old snapshots stored only the game-mode flag. If Termux exists, its own posture file is authoritative. */
        boolean modelsRequested = flags.length > 1 ? "1".equals(flags[1]) : (modelsMoved || TermuxRunner.installed(s));
        String cmd = "set -e; settings put system screen_brightness " + num(v[0], "128") + "; settings put system screen_brightness_mode " + num(v[1], "1")
            + "; settings put system accelerometer_rotation " + num(v[2], "1") + "; settings put system screen_off_timeout " + num(v[3], "60000")
            + "; cmd notification set_dnd " + GamePosture.zenArg(v[4]) + "; "
            + (lines.length >= 2 ? GamePosture.restoreCmd(p, lines[1].trim().split("\\s+"), gameModeSet, false) + "; " : "")
            + GamePosture.RECORDER_STOP;
        Elev.Result restored = Elev.run(s, cmd);
        if (!restored.ok || restored.code != 0) {
            state(on, p, true);
            WorkService.put(s, "gaming", "watch-restore-" + System.currentTimeMillis(), "error", "watch",
                "Owner settings were not fully restored; the saved snapshot was retained.", restored.code, restored.err, 0);
            return false;
        }
        if (!resumeModels(modelsRequested)) {
            state(on, p, true);
            WorkService.put(s, "gaming", "watch-model-restore-" + System.currentTimeMillis(), "error", "watch",
                "Device settings were restored, but the Termux model posture is still pending.", 1,
                "Termux did not confirm model resume; the owner snapshot was retained for retry.", 0);
            return false;
        }
        guardC = 0; guarded = false; recFile = "";
        PhoneReader.lease(s, "watch", false, null);
        FamilyDataProvider.write(s, "core", "watch.prev", "");
        if (!"".equals(FamilyDataProvider.read(s, "core", "watch.prev"))) return false;
        pkg = "";
        state(on, "", false);
        WorkService.put(s, "gaming", "watch-" + System.currentTimeMillis(), "done", "watch", "Profile undone: " + p, 0, "", 0);
        return true;
    }

    private static String num(String v, String d) { return v != null && v.matches("-?\\d+") ? v : d; }
}
