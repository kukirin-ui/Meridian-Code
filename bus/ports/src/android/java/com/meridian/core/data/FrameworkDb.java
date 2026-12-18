package com.meridian.core.data;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

import meridian.kernel.db.Db;

/** kernel/db's Db on the framework's SQLite (Core's port database, family-data.db; the Journal, core/journal). */
public final class FrameworkDb implements Db {
    private final SQLiteDatabase d;
    public FrameworkDb(SQLiteDatabase d) { this.d = d; }

    @Override public void exec(String sql, Object... args) { if (args.length == 0) d.execSQL(sql); else d.execSQL(sql, args); }

    @Override public List<Map<String, Object>> rows(String sql, Object... args) {
        String[] a = new String[args.length];
        for (int i = 0; i < args.length; i++) { if (args[i] == null) throw new IllegalArgumentException("a query argument is null"); a[i] = String.valueOf(args[i]); }
        List<Map<String, Object>> out = new ArrayList<>();
        Cursor c = d.rawQuery(sql, a);
        try {
            while (c.moveToNext()) {
                Map<String, Object> r = new LinkedHashMap<>();
                for (int i = 0; i < c.getColumnCount(); i++) {
                    int ty = c.getType(i);
                    r.put(c.getColumnName(i), ty == Cursor.FIELD_TYPE_NULL ? null : ty == Cursor.FIELD_TYPE_INTEGER ? (Object) c.getLong(i) : ty == Cursor.FIELD_TYPE_FLOAT ? (Object) c.getDouble(i) : c.getString(i));
                }
                out.add(r);
            }
        } finally { c.close(); }
        return out;
    }

    @Override public <T> T tx(Callable<T> work) throws Exception {
        d.beginTransaction();
        try { T t = work.call(); d.setTransactionSuccessful(); return t; } finally { d.endTransaction(); }
    }
}
