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

import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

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
 *                                      first: {rows:[{k,v,t}], next, more}. One answer stays under SINCE_BUDGET serialized UTF-8 bytes (Android's
 *                                      Binder limit is about 1 MB a call); "more" means call again with "next".
 *   putif {k, v, t}  -> {ok, t} | {conflict, v, t}   2026-11-16: write only when the row's time is still t ("0": the row must not
 *                                      exist), so two apps never overwrite each other's change unseen; on a conflict the current
 *                                      row comes back to be merged.
 * Row times only grow (tick()), so "since" never misses a row written in the same millisecond.
 * Each change notifies content://com.meridian.core.data/<namespace>, so an open app sees it at once (no polling).
 * Ports (suite plan, Phase B): namespaces "port.<name>" are the family's typed ports, declared in bus/ports/conf/ports.json and checked
 * by PortRules before every write. Plain put/del/putif/add/clear on them is refused; they take:
 *   pub  {v}  -> {ok, seq} | {err}   tlm and prm ports, the owner only: replaces the value
 *   pub  {k,v} -> {ok, seq} | {err}  keyed ports (one entry per job id), the owner only: replaces entry k; newest 100 kept
 *   send {v}  -> {ok, seq} | {err}   cmd ports, any family app: one more entry (newest 100 kept)
 *   log  {v}  -> {ok, seq} | {err}   evr ports, any family app: one more entry (newest 100 kept)
 *   take {k}  -> {ok} | {err}        cmd ports, the owner only: removes entry k after reading it ("" or none: all of them)
 * The stored value is {seq, at, from, data}; seq only grows per port, "from" is the app Android says is calling.
 * Namespaces in use: brain (Chat's current model), learned (learned cards), commands (each app's published commands),
 * inbox.<app> (results and notes for that app).
 * Methods with a registered prefix ("mind.", "lib.", "lang.", ...) go to the part of Core that registered it (extend), with
 * the caller Android reported, before any namespace rule; namespaces a part owns (the Mind's learned cards) likewise (own).
 * This class knows none of them: Core's Application registers them in attachBaseContext, which runs before any provider.
 * Moved from Clean-Meridian's Core; its direct calls into the Mind, Library, Lang, Auralis, Wake and the Roster became
 * these registrations (bus/ports does not depend on them).
 */
public class FamilyDataProvider extends ContentProvider {
    /** a part of Core that answers a family of methods ("mind.put", "lib.search"): the caller is the app Android reported */
    public interface Extension { Bundle handle(Context ctx, String method, Bundle x, String app); }
    /** a part of Core that keeps some namespaces in its own database: the same Namespace answers, on its own rows */
    public interface Owner { boolean owns(String ns); meridian.bus.ports.Namespace store(Context ctx); }
    /** what Core does around the ports: at its process start, after a cmd was sent (wake the app it is for), after a publish */
    public interface Events {
        void started(Context ctx);
        void sent(Context ctx, String port, String from, String json);
        void published(Context ctx, String port, String app);
    }
    private static final Map<String, Extension> EXT = new LinkedHashMap<String, Extension>();
    private static Owner owner;
    private static Events events;
    public static synchronized void extend(String prefix, Extension e) { EXT.put(prefix, e); }
    public static synchronized void own(Owner o) { owner = o; }
    public static synchronized void on(Events e) { events = e; }

    public static final String AUTHORITY = "com.meridian.core.data";
    private static final String PERM = "com.meridian.permission.FAMILY_PREFS";
    private static final int KEEP = meridian.bus.ports.Namespace.KEEP;
    private static final java.util.concurrent.atomic.AtomicLong LAST_TICK = new java.util.concurrent.atomic.AtomicLong();

    /**
     * A row time that is never smaller than the one before it (the clock can stand still within a millisecond or step back).
     * Lock-free on purpose: port() asks for it inside a database transaction, and a lock shared with plain() (which waits
     * for the database) deadlocked Core at start on 2026-12-14 (main: a transaction, then this lock; meridian-crash: this
     * lock, then the database), and Android ended Core as not responding.
     */
    public static long tick() {
        while (true) {
            long last = LAST_TICK.get(), t = Math.max(System.currentTimeMillis(), last + 1);
            if (LAST_TICK.compareAndSet(last, t)) return t;
        }
    }
    private Db db;
    private static Db shared;
    private static meridian.bus.ports.Namespace plain;

    /** the plain namespaces of the port database (every namespace no Owner keeps and that is not a port) */
    private static final Object PLAIN = new Object();   /* its own lock: the class lock is never held while the database is waited for */

    static meridian.bus.ports.Namespace plain(Context c) {
        synchronized (PLAIN) {
            if (plain == null) plain = new meridian.bus.ports.Namespace(new FrameworkDb(open(c).getWritableDatabase()), "data", FamilyDataProvider::tick, null, null);
            return plain;
        }
    }

    /** One database for the provider and Core's own code (WorkService writes job progress here). */
    static synchronized Db open(Context c) { if (shared == null) shared = new Db(c.getApplicationContext()); return shared; }

    /** Core's own writes (no permission check: same app). */
    public static void write(Context c, String ns, String k, String v) {
        ContentValues cv = new ContentValues(); cv.put("ns", ns); cv.put("k", k); cv.put("v", v); cv.put("t", tick());
        open(c).getWritableDatabase().insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
        try { c.getContentResolver().notifyChange(Uri.parse("content://" + AUTHORITY + "/" + ns), null); } catch (Throwable t) { android.util.Log.w("bus.ports", "listeners were not told the data changed", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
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
        /* Core's process started (any app or Core itself touched it): Core's start work (the release's knowledge, Health) */
        Events e = events;
        if (e != null) try { e.started(getContext()); } catch (Throwable t) { android.util.Log.w("MeridianPorts", "start work failed", t); }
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
            out.putBoolean("ok", true); notifyNs(ctx, ns); if (name.startsWith(PortRules.ASK_PORT)) AskLine.ring(); return out;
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
        if (name.startsWith(PortRules.ASK_PORT)) { AskLine.ring(); return out; }   /* an ask wakes no app */
        Events e = events;
        if (e != null) {
            try { if ("send".equals(method)) e.sent(ctx, name, app, v); else if ("pub".equals(method)) e.published(ctx, name, app); }
            catch (RuntimeException er) { android.util.Log.w("MeridianPorts", "after " + method + " " + name, er); }
        }
        return out;
    }

    /** Android holds a change notice back for 10 s when the app it is for is not on screen (ContentService
     *  BACKGROUND_OBSERVER_DELAY); this flag, its own since Android 11, asks for none. An older Android takes no notice of it.
     *  https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/content/ContentResolver.java */
    private static final int NOTIFY_NO_DELAY = 1 << 15;
    /** the ports somebody waits on: a job's record, an order to an app, Self-Test's answers */
    private static boolean waitedOn(String ns) { return ns.startsWith("port.tlm.work.") || ns.startsWith("port.cmd.") || ns.equals("port.evr.qa"); }

    private static void notifyNs(Context c, String ns) {
        try { c.getContentResolver().notifyChange(Uri.parse("content://" + AUTHORITY + "/" + ns), null, waitedOn(ns) ? NOTIFY_NO_DELAY : 0); }
        catch (RuntimeException t) { android.util.Log.w("bus.ports", "listeners were not told the data changed", t); }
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
        Owner o = owner;
        return (o != null && o.owns(ns) ? o.store(c) : plain(c)).values(ns);
    }

    /** Every entry of a namespace, by its key (Core's own code). */
    public static java.util.Map<String, String> entries(Context c, String ns) {
        Owner o = owner;
        return (o != null && o.owns(ns) ? o.store(c) : plain(c)).entries(ns);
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

    /** Core's own page reads or writes a shared value, as Core */
    public static Bundle own(Context ctx, String method, String ns, Bundle x) { return handle(ctx, method, ns, x, "core"); }

    /** app: the calling family app ("chat"), from the package Android reports; null when it is not one. */
    static Bundle handle(Context ctx, String method, String ns, Bundle x, String app) {
        if (method != null) {
            Extension hit = null;
            synchronized (FamilyDataProvider.class) { for (Map.Entry<String, Extension> e : EXT.entrySet()) if (method.startsWith(e.getKey())) { hit = e.getValue(); break; } }
            if (hit != null) return hit.handle(ctx, method, x, app);
        }
        if (ns != null && ns.length() > 0 && ns.length() <= 64) {
            if ("portseq".equals(ns) && !"get".equals(method) && !"list".equals(method) && !"since".equals(method)) { Bundle out = new Bundle(); out.putString("err", "portseq is Core's"); return out; }
            if (ns.startsWith("port.") && !"get".equals(method) && !"list".equals(method) && !"since".equals(method))
                return port(ctx, open(ctx).getWritableDatabase(), method, ns, x == null ? null : x.getString("k"), x == null ? null : x.getString("v"), app);
        }
        Owner own = owner;
        meridian.bus.ports.Namespace store = own != null && own.owns(ns) ? own.store(ctx) : plain(ctx);
        Bundle out = new Bundle();
        try {
            java.util.Map<String, Object> a = store.call(method, ns, x == null ? null : x.getString("k"), x == null ? null : x.getString("v"), x == null ? null : x.getString("t"));
            for (java.util.Map.Entry<String, Object> e : a.entrySet()) {
                if ("changed".equals(e.getKey())) continue;
                if (e.getValue() instanceof Boolean) out.putBoolean(e.getKey(), (Boolean) e.getValue()); else out.putString(e.getKey(), String.valueOf(e.getValue()));
            }
            if (Boolean.TRUE.equals(a.get("changed"))) notifyNs(ctx, ns);
        } catch (Exception e) { out.putString("err", String.valueOf(e.getMessage())); }
        return out;
    }

    /* call() is the API; the cursor methods are not used */
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
