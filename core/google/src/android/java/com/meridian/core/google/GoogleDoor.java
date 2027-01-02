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
import java.util.Map;

import com.meridian.core.data.FamilyDataProvider;
import meridian.core.google.GoogleRules;
import meridian.core.google.Manuals;
import meridian.core.settings.Suite;
import meridian.kernel.json.Json;

/**
 * The one door GleGoo has into Meridian: content://com.meridian.core.google, behind a signature permission of its own
 * (com.meridian.permission.GLEGOO). call(method): state; may {service, tool, kind}; done {service, tool, kind, out, in, end}.
 * Core's own page reads and sets the rules through {@link #stateJson} and {@link #rule}.
 */
public final class GoogleDoor extends ContentProvider {
    static final String GLEGOO = "com.meridian.glegoo", RULES = "google.rules", SEEN = "google.seen";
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
            else { r.put("why", "Meridian does not offer this to GleGoo."); return r; }
            String v = com.meridian.core.data.AskLine.as(c, "core", method, Json.json(in)); Object p = v == null ? null : Json.parse(v); Map<?, ?> m = p instanceof Map ? (Map<?, ?>) p : new LinkedHashMap<>();
            if (!(m.get("text") instanceof String) || Boolean.FALSE.equals(m.get("ok"))) { r.put("why", m.get("why") instanceof String ? m.get("why") : "Meridian gave no answer."); return r; }
            r.put("text", m.get("text")); return r;
        } catch (RuntimeException e) { android.util.Log.w("core.google", tool + " was not answered", e); r.put("why", "Meridian could not answer this."); return r; }
    }

    private static String handed = ""; private static long handedAt;
    /** writes down that GleGoo fell over; Core hands it in when it starts (care/health) */
    public interface Falls { boolean keep(String text); }
    public static volatile Falls falls;

    private static final Uri GLEGOO_DESK = Uri.parse("content://com.meridian.glegoo.desk");
    /**
     * knowledge.google, for Chat, Parallel, Aurora and the others (Core's ask desk): { q } asks Google's manuals, { service, tool, args } a tool of a
     * service. GleGoo does it, by the same rules: what the owner has set to Read freely, and the doors that need no account. A change, or a
     * service he wants to be asked about, is not done from here: GleGoo has the window for it.
     */
    public static Map<String, Object> ask(Context c, Map<String, Object> in) {
        Map<String, Object> out = new LinkedHashMap<>(); String q = in.get("q") instanceof String ? ((String) in.get("q")).trim() : "";
        String service = q.isEmpty() ? String.valueOf(in.get("service")) : "devknow", tool = q.isEmpty() ? String.valueOf(in.get("tool")) : "search_documents"; Object args = in.get("args");
        if (!q.isEmpty()) { Map<String, Object> g = new LinkedHashMap<>(); g.put("query", q.length() > 500 ? q.substring(0, 500) : q); args = g; }
        String give = in.get("hand") instanceof String ? ((String) in.get("hand")).trim() : "";
        if (!give.isEmpty()) {   /* a task for GleGoo: it waits here until GleGoo is opened, and lies there before the owner; only he sends it */
            try { c.getPackageManager().getPackageInfo(GLEGOO, 0); } catch (android.content.pm.PackageManager.NameNotFoundException e) { out.put("verdict", "not-here"); out.put("text", ""); out.put("why", "GleGoo is not on this phone."); return out; }
            synchronized (LOCK) { handed = give.length() > 2000 ? give.substring(0, 2000) : give; handedAt = System.currentTimeMillis(); }
            out.put("verdict", "ready"); out.put("text", "It is in GleGoo, where all of Google's tools are. Look at it there and send it."); return out;
        }
        if (!online(c)) { out.put("verdict", "refused"); out.put("text", ""); out.put("why", "The internet is off for Meridian in Core."); return out; }
        Bundle b = new Bundle(); b.putString("service", service); b.putString("tool", tool); b.putString("args", Json.json(args instanceof Map ? args : new LinkedHashMap<String, Object>()));
        Map<?, ?> m = new LinkedHashMap<>();
        try (android.content.ContentProviderClient p = c.getContentResolver().acquireUnstableContentProviderClient(GLEGOO_DESK)) {
            if (p == null) { out.put("verdict", "not-here"); out.put("text", ""); out.put("why", "GleGoo is not on this phone."); return out; }
            Bundle r = p.call("ask", null, b); Object o = r == null ? null : Json.parse(r.getString("json", "")); if (o instanceof Map) m = (Map<?, ?>) o;
        } catch (android.os.RemoteException | RuntimeException e) { android.util.Log.w("core.google", "GleGoo did not answer", e); }
        boolean ok = m.get("text") instanceof String;
        if (ok && !q.isEmpty()) {   /* the manuals: the passages about it, as large as the asker has room for */
            Map<String, Object> p = Manuals.pick((String) m.get("text"), q, in.get("chars") instanceof Number ? ((Number) in.get("chars")).intValue() : 2000); out.putAll(p);
            out.put("verdict", "".equals(p.get("text")) ? "nothing" : "answered"); out.put("note", ""); return out;
        }
        out.put("verdict", ok ? "answered" : Boolean.TRUE.equals(m.get("ask")) ? "needs-you" : "failed"); out.put("text", ok ? m.get("text") : "");
        out.put(ok || Boolean.TRUE.equals(m.get("ask")) ? "note" : "why", ok ? "" : Boolean.TRUE.equals(m.get("ask")) ? "Ask for this in GleGoo, or set the service to Read freely in Core." : m.get("why") instanceof String ? m.get("why") : "GleGoo did not answer.");
        return out;
    }
    private static Bundle out(String json) { Bundle b = new Bundle(); b.putString("json", json); return b; }

    /** the family's internet switch and the hard offline tunnel; what cannot be read counts as off */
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
