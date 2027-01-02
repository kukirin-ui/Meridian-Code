package com.meridian.core.online;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.meridian.core.elevation.Elevation;
import com.meridian.core.elevation.ElevationResult;
import com.meridian.core.settings.SettingsApi;

import java.io.ByteArrayOutputStream;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Callable;

import meridian.core.secrets.SecretScan;
import meridian.core.settings.Switches;
import meridian.peer.online.PhoneTools;
import org.json.JSONObject;

/** Does what PhoneTools allows: the screen and the apps through Core's helper (phone/elevation far.*), commands in Termux. What goes out has its keys and passwords masked. */
final class PhoneWork {
    private PhoneWork() { }
    private static final String CORE = "com.meridian.core";
    /** a picture for the agent, in base64: the gate sends no more than 140,000 characters */
    private static final int PICTURE_MAX = 138_000, ROOM = 60_000;
    interface Quiet { <T> T run(Callable<T> touch) throws Exception; }

    static Map<String, Object> use(Context c, OnlineApi.Work w, String tool, Map<String, Object> a, Quiet quiet, String client) throws Exception {
        String app = PhoneTools.pkg(a), front = app.isEmpty() ? "family" : app;
        switch (tool) {
            case "run_command": return termux(c, w, meridian.peer.online.LiveLog.wrap(client, PhoneTools.str(a, "command")), 15 * 60_000L, false);
            case "project_job": return project(c, w, PhoneTools.str(a, "job"));
            case "repair_app": {
                String d = PhoneTools.str(a, "do"), t = PhoneTools.str(a, "text"), line = "python3 tools/repair/loop.py " + (d.equals("state") ? "show" : d);
                if (d.equals("start")) line += " " + PhoneTools.str(a, "which");
                if (d.equals("read") || d.equals("prove")) line += " " + PhoneTools.str(a, "file");   /* letters, digits, / . _ and - only: PhoneTools.refuse */
                if (d.equals("read")) line += " " + PhoneTools.num(a, "from", 1) + " " + PhoneTools.num(a, "to", 1);
                String b = Base64.encodeToString(t.getBytes(java.nio.charset.StandardCharsets.UTF_8), Base64.NO_WRAP);
                if (d.equals("prove") || d.equals("patch")) line = "printf %s " + b + " | base64 -d | " + line; else if (d.equals("close")) line += " \"$(printf %s " + b + " | base64 -d)\"";
                boolean long_ = d.equals("prove") || d.equals("patch") || d.equals("build");
                return termux(c, w, REPO + "[ -f tools/repair/loop.py ] || { echo 'This source has no repair loop yet: project_job pull.'; exit 2; }; " + line, d.equals("build") ? 60 * 60_000L : long_ ? 30 * 60_000L : 90_000L, long_);
            }
            case "self_test": {
                JSONObject o = need(w).selfTest(c, PhoneTools.str(a, "do"), "full".equals(a.get("size")) ? "full" : "quick");
                return said(o.optBoolean("ok", true), o.toString());
            }
            case "switches": {
                String id = PhoneTools.str(a, "id"); String no = null;
                if (a.get("on") instanceof Boolean) no = SettingsApi.turn(c, id, (Boolean) a.get("on"), "core");
                StringBuilder s = new StringBuilder(no == null ? "" : "Not turned: " + no + "\n");
                for (String x : Switches.ids()) s.append(x).append(": ").append(Switches.words(SettingsApi.state(c), x)).append('\n');
                return said(no == null, s.toString());
            }
            default:
        }
        if (Elevation.get(c).liveState() != Elevation.STATE_RUNNING) return said(false, "Core's helper does not run, so the screen and the apps cannot be reached. The owner starts it in Core, Setup, Security, Reconnect.");
        if (busy(c, w) && !tool.equals("app_list") && !tool.equals("app_log")) return said(false, "Self-Test is using the screen now. Wait for it (self_test state) or stop it.");
        switch (tool) {
            case "phone_look": return look(c, front, a);
            case "phone_touch": {
                String d = PhoneTools.str(a, "do");
                Map<String, Object> r = quiet.run(() -> {
                    if (d.equals("tap")) return op(c, "far.tap", front, n(a, "x"), n(a, "y"));
                    if (d.equals("swipe")) return op(c, "far.swipe", front, n(a, "x"), n(a, "y"), n(a, "x2"), n(a, "y2"), String.valueOf(PhoneTools.num(a, "ms", 300)));
                    if (d.equals("type")) return op(c, "far.text", front, PhoneTools.str(a, "text"));
                    String k = PhoneTools.str(a, "key"); return op(c, "far.key", front, k.equals("back") ? "KEYCODE_BACK" : k.equals("home") ? "KEYCODE_HOME" : k.equals("enter") ? "KEYCODE_ENTER" : "KEYCODE_DEL");
                });
                String then = PhoneTools.str(a, "then"); if (!Boolean.TRUE.equals(r.get("ok")) || then.isEmpty() || then.equals("nothing")) return r;
                Thread.sleep(700); Map<String, Object> q = new LinkedHashMap<>(); q.put("what", then); Map<String, Object> l = look(c, front, q); l.put("text", "Done. " + l.get("text")); return l;
            }
            case "phone_record": {
                String d = PhoneTools.str(a, "do"), name = PhoneTools.str(a, "name");
                if (d.equals("film")) return op(c, "far.film", front, String.valueOf(PhoneTools.num(a, "seconds", 30)), name);
                return d.equals("picture") ? op(c, "far.keep", front, name) : op(c, d.equals("stop") ? "far.cut" : "far.films");
            }
            case "app_open": {
                long t = android.os.SystemClock.elapsedRealtime(); Map<String, Object> r = op(c, "far.open", app, Boolean.TRUE.equals(a.get("fresh")) ? "fresh" : "on");
                r.put("text", r.get("text") + "\n(TotalTime is Android's: until the app's first frame, in ms. The whole call took " + (android.os.SystemClock.elapsedRealtime() - t) + " ms. What the page itself still loads shows in phone_look.)"); return r;
            }
            case "back_to_chat": return op(c, "far.open", PhoneTools.chat(a), "on");
            case "app_stop": return op(c, "far.stop", app);
            case "app_log": {
                Map<String, Object> r = op(c, "qa.log", app); String f = PhoneTools.str(a, "find"), t = String.valueOf(r.get("text"));
                if (!f.isEmpty()) { StringBuilder s = new StringBuilder(); for (String l : t.split("\n")) if (l.contains(f)) s.append(l).append('\n'); t = s.length() == 0 ? "No line holds that text." : s.toString(); }
                r.put("text", end(t)); return r;
            }
            case "app_list": return op(c, "far.apps", "all".equals(a.get("which")) ? "all" : "family");
            case "app_install": return op(c, "pm.install", PhoneTools.str(a, "path"));
            case "app_remove": return op(c, "far.remove", app);
            case "open_link": return quiet.run(() -> op(c, "far.link", PhoneTools.str(a, "url")));
            default: return said(false, "Core has no " + tool + ".");
        }
    }

    private static Map<String, Object> look(Context c, String front, Map<String, Object> a) {
        String what = PhoneTools.str(a, "what"); if (what.isEmpty()) what = "picture"; Map<String, Object> r = said(true, "");
        if (!what.equals("words")) {
            ElevationResult p = Elevation.get(c).runOp(CORE, "far.shot", new String[] { front });
            if (!p.isOk()) return why(p);
            byte[] png; try { png = Base64.decode(p.stdout, Base64.DEFAULT); } catch (IllegalArgumentException e) { return said(false, "The picture did not arrive whole."); }
            Bitmap b = BitmapFactory.decodeByteArray(png, 0, png.length); if (b == null) return said(false, "The picture did not arrive whole.");
            int w = b.getWidth(), h = b.getHeight(), x = 0, y = 0, cw = w, ch = h;
            if (a.get("w") != null) { x = Math.min(PhoneTools.num(a, "x", 0), w - 40); y = Math.min(PhoneTools.num(a, "y", 0), h - 40); cw = Math.min(PhoneTools.num(a, "w", w), w - x); ch = Math.min(PhoneTools.num(a, "h", h), h - y); b = Bitmap.createBitmap(b, x, y, cw, ch); }
            String jpg = ""; int side = 0;
            for (int wide : new int[] { 720, 600, 480, 360 }) {   /* the largest that fits */
                side = Math.min(wide, cw); Bitmap s = side == cw ? b : Bitmap.createScaledBitmap(b, side, Math.max(1, Math.round(ch * (side / (float) cw))), true);
                ByteArrayOutputStream o = new ByteArrayOutputStream(); s.compress(Bitmap.CompressFormat.JPEG, 62, o); jpg = Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP); if (jpg.length() <= PICTURE_MAX) break;
            }
            r.put("png", jpg); r.put("mime", "image/jpeg");
            r.put("text", "The screen is " + w + " x " + h + (cw == w && ch == h ? "" : "; this is the part from " + x + "," + y + ", " + cw + " x " + ch) + ". The picture is " + side + " wide: multiply its places by " + String.format(java.util.Locale.ROOT, "%.3f", cw / (double) side) + (x + y > 0 ? " and add " + x + "," + y : "") + " for phone_touch.");
        }
        if (!what.equals("picture")) {
            ElevationResult d = Elevation.get(c).runOp(CORE, "far.dump", new String[] { front });
            if (!d.isOk()) return what.equals("words") ? why(d) : r;
            String words = PhoneTools.words(d.stdout);
            /* a page that is just being drawn has no words for Android yet (seen on every second look right after a tap) */
            for (int i = 0; i < 2 && words.startsWith(PhoneTools.NO_WORDS); i++) {
                try { Thread.sleep(500); } catch (InterruptedException e) { Thread.currentThread().interrupt(); break; }
                d = Elevation.get(c).runOp(CORE, "far.dump", new String[] { front }); if (!d.isOk()) break; words = PhoneTools.words(d.stdout);
            }
            r.put("text", (r.get("text") + "\n" + SecretScan.mask(words)).trim());
        }
        return r;
    }

    /* the project's own jobs: a fixed script each, nothing of the agent's in it. Tests and a build go on behind their log */
    private static final String REPO = "cd \"$HOME/Meridian-Code\" 2>/dev/null || { echo 'There is no ~/Meridian-Code on this phone.'; exit 2; }; L=\"$HOME/.meridian/cache/peer-online\"; mkdir -p \"$L\"; ";
    private static final String STATE = "git status -sb | head -n 30; git log --oneline -5; grep -h version front/core/conf/version.properties; ";
    private static Map<String, Object> project(Context c, OnlineApi.Work w, String job) throws Exception {
        if (job.equals("state")) return termux(c, w, REPO + STATE, 60_000, false);
        if (job.equals("pull")) return termux(c, w, REPO + "git pull --ff-only 2>&1 | tail -n 20; " + STATE, 5 * 60_000L, false);
        if (job.equals("result")) return termux(c, w, REPO + "for j in tests build; do [ -s \"$L/$j.log\" ] || continue; echo \"== $j: $(cat \"$L/$j.end\" 2>/dev/null || echo 'still running')\"; tail -n 60 \"$L/$j.log\"; done; ls -l \"$HOME/mapk\" 2>/dev/null", 60_000, false);
        String run = job.equals("tests") ? "sh tools/check/phone-test.sh quick" : "sh tools/build/phone-build.sh";
        Thread t = new Thread(() -> {
            try { need(w).termux(c, REPO + "rm -f \"$L/" + job + ".end\"; " + run + " >\"$L/" + job + ".log\" 2>&1; echo \"ended with $?\" >\"$L/" + job + ".end\"", 3 * 3_600_000L, true); }
            catch (Exception e) { android.util.Log.w("MeridianOnline", "the project's " + job + " did not run", e); }
        }, "gate-" + job); t.setDaemon(true); t.start();
        return said(true, "Started. It goes on by itself for many minutes: ask project_job result now and then.");
    }

    private static OnlineApi.Work need(OnlineApi.Work w) { if (w == null) throw new IllegalStateException("this Core cannot do that yet"); return w; }
    private static boolean busy(Context c, OnlineApi.Work w) { try { return w != null && w.selfTest(c, "state", "quick").optBoolean("running"); } catch (Exception e) { return false; } }
    private static Map<String, Object> termux(Context c, OnlineApi.Work w, String script, long ms, boolean heavy) throws Exception {
        JSONObject d = need(w).termux(c, script, ms, heavy); String t = d.optString("text"), e = d.optString("err"); int code = d.optInt("code", d.length() == 0 ? 1 : 0);
        if (d.length() == 0) return said(false, "Termux did not finish it in " + ms / 60_000 + " minutes.");
        return said(code == 0 && e.isEmpty(), SecretScan.mask(end(t.isEmpty() && e.isEmpty() ? "(no output)" : t)) + (e.isEmpty() ? "" : "\n" + e) + (code == 0 ? "" : "\nexit " + code));
    }
    private static Map<String, Object> op(Context c, String op, String... args) {
        ElevationResult r = Elevation.get(c).runOp(CORE, op, args);
        return r.isOk() ? said(!r.stdout.contains("Failure") && !r.stdout.contains("Error: "), SecretScan.mask(end(r.stdout.trim()))) : why(r);
    }
    /** what the guard in the script said, in words */
    private static Map<String, Object> why(ElevationResult r) {
        String t = (r.stdout == null ? "" : r.stdout).trim();
        if (r.exitCode == 3 && t.startsWith("FRONT")) return said(false, "Nothing was done: in front is " + t.substring(5).trim() + ", not the app this call is for. Open it with app_open, or name the app that is in front (NotificationShade: the notifications are down or the phone is locked).");
        if (r.exitCode == 6) return said(false, "No picture was taken: a notification lies over the screen, or it could not be told that none does. Nothing of another app is sent out. Try again when the notifications are gone.");
        if (r.exitCode == 5) return said(false, "A film is already being made. Stop it first.");
        if (r.exitCode == 4) return said(false, "Nothing was touched: one of Meridian's questions waits for the owner on the screen.");
        if (t.startsWith("NOT_INSTALLED")) return said(false, "That app is not on this phone, or it has no screen of its own.");
        if (t.startsWith("NOT_ADDED")) return said(false, "Not removed: that app is not one that was added to this phone.");
        return said(false, end((t + "\n" + (r.stderr == null ? "" : r.stderr)).trim()) + "\nexit " + r.exitCode);
    }
    private static String n(Map<String, Object> a, String k) { return String.valueOf(PhoneTools.num(a, k, 0)); }
    private static String end(String t) { return t.length() <= ROOM ? t : t.substring(0, ROOM / 4) + "\n… (" + (t.length() - ROOM) + " characters left out)\n" + t.substring(t.length() - ROOM * 3 / 4); }
    private static Map<String, Object> said(boolean ok, String text) { Map<String, Object> r = new LinkedHashMap<>(); r.put("ok", ok); r.put("text", text); return r; }
}
