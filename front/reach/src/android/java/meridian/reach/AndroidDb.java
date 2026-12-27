package meridian.reach;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * The phone's copy of Reach's database. Opened directly so Android's helper does not stamp user_version
 * before Schema.migrate can see an empty file. The platform SQLite is enough until a later milestone needs FTS5.
 */
public final class AndroidDb implements Db {
    private final SQLiteDatabase writer;

    public AndroidDb(Context ctx) {
        File file = ctx.getApplicationContext().getDatabasePath("reach.db");
        File dir = file.getParentFile();
        if (dir != null) dir.mkdirs();
        writer = SQLiteDatabase.openOrCreateDatabase(file, null);
        exec("PRAGMA journal_mode=WAL");
        exec("PRAGMA synchronous=NORMAL");
        exec("PRAGMA busy_timeout=5000");
        exec("PRAGMA foreign_keys=ON");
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
