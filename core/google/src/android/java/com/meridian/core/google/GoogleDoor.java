package com.meridian.core.google;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.meridian.core.data.FamilyDataProvider;
import meridian.core.google.GoogleFamily;
import meridian.core.google.GoogleKept;
import meridian.core.google.GoogleRules;
import meridian.core.settings.Suite;
import meridian.kernel.json.Json;

/**
 * The one door GleGoo has into Meridian: content://com.meridian.core.google, behind a signature permission of its own
 * (com.meridian.permission.GLEGOO). call(method): state; may {service, tool, kind}; done {service, tool, kind, out, in, end}.
 * Core's own page reads and sets the rules through {@link #stateJson} and {@link #rule}.
 */
public final class GoogleDoor extends ContentProvider {
    static final String GLEGOO = "com.meridian.glegoo", RULES = "google.rules", SEEN = "google.seen", KEPT = "google.kept";
    private static final Object LOCK = new Object();

    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String arg, Bundle in) {
        Context c = getContext();
        if (c == null || !GLEGOO.equals(getCallingPackage())) throw new SecurityException("only GleGoo");
        Bundle a = in == null ? Bundle.EMPTY : in;
        String service = a.getString("service", ""), tool = a.getString("tool", ""), kind = a.getString("kind", "");
        if ("state".equals(method)) return out(stateJson(c, 40));
        if ("may".equals(method)) return out(Json.json(GoogleRules.may(rules(c), online(c), service, kind)));
        if ("done".equals(method)) {
            synchronized (LOCK) { write(c, SEEN, GoogleRules.note(read(c, SEEN), System.currentTimeMillis(), service, tool, kind, a.getLong("out"), a.getLong("in"), a.getString("end", ""))); }
            return out("{\"ok\":true}");
        }
        /* GleGoo fell over: Core writes it down like a fall of any other app (care/health), so that there is one writer */
        if ("fault".equals(method)) {
            String t = a.getString("text", ""); if (t.isEmpty() || t.length() > 30_000) return out("{\"ok\":false}");
            Falls f = falls; return out("{\"ok\":" + (f != null && f.keep(t)) + "}");
        }
        /* the owner has an answer read to him: Meridian's own voice, on the phone; nothing leaves it. No text: the voice stops */
        if ("say".equals(method)) {
            String t = a.getString("text", "").trim(); Map<String, Object> read = new LinkedHashMap<>(); if (!t.isEmpty()) read.put("text", t.length() > 4000 ? t.substring(0, 4000) : t);
            String v = com.meridian.core.data.AskLine.as(c, "core", t.isEmpty() ? "auralis.hush" : "auralis.say", Json.json(read)); return out(v == null ? "{\"ok\":false}" : v);
        }
        /* what Aurora gave for GleGoo, once, and not after ten minutes */
        if ("handed".equals(method)) { String t; synchronized (LOCK) { t = System.currentTimeMillis() - handedAt < 600_000 ? handed : ""; handed = ""; } Map<String, Object> m = new LinkedHashMap<>(); m.put("text", t); return out(Json.json(m)); }
        /* what was done in GleGoo stays on the phone for the five apps, which have no internet */
        if ("keep".equals(method)) return out("{\"ok\":" + keep(c, a.getString("title", ""), a.getString("text", ""), a.getString("from", ""), a.getBoolean("mine", true)) + "}");
        if ("family".equals(method)) return out(Json.json(family(c, tool, a.getString("args", "{}"))));
        return out("{\"error\":\"unknown\"}");
    }

    /** what GleGoo may ask of Meridian: a translation, or what the library knows. Nothing else of the family is in reach, and what the owner wrote is never given: the library's cards only */
    private static Map<String, Object> family(Context c, String tool, String args) {
        Map<String, Object> r = new LinkedHashMap<>(), may = GoogleRules.may(rules(c), online(c), GoogleRules.MERIDIAN, GoogleRules.READS), in = new LinkedHashMap<>();
        if ("no".equals(may.get("answer"))) { r.put("why", may.get("why")); return r; }
        try {
            Object o = Json.parse(args); Map<?, ?> g = o instanceof Map ? (Map<?, ?>) o : new LinkedHashMap<>(); String method;
            if ("translate".equals(tool)) { method = "lang.translate"; in.put("text", String.valueOf(g.get("text"))); in.put("to", "hr".equals(g.get("to")) ? "hr" : "en"); }
            else if ("look_up".equals(tool)) { method = "engine.pack"; in.put("op", "formodel"); in.put("q", String.valueOf(g.get("question"))); in.put("app", "glegoo"); in.put("modelB", 0.0); in.put("methods", true); }
            else {   /* the Fixer, the Sandbox, Media and the Lab: an engine's own ask, in Parallel, without the internet */
                Map<String, Object> q = GoogleFamily.request(tool, g); if (q.containsKey("why")) return q;
                q.put("run", "glegoo-" + android.os.SystemClock.elapsedRealtimeNanos()); Object back = Json.parse(com.meridian.core.data.AskLine.answer("core", Json.json(q), () -> false));
                return GoogleFamily.answer(tool, back instanceof Map ? (Map<?, ?>) back : new LinkedHashMap<String, Object>());
            }
            String v = com.meridian.core.data.AskLine.as(c, "core", method, Json.json(in)); Object p = v == null ? null : Json.parse(v); Map<?, ?> m = p instanceof Map ? (Map<?, ?>) p : new LinkedHashMap<>();
            if (!(m.get("text") instanceof String) || Boolean.FALSE.equals(m.get("ok"))) { r.put("why", m.get("why") instanceof String ? m.get("why") : "Meridian gave no answer."); return r; }
            r.put("text", m.get("text")); return r;
        } catch (RuntimeException e) { android.util.Log.w("core.google", tool + " was not answered", e); r.put("why", "Meridian could not answer this."); return r; }
    }

    private static String handed = ""; private static long handedAt;
    /** writes down that GleGoo fell over; Core hands it in when it starts (care/health) */
    public interface Falls { boolean keep(String text); }
    public static volatile Falls falls;

    /**
     * knowledge.google, for the five apps (Core's ask desk): { hand } lays something into GleGoo. The five stay offline: nothing is
     * sent here. It waits in Core until GleGoo is opened, lies there before the owner, and only his Send takes it onto the internet.
     */
    public static Map<String, Object> ask(Context c, Map<String, Object> in) {
        Map<String, Object> out = new LinkedHashMap<>(); out.put("text", ""); String give = in.get("hand") instanceof String ? ((String) in.get("hand")).trim() : "";
        if (give.isEmpty() || give.length() > HAND) { out.put("verdict", "failed"); out.put("why", give.isEmpty() ? "There is nothing to give." : "This is too long for GleGoo."); return out; }
        try { c.getPackageManager().getPackageInfo(GLEGOO, 0); } catch (android.content.pm.PackageManager.NameNotFoundException e) { out.put("verdict", "not-here"); out.put("why", "GleGoo is not on this phone."); return out; }
        synchronized (LOCK) { handed = give; handedAt = System.currentTimeMillis(); }
        out.put("verdict", "ready"); out.put("text", "It is in GleGoo. Look at it there and send it."); return out;
    }
    private static final int HAND = 60_000;

    private static boolean keep(Context c, String title, String text, String from, boolean mine) {
        List<Map<String, Object>> old, now;
        synchronized (LOCK) { old = GoogleKept.read(read(c, KEPT)); now = GoogleKept.add(old, System.currentTimeMillis(), title, text, from, mine); if (now == null || !write(c, KEPT, Json.json(now))) return false; }
        for (String id : GoogleKept.gone(old, now)) library(c, id, null, null);
        if (!mine) library(c, (String) now.get(0).get("id"), (String) now.get(0).get("title"), (String) now.get(0).get("text"));
        return true;
    }
    /** a document of the library (library/mind), where the Fixer, Chat, the Coder and the others look things up; no text: it is taken out. Gemini's words are no source: unverified */
    private static void library(Context c, String id, String title, String text) {
        Map<String, Object> m = new LinkedHashMap<>(); m.put("kind", "doc"); m.put("id", id);
        if (text == null) { m.put("retire", true); m.put("reason", "removed from what GleGoo made"); } else { m.put("title", "From Google: " + title); m.put("text", text); m.put("trust", "UNVERIFIED"); }
        try { com.meridian.core.data.AskLine.as(c, "core", "mind.put", Json.json(m)); } catch (RuntimeException e) { android.util.Log.w("core.google", "the library did not take " + id, e); }
    }
    /** Core's page: what GleGoo made. op list: the rows; get: one with its text; drop: one, or all with id "*" */
    public static String keptJson(Context c, String op, String id) {
        Map<String, Object> o = new LinkedHashMap<>(); List<Map<String, Object>> l;
        synchronized (LOCK) {
            l = GoogleKept.read(read(c, KEPT));
            if ("drop".equals(op)) { List<Map<String, Object>> n = "*".equals(id) ? new java.util.ArrayList<>() : GoogleKept.drop(l, id); if (!write(c, KEPT, Json.json(n))) { o.put("why", "It could not be removed."); return Json.json(o); } for (String x : GoogleKept.gone(l, n)) library(c, x, null, null); l = n; }
        }
        if ("get".equals(op)) { Map<String, Object> x = GoogleKept.get(l, id); if (x == null) o.put("why", "It is not here any more."); else o.putAll(x); return Json.json(o); }
        o.put("rows", GoogleKept.rows(l)); return Json.json(o);
    }
    private static Bundle out(String json) { Bundle b = new Bundle(); b.putString("json", json); return b; }
    static boolean online(Context c) {
        String s = FamilyDataProvider.portData(c, "prm.suite", null);
        if (s == null) return false;
        Suite.State x = Suite.read(s);
        return x.netMaster && !x.netHard;
    }
    /** the rules as they are kept, for the Board; null when none was ever set */
    static String kept(Context c) { return read(c, RULES); }
    private static Map<String, String> rules(Context c) { return GoogleRules.read(read(c, RULES)); }

    /** Core's page: the rules, the switch and the last lines, and whether GleGoo is on the phone */
    public static String stateJson(Context c, int last) {
        Map<String, Object> o = GoogleRules.state(rules(c), online(c), read(c, SEEN), last);
        boolean here; try { c.getPackageManager().getPackageInfo(GLEGOO, 0); here = true; } catch (android.content.pm.PackageManager.NameNotFoundException e) { here = false; }
        o.put("installed", here);
        return Json.json(o);
    }
    /** Core's page, after the owner's tap in Core's own window: one rule; null, or why it was not set */
    public static String rule(Context c, String service, String rule) {
        synchronized (LOCK) {
            Map<String, String> r = rules(c); String why = GoogleRules.set(r, service, rule);
            if (why != null) return why;
            return write(c, RULES, Json.json(new LinkedHashMap<String, Object>(r))) ? null : "The rule could not be saved.";
        }
    }

    private static String read(Context c, String name) {
        File f = new File(c.getFilesDir(), name);
        try { return f.isFile() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null; }
        catch (IOException e) { android.util.Log.w("core.google", name + " was not read", e); return null; }
    }
    /** written whole beside the old one and then put in its place: a phone that goes off in between keeps the old one */
    private static boolean write(Context c, String name, String s) {
        File f = new File(c.getFilesDir(), name), t = new File(c.getFilesDir(), name + ".new");
        try { Files.write(t.toPath(), s.getBytes(StandardCharsets.UTF_8)); Files.move(t.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); return true; }
        catch (IOException e) { android.util.Log.w("core.google", name + " was not written", e); return false; }
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
