package meridian.reach;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * The phone's copy of Reach's database. WAL is turned on through the framework, not with execSQL,
 * because a PRAGMA that returns a row throws on older Android and leaves the framework in rollback mode.
 */
public final class AndroidDb implements Db {
    private final SQLiteDatabase writer;

    public AndroidDb(Context ctx) {
        File file = ctx.getApplicationContext().getDatabasePath("reach.db");
        File dir = file.getParentFile();
        if (dir != null && !dir.exists() && !dir.mkdirs()) throw new IllegalStateException("Reach could not create its database folder.");
        SQLiteDatabase opened = null;
        try {
            opened = open(file);
            read(opened, "PRAGMA foreign_keys=ON");
            read(opened, "PRAGMA busy_timeout=5000");
            String mode = one(opened, "PRAGMA journal_mode");
            if (mode == null || !"wal".equalsIgnoreCase(mode)) throw new IllegalStateException("The database did not open in WAL mode.");
            writer = opened;
        } catch (RuntimeException e) {
            if (opened != null) opened.close();
            throw e;
        }
    }

    private static SQLiteDatabase open(File file) {
        if (Build.VERSION.SDK_INT >= 35) {
            SQLiteDatabase.OpenParams params = new SQLiteDatabase.OpenParams.Builder()
                .addOpenFlags(SQLiteDatabase.CREATE_IF_NECESSARY)
                .setJournalMode("WAL")
                .setSynchronousMode("NORMAL")
                .build();
            return SQLiteDatabase.openDatabase(file, params);
        }
        int flags = SQLiteDatabase.CREATE_IF_NECESSARY | SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING;
        SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, flags);
        if (!db.enableWriteAheadLogging()) {
            db.close();
            throw new IllegalStateException("This Android did not turn on WAL.");
        }
        return db;
    }

    private static void read(SQLiteDatabase db, String sql) {
        Cursor c = db.rawQuery(sql, null);
        try { if (c.moveToFirst()) c.getString(0); }
        finally { c.close(); }
    }

    private static String one(SQLiteDatabase db, String sql) {
        Cursor c = db.rawQuery(sql, null);
        try { return c.moveToFirst() ? c.getString(0) : null; }
        finally { c.close(); }
    }

    @Override public void exec(String sql, Object... args) {
        if (args == null || args.length == 0) writer.execSQL(sql);
        else writer.execSQL(sql, args);
    }

    @Override public List<Object[]> query(String sql, Object... args) {
        String[] bound = new String[args == null ? 0 : args.length];
        for (int i = 0; i < bound.length; i++) bound[i] = args[i] == null ? null : String.valueOf(args[i]);
        Cursor c = writer.rawQuery(sql, bound);
        try {
            int n = c.getColumnCount();
            List<Object[]> out = new ArrayList<Object[]>();
            while (c.moveToNext()) {
                Object[] row = new Object[n];
                for (int i = 0; i < n; i++) row[i] = cell(c, i);
                out.add(row);
            }
            return out;
        } finally { c.close(); }
    }

    private static Object cell(Cursor c, int i) {
        if (c.isNull(i)) return null;
        int t = c.getType(i);
        if (t == Cursor.FIELD_TYPE_INTEGER) return Long.valueOf(c.getLong(i));
        if (t == Cursor.FIELD_TYPE_FLOAT) return Double.valueOf(c.getDouble(i));
        if (t == Cursor.FIELD_TYPE_BLOB) return c.getBlob(i);
        return c.getString(i);
    }

    @Override public void tx(Runnable work) {
        writer.beginTransaction();
        try { work.run(); writer.setTransactionSuccessful(); }
        finally { writer.endTransaction(); }
    }

    @Override public void close() { writer.close(); }
}
