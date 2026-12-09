package com.meridian.core.auralis;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.voice.aurora.Learning.FeatureStat;
import meridian.voice.aurora.Learning.Feature;
import meridian.voice.aurora.Learning.Learner;
import meridian.voice.aurora.Learning.LedgerEvent;
import meridian.voice.aurora.Learning.Profile;
import meridian.voice.aurora.Learning.SessionSummary;

/**
 * What was learned, kept in Core's own files (auralis/state.json): the profile, its earlier revisions (so you can go back)
 * and the ledger. Derived measurements only: no sound is ever stored. The old AuralisStore.kt.
 */
public final class AuralisStore {
    private AuralisStore() { }

    static File file(Context c) { File d = new File(c.getFilesDir(), "auralis"); d.mkdirs(); return new File(d, "state.json"); }

    static JSONObject stat(FeatureStat s) throws Exception { return new JSONObject().put("median", (double) s.median).put("mad", (double) s.mad).put("n", s.n).put("conf", (double) s.confidence); }
    static FeatureStat statOf(JSONObject o) { return new FeatureStat((float) o.optDouble("median"), (float) o.optDouble("mad"), o.optInt("n"), (float) o.optDouble("conf")); }
    static JSONObject feats(Map<Feature, FeatureStat> m) throws Exception { JSONObject o = new JSONObject(); for (Map.Entry<Feature, FeatureStat> e : m.entrySet()) o.put(e.getKey().name(), stat(e.getValue())); return o; }
    static Map<Feature, FeatureStat> featsOf(JSONObject o) {
        Map<Feature, FeatureStat> out = new EnumMap<>(Feature.class);
        if (o == null) return out;
        for (Iterator<String> it = o.keys(); it.hasNext(); ) { String k = it.next(); try { out.put(Feature.valueOf(k), statOf(o.getJSONObject(k))); } catch (Exception ignored) { } }
        return out;
    }

    public static JSONObject profileJson(Profile p) throws Exception {
        JSONArray ss = new JSONArray();
        for (SessionSummary s : p.sessions) ss.put(new JSONObject().put("at", s.atMs).put("turns", s.turns).put("voicedMin", (double) s.voicedMin).put("features", feats(s.features)));
        return new JSONObject().put("revision", p.revision).put("identity", feats(p.identity)).put("applied", new JSONObject(p.applied)).put("sessions", ss);
    }

    static Profile profileOf(JSONObject o) {
        List<SessionSummary> sessions = new ArrayList<>();
        JSONArray a = o.optJSONArray("sessions");
        if (a != null) for (int i = 0; i < a.length(); i++) { JSONObject s = a.optJSONObject(i); if (s != null) sessions.add(new SessionSummary(s.optLong("at"), s.optInt("turns"), (float) s.optDouble("voicedMin"), featsOf(s.optJSONObject("features")))); }
        Map<String, Integer> applied = new LinkedHashMap<>();
        JSONObject ap = o.optJSONObject("applied");
        if (ap != null) for (Iterator<String> it = ap.keys(); it.hasNext(); ) { String k = it.next(); applied.put(k, ap.optInt(k)); }
        return new Profile(o.optInt("revision"), featsOf(o.optJSONObject("identity")), sessions, applied);
    }

    public static JSONArray ledgerJson(List<LedgerEvent> l, int last) throws Exception {
        JSONArray a = new JSONArray();
        for (LedgerEvent e : l.subList(Math.max(0, l.size() - last), l.size())) a.put(new JSONObject().put("at", e.atMs).put("type", e.type).put("detail", e.detail).put("revision", e.revision));
        return a;
    }

    public static void save(Context c, Learner L) {
        try {
            JSONArray h = new JSONArray(); for (Profile p : L.history) h.put(profileJson(p));
            JSONObject o = new JSONObject().put("profile", profileJson(L.profile())).put("history", h).put("ledger", ledgerJson(L.ledger, 500));
            File f = file(c), tmp = new File(f.getPath() + ".part");
            Files.write(tmp.toPath(), o.toString().getBytes(StandardCharsets.UTF_8));
            if (!tmp.renameTo(f)) android.util.Log.w("Auralis", "state not kept");
        } catch (Exception e) { android.util.Log.w("Auralis", "state not saved", e); }
    }

    public static void load(Context c, Learner L) {
        File f = file(c); if (!f.exists()) return;
        try {
            JSONObject o = new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
            List<Profile> hist = new ArrayList<>(); JSONArray a = o.optJSONArray("history");
            if (a != null) for (int i = 0; i < a.length(); i++) hist.add(profileOf(a.getJSONObject(i)));
            List<LedgerEvent> led = new ArrayList<>(); JSONArray b = o.optJSONArray("ledger");
            if (b != null) for (int i = 0; i < b.length(); i++) { JSONObject e = b.getJSONObject(i); led.add(new LedgerEvent(e.optLong("at"), e.optString("type"), e.optString("detail"), e.optInt("revision"))); }
            L.restore(profileOf(o.getJSONObject("profile")), hist, led);
        } catch (Exception e) { android.util.Log.w("Auralis", "state not read", e); }
    }
}
