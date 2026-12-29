package com.meridian.core.ledger;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.meridian.core.data.FrameworkDb;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import meridian.core.ledger.Journal;

/**
 * The Journal in Core: its own database (meridian-journal.db), written on one thread so a caller never waits for the
 * disk. Every line carries this Core's versionCode and versionName, so the Flight recorder can show this build's
 * failures apart from earlier ones.
 */
public final class CoreJournal {
    private CoreJournal() { }

    private static volatile Journal journal;
    private static final ExecutorService LANE = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "meridian-journal"); t.setDaemon(true); return t; });

    static Journal journal(Context c) {
        Journal j = journal;
        if (j != null) return j;
        synchronized (CoreJournal.class) {
            if (journal == null) {
                Context a = c.getApplicationContext();
                SQLiteDatabase d = new SQLiteOpenHelper(a, "meridian-journal.db", null, 1) {
                    @Override public void onCreate(SQLiteDatabase db) { }
                    @Override public void onUpgrade(SQLiteDatabase db, int o, int n) { }
                }.getWritableDatabase();
                journal = new Journal(new FrameworkDb(d), build(a));
            }
            return journal;
        }
    }

    static String build(Context c) {
        try { PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0); return p.getLongVersionCode() + " " + (p.versionName == null ? "" : p.versionName); }
        catch (Exception e) { return "unknown"; }
    }

    /** write one line, off the caller's thread */
    public static void write(Context c, final String kind, final String subject, final String from, final String to, final String words, final String detail) {
        final Context a = c.getApplicationContext();
        final long now = System.currentTimeMillis();
        LANE.execute(() -> {
            try { journal(a).write(now, kind, subject, from, to, words, detail); }
            catch (Throwable e) { android.util.Log.w("core.journal", "a line was not written", e); }
        });
    }

    /**
     * Every app's pages read the Journal through Core's provider (journal.find, the same answer as Core's own page), so
     * the Deck's Flight recorder shows what happened on the phone: the Board's changes, restarts, refusals, trends. Read
     * only, and only on this phone: nothing here sends a line anywhere.
     */
    public static void install(Context app) {
        final Context a = app.getApplicationContext();
        com.meridian.core.data.FamilyDataProvider.extend("journal.", (ctx, method, x, caller) -> {
            android.os.Bundle out = new android.os.Bundle();
            String v;
            try {
                if (!"journal.find".equals(method)) v = "{\"ok\":false,\"why\":\"unknown method " + method + "\"}";
                else {
                    org.json.JSONObject q = new org.json.JSONObject(x == null || x.getString("v") == null ? "{}" : x.getString("v"));
                    v = meridian.kernel.json.Json.json(find(a, q.optString("kind", ""), q.optBoolean("thisBuild", false), q.optString("text", ""), Math.min(500, q.optInt("limit", 200))));
                }
            } catch (Throwable t) { v = "{\"ok\":false,\"why\":\"the Journal could not be read\"}"; }
            out.putString("v", v);
            return out;
        });
    }

    /** the newest lines themselves, for Core's own parts. Not on the main thread. */
    public static List<Journal.Entry> lines(Context c, int limit) { return journal(c).find(null, false, null, limit); }

    /** the page's journal.find: { kind, thisBuild, text, limit } -> { ok, build, lines, counts }. Not on the main thread. */
    public static Map<String, Object> find(Context c, String kind, boolean thisBuild, String text, int limit) {
        Journal j = journal(c);
        List<Object> lines = new ArrayList<>();
        for (Journal.Entry e : j.find(kind, thisBuild, text, limit <= 0 ? 200 : limit)) lines.add(e.toMap());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true); m.put("build", j.build()); m.put("lines", lines); m.put("counts", j.counts());
        return m;
    }
}
