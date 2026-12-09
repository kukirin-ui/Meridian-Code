package com.meridian.core.data;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.net.Uri;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.Namespace;
import meridian.bus.ports.PortRules;

/**
 * 2.5.0: the family's shared data, owned by Meridian Core (content://com.meridian.core.data). Only apps signed with the family key
 * (holding com.meridian.permission.FAMILY_PREFS) can use it; call() checks that itself, because Android does not for call().
 *
 * One table of (namespace, key, value, time). Used through ContentResolver.call(uri, method, namespace, extras):
 *   get   {k}        -> {v}            the value, or no "v"
 *   put   {k, v}     -> {ok}
 *   del   {k}        -> {ok}
 *   list  -          -> {v: JSON}      {key: value} of the namespace, newest first
 *   add   {v}        -> {k}            a new entry with a time key (inbox entries); the namespace keeps the newest 100
 *   clear -          -> {ok}
 *   since {k: cursor} -> {v: JSON}     2026-11-16: the rows of the namespace written after the cursor ("t|key", "" for all), oldest
 *                                      first: {rows:[{k,v,t}], next, more}. One answer stays under SINCE_BUDGET characters (Android's
 *                                      Binder limit is about 1 MB a call); "more" means call again with "next".
 *   putif {k, v, t}  -> {ok, t} | {conflict, v, t}   2026-11-16: write only when the row's time is still t ("0": the row must not
 *                                      exist), so two apps never overwrite each other's change unseen; on a conflict the current
 *                                      row comes back to be merged.
 * Row times only grow (tick()), so "since" never misses a row written in the same millisecond.
 * Each change notifies content://com.meridian.core.data/<namespace>, so an open app sees it at once (no polling).
 * Ports (suite plan, Phase B): namespaces "port.<name>" are the family's typed ports, declared in docs/ports.json and checked
 * by PortRules before every write. Plain put/del/putif/add/clear on them is refused; they take:
 *   pub  {v}  -> {ok, seq} | {err}   tlm and prm ports, the owner only: replaces the value
 *   pub  {k,v} -> {ok, seq} | {err}  keyed ports (one entry per job id), the owner only: replaces entry k; newest 100 kept
 *   send {v}  -> {ok, seq} | {err}   cmd ports, any family app: one more entry (newest 100 kept)
 *   log  {v}  -> {ok, seq} | {err}   evr ports, any family app: one more entry (newest 100 kept)
 *   take {k}  -> {ok} | {err}        cmd ports, the owner only: removes entry k after reading it ("" or none: all of them)
 * The stored value is {seq, at, from, data}; seq only grows per port, "from" is the app Android says is calling.
 * Namespaces in use: brain (Chat's current model), learned (learned cards), commands (each app's published commands),
 * inbox.<app> (results and notes for that app).
 * 2026-11-17: methods "lib.put", "lib.search", "lib.get", "lib.stats" are the family's fix library (LibStore, its own database);
 * the namespace is not used for them. They go there before any namespace rule, with the caller Android reported.
 */
public class FamilyDataProvider extends ContentProvider {
    public static final String AUTHORITY = "com.meridian.core.data";
    private static final String PERM = "com.meridian.permission.FAMILY_PREFS";

    /** A method prefix ("lang.", "lib.", "auralis.", "peer.") a station registers. The station's install() calls extend. */
    public interface Door { Bundle open(Context ctx, String method, Bundle x, String caller); }
    /** A namespace that lives in another store (the learned cards). LearnedApi.install calls own. */
    public interface Owner { boolean owns(String ns); Namespace store(Context ctx); }
    private static final Map<String, Door> DOORS = new LinkedHashMap<String, Door>();
    private static final List<Owner> OWNERS = new ArrayList<Owner>();
    public static synchronized void extend(String prefix, Door door) { DOORS.put(prefix, door); }
    public static synchronized void own(Owner owner) { OWNERS.add(owner); }
    private static synchronized List<Map.Entry<String, Door>> doors() { return new ArrayList<Map.Entry<String, Door>>(DOORS.entrySet()); }
    private static synchronized List<Owner> owners() { return new ArrayList<Owner>(OWNERS); }

    static Bundle bundleOf(Map<String, Object> m) {
        Bundle b = new Bundle();
        if (m == null) return b;
        for (Map.Entry<String, Object> e : m.entrySet()) {
            Object v = e.getValue();
            if (v == null || "changed".equals(e.getKey())) continue;
            if (v instanceof Boolean) b.putBoolean(e.getKey(), (Boolean) v);
            else b.putString(e.getKey(), String.valueOf(v));
        }
        return b;
    }
    private static final int KEEP = 100;
    private static final int SINCE_BUDGET = 200000, SINCE_ROWS = 500;
    private static long lastTick;

    /** A row time that is never smaller than the one before it (the clock can stand still within a millisecond or step back). */
    public static synchronized long tick() { long t = Math.max(System.currentTimeMillis(), lastTick + 1); lastTick = t; return t; }
    private Db db;
    private static Db shared;

    /** One database for the provider and Core's own code (WorkService writes job progress here). */
    static synchronized Db open(Context c) { if (shared == null) shared = new Db(c.getApplicationContext()); return shared; }

    /** Core's own writes (no permission check: same app). */
    public static void write(Context c, String ns, String k, String v) {
        ContentValues cv = new ContentValues(); cv.put("ns", ns); cv.put("k", k); cv.put("v", v); cv.put("t", tick());
        open(c).getWritableDatabase().insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
        try { c.getContentResolver().notifyChange(Uri.parse("content://" + AUTHORITY + "/" + ns), null); } catch (Throwable t) { }
    }

    public static String read(Context c, String ns, String k) {
        Cursor q = open(c).getWritableDatabase().rawQuery("SELECT v FROM data WHERE ns=? AND k=?", new String[] { ns, k });
        try { return q.moveToFirst() ? q.getString(0) : null; } finally { q.close(); }
    }

    private static final class Db extends SQLiteOpenHelper {
        Db(Context c) { super(c, "family-data.db", null, 1); }
        @Override public void onCreate(SQLiteDatabase d) {
            d.execSQL("CREATE TABLE data (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT, t INTEGER NOT NULL, PRIMARY KEY (ns, k))");
        }
        @Override public void onUpgrade(SQLiteDatabase d, int o, int n) { }
    }

    @Override public boolean onCreate() {
        db = open(getContext());
        /* 3.0.15: Core's process started (any app or Core itself touched it): the release's knowledge and Health's look are
           refreshed when this versionCode has not been refreshed for yet (Refresh; a background thread, a few seconds later) */
        try { Class.forName("com.meridian.core.refresh.Refresh").getMethod("onStart", Context.class).invoke(null, getContext()); }
        catch (Throwable t) { android.util.Log.w("MeridianRefresh", "not started", t); }
        return true;
    }

    /** A write to a port: PortRules decides, Core numbers it (seq per port, kept in namespace "portseq"). */
    private static Bundle port(Context ctx, SQLiteDatabase d, String method, String ns, String k, String v, String app) {
        Bundle out = new Bundle();
        String name = ns.substring(5);
        if (!"pub".equals(method) && !"send".equals(method) && !"log".equals(method) && !"take".equals(method)) {
            out.putString("err", name + " is a port: use pub, send, log or take"); return out;
        }
        String why = PortRules.check(method, name, app, v);
        if (why == null && "pub".equals(method)) why = PortRules.checkKey(name, k);
        if (why != null) { out.putString("err", why); return out; }
        boolean keyed = PortRules.keyed(name);
        if ("take".equals(method)) {
            if (k == null || k.length() == 0) d.delete("data", "ns=?", new String[] { ns });
            else d.delete("data", "ns=? AND k=?", new String[] { ns, k });
            out.putBoolean("ok", true); notifyNs(ctx, ns); return out;
        }
        long seq;
        d.beginTransaction();
        try {
            Cursor c = d.rawQuery("SELECT v FROM data WHERE ns='portseq' AND k=?", new String[] { name });
            long last = 0;
            try { if (c.moveToFirst()) last = Long.parseLong(c.getString(0)); } catch (NumberFormatException e) { last = 0; } finally { c.close(); }
            seq = last + 1;
            long t = tick();
            ContentValues sv = new ContentValues(); sv.put("ns", "portseq"); sv.put("k", name); sv.put("v", String.valueOf(seq)); sv.put("t", t);
            d.insertWithOnConflict("data", null, sv, SQLiteDatabase.CONFLICT_REPLACE);
            ContentValues cv = new ContentValues(); cv.put("ns", ns);
            cv.put("k", "pub".equals(method) ? (keyed ? k : "v") : String.format(java.util.Locale.ROOT, "%012d", seq));
            cv.put("v", PortRules.envelope(seq, System.currentTimeMillis(), app, v)); cv.put("t", t);
            d.insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            if (!"pub".equals(method)) d.execSQL("DELETE FROM data WHERE ns=? AND k NOT IN (SELECT k FROM data WHERE ns=? ORDER BY k DESC LIMIT " + KEEP + ")", new Object[] { ns, ns });
            else if (keyed) d.execSQL("DELETE FROM data WHERE ns=? AND k NOT IN (SELECT k FROM data WHERE ns=? ORDER BY t DESC LIMIT " + KEEP + ")", new Object[] { ns, ns });
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
        out.putBoolean("ok", true); out.putString("seq", String.valueOf(seq)); notifyNs(ctx, ns);
        if ("send".equals(method)) wakeFor(ctx, name, app, v);
        /* 3.0.15: an app's check-in is judged at once (Roster), so tlm.roster follows it without a manual reconnect */
        if ("pub".equals(method) && name.startsWith("tlm.app.")) {
            try { Class.forName("com.meridian.core.care.Maintenance").getMethod("roster", Context.class).invoke(null, ctx); }
            catch (Throwable e) { android.util.Log.w("MeridianRoster", "the roster after " + name + " was not built", e); }
        }
        return out;
    }

    /* 3.0.00 (Wake): work sent to an app wakes it. wake: true = Core opens the cmd port's app (it takes the message itself);
       release: true = the sender's work is done, Core may close the sender again (only when Core opened it). */
    private static void wakeFor(Context ctx, String port, String from, String v) {
        try {
            JSONObject m = new JSONObject(v);
            String to = PortRules.ownerOf(port);
            if (m.optBoolean("wake", false) && to != null && !to.equals(from))
                com.meridian.core.work.AppWake.open(ctx, to, PortRules.pkgOf(to), from, m.optString("kind", ""));
            if (m.optBoolean("release", false) && from != null && !"core".equals(from))
                com.meridian.core.work.AppWake.release(ctx, from, PortRules.pkgOf(from));
        } catch (Throwable ignored) { }
    }

    private static void notifyNs(Context c, String ns) {
        try { c.getContentResolver().notifyChange(Uri.parse("content://" + AUTHORITY + "/" + ns), null); } catch (Throwable t) { }
    }

    @Override
    public Bundle call(String method, String ns, Bundle x) {
        if (getContext().checkCallingOrSelfPermission(PERM) != PackageManager.PERMISSION_GRANTED) throw new SecurityException("FAMILY_PREFS needed");
        String pkg = null;
        try { pkg = getCallingPackage(); } catch (Throwable t) { pkg = null; }
        return handle(getContext(), method, ns, x, PortRules.appOf(pkg));
    }

    /** Every value of a namespace (Core's own code: the daily look at the learned cards). */
    public static java.util.List<String> values(Context c, String ns) {
        for (Owner o : owners()) if (o.owns(ns)) return o.store(c).values(ns);
        java.util.List<String> out = new java.util.ArrayList<String>();
        Cursor q = open(c).getWritableDatabase().rawQuery("SELECT v FROM data WHERE ns=?", new String[] { ns });
        try { while (q.moveToNext()) out.add(q.getString(0)); } finally { q.close(); }
        return out;
    }

    /** The API itself. The provider checks the family permission first; Core's own page (HubData) calls it directly, as Core. */
    public static Bundle handle(Context ctx, String method, String ns, Bundle x) { return handle(ctx, method, ns, x, "core"); }

    /** Core's own port writes (the capability probe): checked by the same rules, as app "core". */
    public static Bundle publish(Context ctx, String port, String json) { return publish(ctx, port, null, json); }
    /** key: the entry of a keyed port (a job id); null for a port with one value. The answer has "err" when the rules refused it. */
    public static Bundle publish(Context ctx, String port, String key, String json) {
        Bundle x = new Bundle(); x.putString("v", json); if (key != null) x.putString("k", key);
        return handle(ctx, "pub", "port." + port, x, "core");
    }
    /** Core's own read of a port: the data only (the value of the stored envelope), or null. key: as for publish. */
    public static String portData(Context ctx, String port, String key) {
        String env = read(ctx, "port." + port, key == null ? "v" : key);
        if (env == null) return null;
        try { Object d = new JSONObject(env).opt("data"); return d == null || d == JSONObject.NULL ? null : d.toString(); } catch (Throwable t) { return null; }
    }

    /** app: the calling family app ("chat"), from the package Android reports; null when it is not one. */
    static Bundle handle(Context ctx, String method, String ns, Bundle x, String app) {
        if (method != null) {
            for (Map.Entry<String, Door> e : doors()) if (method.startsWith(e.getKey())) return e.getValue().open(ctx, method, x, app);
        }
        /* Mind, Translator and Auralis answer directly. A station that has called extend() for the same prefix is taken above. */
        if (method != null && method.startsWith("mind.")) return com.meridian.core.mind.MindApi.handle(ctx, method, x, app);
        if (method != null && method.startsWith("lang.")) return com.meridian.core.lang.Lang.handle(ctx, method, x, app);
        if (method != null && method.startsWith("auralis.")) return com.meridian.core.auralis.Auralis.provider(ctx, method, x, app);
        if (method != null && method.matches("get|put|del|list|add|since|putif|clear")) {
            for (Owner o : owners()) if (o.owns(ns)) {
                try {
                    String kk = x == null ? null : x.getString("k"), vv = x == null ? null : x.getString("v"), tt = x == null ? null : x.getString("t");
                    return bundleOf(o.store(ctx).call(method, ns, kk, vv, tt));
                } catch (Exception ex) {
                    Bundle err = new Bundle(); err.putString("err", String.valueOf(ex.getMessage())); return err;
                }
            }
        }
        Bundle out = new Bundle();
        if (ns == null || ns.length() == 0 || ns.length() > 64) { out.putString("err", "namespace"); return out; }
        String k = x == null ? null : x.getString("k"), v = x == null ? null : x.getString("v");
        SQLiteDatabase d = open(ctx).getWritableDatabase();
        long now = System.currentTimeMillis();
        if ("portseq".equals(ns) && !"get".equals(method) && !"list".equals(method) && !"since".equals(method)) { out.putString("err", "portseq is Core's"); return out; }
        if (ns.startsWith("port.") && !"get".equals(method) && !"list".equals(method) && !"since".equals(method)) return port(ctx, d, method, ns, k, v, app);
        if ("get".equals(method)) {
            Cursor c = d.rawQuery("SELECT v FROM data WHERE ns=? AND k=?", new String[] { ns, k == null ? "" : k });
            try { if (c.moveToFirst()) out.putString("v", c.getString(0)); } finally { c.close(); }
        } else if ("put".equals(method) && k != null) {
            ContentValues cv = new ContentValues(); cv.put("ns", ns); cv.put("k", k); cv.put("v", v); cv.put("t", tick());
            d.insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE); out.putBoolean("ok", true); notifyNs(ctx, ns);
        } else if ("del".equals(method) && k != null) {
            d.delete("data", "ns=? AND k=?", new String[] { ns, k }); out.putBoolean("ok", true); notifyNs(ctx, ns);
        } else if ("list".equals(method)) {
            JSONObject o = new JSONObject();
            Cursor c = d.rawQuery("SELECT k, v FROM data WHERE ns=? ORDER BY t DESC", new String[] { ns });
            try { while (c.moveToNext()) o.put(c.getString(0), c.getString(1)); } catch (Throwable t) { } finally { c.close(); }
            out.putString("v", o.toString());
        } else if ("add".equals(method)) {
            String key = now + "-" + Integer.toHexString((int) (Math.random() * 0xffff));
            ContentValues cv = new ContentValues(); cv.put("ns", ns); cv.put("k", key); cv.put("v", v); cv.put("t", now);
            d.insert("data", null, cv);
            d.execSQL("DELETE FROM data WHERE ns=? AND k NOT IN (SELECT k FROM data WHERE ns=? ORDER BY t DESC LIMIT " + KEEP + ")", new Object[] { ns, ns });
            out.putString("k", key); notifyNs(ctx, ns);
        } else if ("since".equals(method)) {
            long st = 0; String sk = "";
            if (k != null && k.length() > 0) {
                int bar = k.indexOf('|');
                try { st = Long.parseLong(bar < 0 ? k : k.substring(0, bar)); } catch (NumberFormatException e) { st = 0; }
                sk = bar < 0 ? "" : k.substring(bar + 1);
            }
            JSONArray rows = new JSONArray(); int size = 0; boolean more = false; long lt = st; String lk = sk;
            Cursor c = d.rawQuery("SELECT k, v, t FROM data WHERE ns=? AND (t>? OR (t=? AND k>?)) ORDER BY t, k LIMIT " + (SINCE_ROWS + 1),
                new String[] { ns, String.valueOf(st), String.valueOf(st), sk });
            try {
                while (c.moveToNext()) {
                    String ck = c.getString(0), cv = c.getString(1); long ct = c.getLong(2);
                    int n = ck.length() + (cv == null ? 0 : cv.length()) + 40;
                    if (rows.length() > 0 && (size + n > SINCE_BUDGET || rows.length() >= SINCE_ROWS)) { more = true; break; }
                    JSONObject r = new JSONObject(); r.put("k", ck); r.put("v", cv == null ? JSONObject.NULL : cv); r.put("t", ct);
                    rows.put(r); size += n; lt = ct; lk = ck;
                }
            } catch (Throwable t) { } finally { c.close(); }
            JSONObject o = new JSONObject();
            try { o.put("rows", rows); o.put("next", lt + "|" + lk); o.put("more", more); } catch (Throwable t) { }
            out.putString("v", o.toString());
        } else if ("putif".equals(method) && k != null) {
            long want; try { want = Long.parseLong(x.getString("t")); } catch (Throwable e) { want = -1; }
            boolean changed = false;
            d.beginTransaction();
            try {
                Cursor c = d.rawQuery("SELECT v, t FROM data WHERE ns=? AND k=?", new String[] { ns, k });
                boolean has = false; String cur = null; long ct = 0;
                try { if (c.moveToFirst()) { has = true; cur = c.getString(0); ct = c.getLong(1); } } finally { c.close(); }
                if ((has ? ct : 0) != want) {
                    out.putBoolean("conflict", true); if (has) out.putString("v", cur); out.putString("t", String.valueOf(has ? ct : 0));
                } else {
                    long t = tick();
                    ContentValues cv = new ContentValues(); cv.put("ns", ns); cv.put("k", k); cv.put("v", v); cv.put("t", t);
                    d.insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
                    out.putBoolean("ok", true); out.putString("t", String.valueOf(t)); changed = true;
                }
                d.setTransactionSuccessful();
            } finally { d.endTransaction(); }
            if (changed) notifyNs(ctx, ns);
        } else if ("clear".equals(method)) {
            d.delete("data", "ns=?", new String[] { ns }); out.putBoolean("ok", true); notifyNs(ctx, ns);
        } else out.putString("err", "method");
        return out;
    }

    /* call() is the API; the cursor methods are not used */
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
