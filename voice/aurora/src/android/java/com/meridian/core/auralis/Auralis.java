package com.meridian.core.auralis;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.pulse.CoreBoard;
import com.meridian.core.settings.SettingsApi;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import meridian.kernel.rust.RustCore;
import meridian.voice.aurora.EarsKeep;

/**
 * Auralis's one door: Core's page and the four apps (the provider's "auralis.*" methods) ask here. Answers are JSON. Android
 * lets the microphone start only while Core is in front, so "start" from an app is refused with a reason; everything else
 * works from anywhere. Changing what was learned is yours to do in Core.
 *
 * ops: state · preview {text, blend, speed} · learn {word} · learnstop · learnplay {id} · keep {word, ipa} · soundsof {how}
 *      · wake {on, high} · say {text} · hush · bargein {on} · voicechanged · start · stop · resume · models · download {id}
 *      · unmodel {id} · learning {on} · ptt {down} · profile · proposals · approve {key,value} · rollback {revision} · reset
 *      · ledger {last} · switches (the family's switches without a button) · switch {what, on}
 * The old Auralis.kt.
 */
public final class Auralis {
    private Auralis() { }
    static final String NS = "auralis";
    static final Set<String> CORE_ONLY = new HashSet<>(Arrays.asList("approve", "rollback", "reset", "learning", "download", "unmodel", "bargein", "wake", "power"));

    public static void put(Context c, String k, String v) { FamilyDataProvider.write(c, NS, k, v); }

    public static void install(Context app) {
        AuralisVoice.init(app);
        FamilyDataProvider.extend("auralis.", (ctx, method, x, caller) -> provider(app, method, x, caller));
    }

    static JSONObject ok() { JSONObject o = new JSONObject(); try { o.put("ok", true); } catch (Exception ignored) { } return o; }
    static JSONObject no(String why) { JSONObject o = new JSONObject(); try { o.put("ok", false).put("why", why); } catch (Exception ignored) { } return o; }
    static JSONObject res(String err) { return err == null ? ok() : no(err); }

    interface LearnerUse { JSONObject use(RustCore.Learner L) throws Exception; }
    /** work on the learner, one at a time: the running service's, or one opened from the files (and closed) when the microphone is off */
    static JSONObject withLearner(Context c, LearnerUse u) throws Exception {
        AuralisService s = AuralisService.self;
        RustCore.Learner running = s == null ? null : s.learner;
        if (running != null) synchronized (running) { if (s.learner == running) return u.use(running); }
        try (RustCore.Learner L = AuralisStore.open(c)) { return u.use(L); }
    }
    /** one learner op whose answer goes to the page as it is, with ok */
    static JSONObject ask(Context c, String op, JSONObject args) throws Exception { return withLearner(c, L -> new JSONObject(L.call(op, args.toString())).put("ok", true)); }
    static void saved(Context c, RustCore.Learner L) { AuralisStore.save(c, L); AuralisService s = AuralisService.self; if (s != null) { s.applyLearned(); s.publish(true); } }

    public static JSONObject state(Context c) {
        try {
            AuralisService s = AuralisService.self;
            if (s != null) {
                String why = EarsKeep.why(true, true, true, s.wake != null && "ready".equals(s.wake.status), s.ears != null && "ready".equals(s.ears.status));
                return s.stateJson().put("models", AuralisModels.state(c)).put("voice", AuralisVoice.state(c)).put("permission", true).put("why", why == null ? JSONObject.NULL : why).put("enabled", AuralisKeep.enabled(c));
            }
            int revision = withLearner(c, L -> new JSONObject(L.call("status", ""))).getInt("revision");
            boolean perm = c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            String why = EarsKeep.why(AuralisKeep.wanted(c), false, AuralisKeep.permission(c), false, false);
            return new JSONObject().put("on", false).put("learning", c.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("learning", true))
                .put("revision", revision).put("models", AuralisModels.state(c)).put("voice", AuralisVoice.state(c))
                .put("wake", new JSONObject().put("status", "off").put("on", AuralisWake.on(c)).put("high", AuralisWake.high(c))).put("permission", perm)
                .put("wanted", AuralisKeep.wanted(c)).put("why", AuralisKeep.enabled(c) ? (why == null ? JSONObject.NULL : why) : meridian.voice.aurora.AuroraPower.OFF).put("enabled", AuralisKeep.enabled(c));
        } catch (Exception e) { return no(String.valueOf(e.getMessage())); }
    }

    public static JSONObject handle(Context c, String op, String json, String app) {
        JSONObject a;
        try { a = new JSONObject(json == null ? "{}" : json); } catch (Exception e) { a = new JSONObject(); }
        long now = System.currentTimeMillis();
        if (!meridian.voice.aurora.AuroraPower.allows(op, AuralisKeep.enabled(c))) {
            JSONObject off = no(meridian.voice.aurora.AuroraPower.OFF);
            try { off.put("off", true); } catch (Exception ignored) { }
            return off;
        }
        try {
            switch (op) {
                case "power": AuralisKeep.setEnabled(c, a.optBoolean("on", true)); CoreBoard.poke(c, "voice/aurora"); return state(c).put("ok", true);
                case "state": return state(c).put("ok", true);
                case "start":
                    if (c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return no("permission").put("need", "microphone");
                    if (!"core".equals(app)) return no("Android starts the microphone only from the app in front: open Core and start listening there");
                    try { c.startForegroundService(new Intent(c, AuralisService.class)); CoreBoard.poke(c, "voice/aurora"); return ok(); } catch (Throwable t) { return no("Android refused: " + t.getClass().getSimpleName()); }
                case "stop": { AuralisService s = AuralisService.self; if (s != null) s.stopAll(); else AuralisKeep.setWanted(c, false); CoreBoard.poke(c, "voice/aurora"); return ok(); }
                case "resume": { if (!"core".equals(app)) return no("only in Core (apps send Core's PendingIntent)"); String act = AuralisKeep.resume(c, true, "page").name(); CoreBoard.poke(c, "voice/aurora"); return ok().put("act", act); }
                /* the family's switches that have no button (core/settings Switches): she reads them, and changes one when the owner said so */
                case "switches": return ok().put("list", new JSONArray(meridian.kernel.json.Json.json(meridian.core.settings.Switches.list(SettingsApi.state(c)))));
                case "switch": {
                    if (!a.has("on")) return no("on or off?");
                    String id = a.optString("what"), why = SettingsApi.turn(c, id, a.optBoolean("on"), app);
                    return why != null ? no(why) : ok().put("words", meridian.core.settings.Switches.words(SettingsApi.state(c), id));
                }
                case "models": return ok().put("models", AuralisModels.state(c));
                case "say": { String t = a.optString("text").trim(); if (t.length() > 4000) t = t.substring(0, 4000); return t.isEmpty() ? no("nothing to say") : res(AuralisVoice.say(c, t)); }
                case "hush": AuralisVoice.hush(); return ok();
                case "preview": {
                    JSONObject b = a.optJSONObject("blend"); Map<String, Float> m = new LinkedHashMap<>();
                    if (b != null) for (Iterator<String> it = b.keys(); it.hasNext(); ) { String k = it.next(); m.put(k, (float) b.optDouble(k)); }
                    String text = a.optString("text"); if (text.length() > 600) text = text.substring(0, 600);
                    return res(AuralisVoice.preview(c, text, m.isEmpty() ? null : m, Math.max(0.5f, Math.min(2f, (float) a.optDouble("speed", 1.0)))));
                }
                case "learn":
                    if (AuralisService.self == null && "core".equals(app)) try { c.startForegroundService(new Intent(c, AuralisService.class)); } catch (Throwable ignored) { }
                    return res(AuralisVoice.learnArm(c, a.optString("word")));
                case "learnstop": AuralisVoice.learnStop(); return ok();
                case "learnplay": return AuralisVoice.playHeard(a.optString("id")) ? ok() : no("that sound is gone: learn the word again");
                case "keep": return res(AuralisVoice.keep(c, a.optString("word"), a.optString("ipa")));
                case "soundsof": { String ipa = AuralisVoice.soundsOf(c, a.optString("how")); return ipa == null ? no("no sounds found for that") : ok().put("ipa", ipa); }
                case "wake": { AuralisWake.set(c, a.has("on") ? a.optBoolean("on") : null, a.has("high") ? a.optBoolean("high") : null); AuralisService sv = AuralisService.self; if (sv != null && sv.wake != null) sv.wake.reload(); return ok(); }
                case "bargein": AuralisVoice.setInterrupts(c, a.optBoolean("on", true)); return ok();
                case "voicechanged": AuralisVoice.changed(); return ok();
                case "download": { if (!"core".equals(app)) return no("only in Core"); String err = AuralisModels.download(c, a.optString("id", "ears")); CoreBoard.poke(c, "voice/aurora"); return res(err); }
                case "unmodel": { if (!"core".equals(app)) return no("only in Core"); boolean del = AuralisModels.delete(c, a.optString("id", "ears")); if (del) CoreBoard.poke(c, "voice/aurora"); return del ? ok() : no("not now (it is downloading)"); }
                case "learning": {
                    boolean on = a.optBoolean("on", true); AuralisService s = AuralisService.self;
                    if (s != null) s.turnLearning(on); else c.getSharedPreferences("auralis", Context.MODE_PRIVATE).edit().putBoolean("learning", on).apply();
                    return ok();
                }
                case "ptt": { AuralisService s = AuralisService.self; if (s == null) return no("not listening"); if (a.optBoolean("down")) s.ptt = true; else s.releasePtt(); return ok(); }
                case "profile": return ask(c, "profile", new JSONObject());
                case "proposals": return ask(c, "proposals", new JSONObject());
                case "approve": {
                    final JSONObject args = a;
                    return withLearner(c, L -> {
                        String key = args.optString("key"); JSONObject p = null;
                        JSONArray ps = new JSONObject(L.call("proposals", "")).getJSONArray("proposals");
                        for (int i = 0; i < ps.length(); i++) if (ps.getJSONObject(i).getString("key").equals(key)) { p = ps.getJSONObject(i); break; }
                        if (p == null) return no("no such proposal");
                        int value = p.getInt("value");
                        if (args.has("value") && args.optInt("value") != value) return no("the proposal changed: look again");
                        L.call("approve", new JSONObject().put("key", key).put("value", value).put("atMs", now).toString()); saved(c, L); return ok();
                    });
                }
                case "rollback": {
                    final int to = a.optInt("revision", -1);
                    return withLearner(c, L -> {
                        if (!new JSONObject(L.call("rollback", new JSONObject().put("to", to).put("atMs", now).toString())).getBoolean("ok")) return no("no such revision");
                        saved(c, L); return ok();
                    });
                }
                case "reset": return withLearner(c, L -> { L.call("reset", new JSONObject().put("atMs", now).toString()); saved(c, L); return ok(); });
                case "ledger": return ask(c, "ledger", new JSONObject().put("last", Math.max(1, Math.min(500, a.optInt("last", 100)))));
                default: return no("unknown Auralis method");
            }
        } catch (Exception e) { return no(String.valueOf(e.getMessage())); }
    }

    /** the provider's way in (apps): method "auralis.<op>", argument v */
    public static Bundle provider(Context c, String method, Bundle x, String app) {
        String op = method.startsWith("auralis.") ? method.substring(8) : method;
        Bundle out = new Bundle();
        /* a family app in front asks for Core's PendingIntent and sends it itself while it is visible (Android's exemption for a
           while-in-use foreground service); only when you wanted listening and it is off */
        if ("resume".equals(op)) {
            EarsKeep.Act act = meridian.voice.aurora.AuroraPower.decide(AuralisKeep.enabled(c), AuralisKeep.wanted(c), AuralisService.running(), AuralisKeep.permission(c), true);
            if (act == EarsKeep.Act.START) out.putParcelable("pi", AuralisKeep.pending(c));
            try { out.putString("v", ok().put("act", act.name()).toString()); } catch (Exception ignored) { }
            return out;
        }
        if (!"core".equals(app) && CORE_ONLY.contains(op)) { out.putString("v", no("only in Core").toString()); return out; }
        out.putString("v", handle(c, op, x == null ? null : x.getString("v"), app).toString());
        return out;
    }
}
