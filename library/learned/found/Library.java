// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Library.java, whole file (lines 1-272)
package com.meridian.core.mind;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.List;

/**
 * 3.0.00: one library. Until 2.6.58 the suite's knowledge lived in three places in Core: the fix library (LibStore,
 * family-library.db), the learned cards (namespace learned.c in family-data.db) and the Mind. Now all of it lives in the Mind's
 * database, and one mirror shows all of it to every app.
 *
 * Nothing the apps call changes: lib.* still goes to LibStore (its rules in LibCards are unchanged; only its storage moved
 * here), and the learned.c rows still answer get / put / del / list / since / putif / add / clear with the same row times, so
 * an app's sync cursor keeps working across the move. The learned cards are also indexed for the Mind's search.
 *
 * The move (migrate) runs once, the first time 3.0.00 Core opens the Mind. The old files are only read, never changed or
 * deleted: they stay as a backup until the owner lets the Caretaker remove them.
 */
public final class Library {
    private Library() { }

    static final String[] OWNED = { "learned.c" };
    static final int KEEP = 100;

    public static boolean owns(String ns) { for (String o : OWNED) if (o.equals(ns)) return true; return false; }

    /* ---------------------------------------------------------------- the move (once) */

    static void migrate(Context app) throws Exception {
        if (!Mind.run("SELECT v FROM meta WHERE k='migrated.v1'", null, "v").isEmpty()) return;
        int fixes = 0, learned = 0;
        File lib = app.getDatabasePath("family-library.db");
        if (lib.exists()) {
            SQLiteDatabase old = SQLiteDatabase.openDatabase(lib.getPath(), null, SQLiteDatabase.OPEN_READONLY);
            try {
                Cursor q;
                try {
                    q = old.rawQuery("SELECT c.id, c.dkey, c.lang, c.source, c.json, c.count, c.at, c.kind, c.ckey, f.sig, f.etext, f.file, f.code"
                        + " FROM cards c LEFT JOIN cards_fts f ON f.docid = c.n", null);
                } catch (Throwable v1) {   /* a library from before 2.6.31 has no kind or ckey: every card is a fix, its ckey is its dkey */
                    q = old.rawQuery("SELECT c.id, c.dkey, c.lang, c.source, c.json, c.count, c.at, 'fix', c.dkey, f.sig, f.etext, f.file, f.code"
                        + " FROM cards c LEFT JOIN cards_fts f ON f.docid = c.n", null);
                }
                Mind.exec("BEGIN IMMEDIATE");
                try {
                    while (q.moveToNext()) {
                        Mind.run("INSERT OR IGNORE INTO lib_cards (id, dkey, lang, source, json, count, at, kind, ckey) VALUES (?,?,?,?,?,?,?,?,?)",
                            new Object[] { q.getString(0), q.getString(1), q.getString(2), q.getString(3), q.getString(4), q.getLong(5), q.getLong(6), q.getString(7), q.getString(8) });
                        List<JSONObject> n = Mind.run("SELECT n FROM lib_cards WHERE id=?", new Object[] { q.getString(0) }, "%n");
                        if (!n.isEmpty()) {
                            Mind.run("INSERT OR REPLACE INTO lib_fts (rowid, sig, etext, file, code) VALUES (?,?,?,?,?)",
                                new Object[] { n.get(0).getLong("n"), s(q, 9), s(q, 10), s(q, 11), s(q, 12) });
                            fixes++;
                        }
                    }
                    Mind.exec("COMMIT");
                } catch (Throwable e) { Mind.exec("ROLLBACK"); throw e; }
                finally { q.close(); }
            } finally { old.close(); }
        }
        File fam = app.getDatabasePath("family-data.db");
        if (fam.exists()) {
            SQLiteDatabase old = SQLiteDatabase.openDatabase(fam.getPath(), null, SQLiteDatabase.OPEN_READONLY);
            try {
                Cursor q = old.rawQuery("SELECT ns, k, v, t FROM data WHERE ns IN ('learned.c')", null);
                Mind.exec("BEGIN IMMEDIATE");
                try {
                    while (q.moveToNext()) {
                        Mind.run("INSERT OR IGNORE INTO kv (ns, k, v, t) VALUES (?,?,?,?)", new Object[] { q.getString(0), q.getString(1), q.getString(2), q.getLong(3) });
                        index(q.getString(0), q.getString(1), q.getString(2));
                        learned++;
                    }
                    Mind.exec("COMMIT");
                } catch (Throwable e) { Mind.exec("ROLLBACK"); throw e; }
                finally { q.close(); }
            } finally { old.close(); }
        }
        Mind.run("INSERT OR REPLACE INTO meta (k, v) VALUES ('migrated.v1', ?)", new Object[] { String.valueOf(System.currentTimeMillis()) });
        Mind.ledger("library.move", "core", "one library", "moved", fixes + " library cards and " + learned + " learned cards into the Mind; old files kept as a backup");
    }

    private static String s(Cursor q, int i) { return q.isNull(i) ? "" : q.getString(i); }

    /** When the one library was made (0 = not yet). */
    static long movedAt(Context c) {
        try { List<JSONObject> r = Mind.sql(c, "SELECT v FROM meta WHERE k='migrated.v1'", null, "v"); return r.isEmpty() ? 0 : Long.parseLong(r.get(0).getString("v")); }
        catch (Throwable t) { return 0; }
    }

    /** The backup is still there: the old library file, or learned rows in family-data.db. */
    static boolean backupLeft(Context c) {
        if (c.getDatabasePath("family-library.db").exists()) return true;
        File fam = c.getDatabasePath("family-data.db");
        if (!fam.exists()) return false;
        SQLiteDatabase d = null;
        try { d = SQLiteDatabase.openDatabase(fam.getPath(), null, SQLiteDatabase.OPEN_READONLY); Cursor q = d.rawQuery("SELECT 1 FROM data WHERE ns='learned.c' LIMIT 1", null); try { return q.moveToFirst(); } finally { q.close(); } }
        catch (Throwable t) { return false; } finally { if (d != null) d.close(); }
    }

    /** The owner allowed it (Caretaker, files asked first): the old library file and the learned rows family-data no longer reads. */
    static String removeBackup(Context c) throws Exception {
        int files = 0;
        for (String n : new String[] { "family-library.db", "family-library.db-wal", "family-library.db-shm", "family-library.db-journal" })
            if (c.getDatabasePath(n).delete()) files++;
        File fam = c.getDatabasePath("family-data.db");
        int rows = 0;
        if (fam.exists()) {
            SQLiteDatabase d = SQLiteDatabase.openDatabase(fam.getPath(), null, 0);
            try { d.execSQL("DELETE FROM data WHERE ns='learned.c'"); rows = 1; } finally { d.close(); }
        }
        synchronized (Mind.class) { Mind.db(c); Mind.ledger("library.backup", "core", "old library files", "removed", files + " files" + (rows > 0 ? " and the old learned rows" : "")); }
        return files + " old files removed";
    }

    /* ---------------------------------------------------------------- the owned namespaces (learned.c) */

    /**
     * The same answers as FamilyDataProvider for a plain namespace: get, put, del, list, add, since, putif, clear. Row times come
     * from FamilyDataProvider.tick() (one clock for the whole of Core), so "since" cursors stay valid.
     */
    /**
     * Core final promotion gate. 3.0.15: every learned card, from any app, first passes the secret scan (Secrets, the same
     * rules as meridian-secrets.js): a card that carries a secret is refused and the refusal is a ledger record (the kinds
     * only, never the value), so a secret never reaches the shared knowledge, the mirror or the models. The apps mask before
     * they save (meridian-learn.js); this is the second line for a copy that did not. Then, as before, NullCloud research
     * cards pass the corroboration gate; other learning stays compatible.
     */
    private static boolean gateLearn(Context ctx, String value, Bundle out) {
        if (value == null) return true;
        try {
            JSONObject card = new JSONObject(value);
            java.util.List<String> found = Secrets.scanValues(card);
            if (!found.isEmpty()) {
                CoreLearnGate.ledger(ctx, "core", card.optString("title", "learned card"),
                    new CoreLearnGate.Decision(false, "secret in the card (" + String.join(", ", found) + ")", 0));
                out.putString("err", "Core Learn Gate: the card holds a secret (" + String.join(", ", found) + "); mask it first");
                return false;
            }
            String from = card.optString("from", "");
            if (!"nullcloud:learn".equals(from) && !"nullcloud:read".equals(from) && !card.has("qa")) return true;
            CoreLearnGate.Decision d = CoreLearnGate.check(value);
            CoreLearnGate.ledger(ctx, "core", card.optString("title", "NullCloud candidate"), d);
            if (!d.allow) { out.putString("err", "Core Learn Gate: " + d.reason + " (independent domains: " + d.independentDomains + ")"); return false; }
            return true;
        } catch (Throwable e) {
            out.putString("err", "Core Learn Gate refused malformed candidate");
            return false;
        }
    }

    public static Bundle kv(Context ctx, String method, String ns, Bundle x) {
        Bundle out = new Bundle();
        String k = x == null ? null : x.getString("k"), v = x == null ? null : x.getString("v");
        boolean changed = false;
        try {
            synchronized (Mind.class) {
                Mind.db(ctx);
                if ("get".equals(method)) {
                    List<JSONObject> r = Mind.run("SELECT v FROM kv WHERE ns=? AND k=?", new Object[] { ns, k == null ? "" : k }, "v");
                    if (!r.isEmpty() && !r.get(0).isNull("v")) out.putString("v", r.get(0).getString("v"));
                } else if ("put".equals(method) && k != null) {
                    if ("learned.c".equals(ns) && !gateLearn(ctx, v, out)) return out;
                    Mind.run("INSERT OR REPLACE INTO kv (ns, k, v, t) VALUES (?,?,?,?)", new Object[] { ns, k, v, com.meridian.core.data.FamilyDataProvider.tick() });
                    index(ns, k, v); out.putBoolean("ok", true); changed = true;
                } else if ("del".equals(method) && k != null) {
                    Mind.run("DELETE FROM kv WHERE ns=? AND k=?", new Object[] { ns, k });
                    unindex(ns, k); out.putBoolean("ok", true); changed = true;
                } else if ("list".equals(method)) {
                    JSONObject o = new JSONObject();
                    for (JSONObject r : Mind.run("SELECT k, v FROM kv WHERE ns=? ORDER BY t DESC", new Object[] { ns }, "k", "v")) o.put(r.getString("k"), r.isNull("v") ? JSONObject.NULL : r.getString("v"));
                    out.putString("v", o.toString());
                } else if ("add".equals(method)) {
                    if ("learned.c".equals(ns) && !gateLearn(ctx, v, out)) return out;
                    long t = com.meridian.core.data.FamilyDataProvider.tick();
                    String key = t + "-" + Integer.toHexString((int) (Math.random() * 0xffff));
                    Mind.run("INSERT INTO kv (ns, k, v, t) VALUES (?,?,?,?)", new Object[] { ns, key, v, t });
                    Mind.run("DELETE FROM kv WHERE ns=? AND k NOT IN (SELECT k FROM kv WHERE ns=? ORDER BY t DESC LIMIT " + KEEP + ")", new Object[] { ns, ns });
                    out.putString("k", key); changed = true;
                } else if ("since".equals(method)) {
                    out.putString("v", since(ns, k));
                } else if ("putif".equals(method) && k != null) {
                    long want; try { want = Long.parseLong(x.getString("t")); } catch (Throwable e) { want = -1; }
                    List<JSONObject> r = Mind.run("SELECT v, t FROM kv WHERE ns=? AND k=?", new Object[] { ns, k }, "v", "%t");
                    long ct = r.isEmpty() ? 0 : r.get(0).getLong("t");
                    if (ct != want) {
                        out.putBoolean("conflict", true);
                        if (!r.isEmpty() && !r.get(0).isNull("v")) out.putString("v", r.get(0).getString("v"));
                        out.putString("t", String.valueOf(ct));
                    } else {
                        if ("learned.c".equals(ns) && !gateLearn(ctx, v, out)) return out;
                        long t = com.meridian.core.data.FamilyDataProvider.tick();
                        Mind.run("INSERT OR REPLACE INTO kv (ns, k, v, t) VALUES (?,?,?,?)", new Object[] { ns, k, v, t });
                        index(ns, k, v); out.putBoolean("ok", true); out.putString("t", String.valueOf(t)); changed = true;
                    }
                } else if ("clear".equals(method)) {
                    for (JSONObject r : Mind.run("SELECT k FROM kv WHERE ns=?", new Object[] { ns }, "k")) unindex(ns, r.getString("k"));
                    Mind.run("DELETE FROM kv WHERE ns=?", new Object[] { ns });
                    out.putBoolean("ok", true); changed = true;
                } else out.putString("err", "method");
            }
        } catch (Throwable e) { out.putString("err", String.valueOf(e.getMessage())); }
        if (changed) {
            try { ctx.getContentResolver().notifyChange(Uri.parse("content://com.meridian.core.data/" + ns), null); } catch (Throwable t) { }
            Mind.queueMirror();
        }
        return out;
    }

    /** Rows written after the cursor ("t|key"), oldest first: {rows, next, more}, under the same size budget as before. */
    private static String since(String ns, String k) throws Exception {
        long st = 0; String sk = "";
        if (k != null && k.length() > 0) {
            int bar = k.indexOf('|');
            try { st = Long.parseLong(bar < 0 ? k : k.substring(0, bar)); } catch (NumberFormatException e) { st = 0; }
            sk = bar < 0 ? "" : k.substring(bar + 1);
        }
        JSONArray rows = new JSONArray(); int size = 0; boolean more = false; long lt = st; String lk = sk;
        for (JSONObject r : Mind.run("SELECT k, v, t FROM kv WHERE ns=? AND (t>? OR (t=? AND k>?)) ORDER BY t, k LIMIT 501",
                new Object[] { ns, st, st, sk }, "k", "v", "%t")) {
            String cv = r.isNull("v") ? null : r.getString("v");
            int n = r.getString("k").length() + (cv == null ? 0 : cv.length()) + 40;
            if (rows.length() > 0 && (size + n > 200000 || rows.length() >= 500)) { more = true; break; }
            rows.put(new JSONObject().put("k", r.getString("k")).put("v", cv == null ? JSONObject.NULL : cv).put("t", r.getLong("t")));
            size += n; lt = r.getLong("t"); lk = r.getString("k");
        }
        return new JSONObject().put("rows", rows).put("next", lt + "|" + lk).put("more", more).toString();
    }

    /** Every value of an owned namespace (Core's own code, e.g. the daily look at the learned cards). */
    public static java.util.List<String> values(Context ctx, String ns) {
        java.util.List<String> out = new java.util.ArrayList<>();
        try { for (JSONObject r : Mind.sql(ctx, "SELECT v FROM kv WHERE ns=?", new Object[] { ns }, "v")) if (!r.isNull("v")) out.add(r.getString("v")); } catch (Throwable t) { }
        return out;
    }

    /** A learned card is searchable in the Mind: its title, what it is for and its method; a deleted card leaves the index. */
    static void index(String ns, String k, String v) throws Exception {
        if (!"learned.c".equals(ns)) return;
        unindex(ns, k);
        if (v == null) return;
        JSONObject c;
        try { c = new JSONObject(v); } catch (Throwable e) { return; }
        if (c.optBoolean("deleted", false)) return;
        String title = c.optString("title", ""), body = (c.optString("intent", "") + "\n" + c.optString("method", "")).trim();
        if (title.isEmpty() && body.isEmpty()) return;
        Mind.run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { title, body, "learned:" + k, "learned" });
    }

    static void unindex(String ns, String k) throws Exception {
        if ("learned.c".equals(ns)) Mind.run("DELETE FROM text_fts WHERE doc=?", new Object[] { "learned:" + k });
    }

    /** LibCards' terms as an FTS5 query: each word as a prefix, any of them (the same matching the fix library always used). */
    static String ftsMatch(List<String> toks) {
        StringBuilder b = new StringBuilder(); int n = 0;
        for (String t : toks) {
            if (t.length() < 2 || !t.matches("[\\p{L}\\p{N}]+") || n >= 24) continue;
            if (b.length() > 0) b.append(" OR ");
            b.append('"').append(t).append("\"*"); n++;
        }
        return b.toString();
    }
}
