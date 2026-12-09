package com.meridian.core.mind;

import android.content.Context;

import androidx.sqlite.SQLiteConnection;
import androidx.sqlite.SQLiteStatement;
import androidx.sqlite.driver.bundled.BundledSQLiteDriver;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.db.Db;

/**
 * Core's Mind database on the phone: meridian-mind.db on androidx's bundled SQLite (it has FTS5; Android's own SQLite has
 * not), one connection for every store in it (the Mind, the fix library, the episodes, the ledger, the proofs), used under
 * one lock. Values come back as Long, Double, String or null. The old Core Mind.db/run.
 */
public final class AndroidDb implements Db {
    private static AndroidDb one;
    private final SQLiteConnection c;

    private AndroidDb(SQLiteConnection c) { this.c = c; }

    /** the one connection; every store's schema() runs on it once */
    public static synchronized AndroidDb get(Context ctx) {
        if (one == null) {
            SQLiteConnection c = new BundledSQLiteDriver().open(ctx.getApplicationContext().getDatabasePath("meridian-mind.db").getAbsolutePath());
            one = new AndroidDb(c);
            one.exec("PRAGMA journal_mode=WAL");
        }
        return one;
    }

    /** the lock every store's statements run under */
    public static final Object LOCK = new Object();

    private SQLiteStatement bind(String sql, Object[] args) {
        SQLiteStatement s = c.prepare(sql);
        for (int i = 0; args != null && i < args.length; i++) {
            Object a = args[i];
            if (a == null) s.bindNull(i + 1);
            else if (a instanceof Long || a instanceof Integer) s.bindLong(i + 1, ((Number) a).longValue());
            else if (a instanceof Double || a instanceof Float) s.bindDouble(i + 1, ((Number) a).doubleValue());
            else if (a instanceof Boolean) s.bindLong(i + 1, (Boolean) a ? 1 : 0);
            else s.bindText(i + 1, a.toString());
        }
        return s;
    }

    @Override public void exec(String sql, Object... args) {
        synchronized (LOCK) { SQLiteStatement s = bind(sql, args); try { while (s.step()) { } } finally { s.close(); } }
    }

    @Override public List<Map<String, Object>> rows(String sql, Object... args) {
        synchronized (LOCK) {
            SQLiteStatement s = bind(sql, args);
            try {
                List<Map<String, Object>> out = new ArrayList<>();
                while (s.step()) {
                    Map<String, Object> r = new LinkedHashMap<>();
                    int n = s.getColumnCount();
                    for (int i = 0; i < n; i++) {
                        String k = s.getColumnName(i);
                        if (s.isNull(i)) { r.put(k, null); continue; }
                        switch (s.getColumnType(i)) {
                            case 1: r.put(k, s.getLong(i)); break;      /* SQLITE_INTEGER */
                            case 2: r.put(k, s.getDouble(i)); break;    /* SQLITE_FLOAT */
                            default: r.put(k, s.getText(i));
                        }
                    }
                    out.add(r);
                }
                return out;
            } finally { s.close(); }
        }
    }

    /** statements that belong together: all of them or none */
    @Override public <T> T tx(java.util.concurrent.Callable<T> work) throws Exception {
        synchronized (LOCK) {
            exec("BEGIN IMMEDIATE");
            try { T r = work.call(); exec("COMMIT"); return r; }
            catch (Exception e) { try { exec("ROLLBACK"); } catch (Throwable ignored) { } throw e; }
        }
    }
}
