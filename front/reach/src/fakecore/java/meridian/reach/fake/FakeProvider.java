package meridian.reach.fake;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.net.Uri;
import android.os.Bundle;

import meridian.reach.PortGate;

/**
 * A test Core. Same authority as the real provider, same signature permission, and only the calls Reach makes.
 * It does not ship in the Reach APK.
 */
public final class FakeProvider extends ContentProvider {
    private static final String PERM = "com.meridian.permission.FAMILY_PREFS";
    private SQLiteOpenHelper helper;

    @Override public boolean onCreate() {
        helper = new SQLiteOpenHelper(getContext(), "fake-core.db", null, 1) {
            @Override public void onCreate(SQLiteDatabase d) {
                d.execSQL("CREATE TABLE data (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT, PRIMARY KEY (ns, k))");
            }
            @Override public void onUpgrade(SQLiteDatabase d, int a, int b) { }
        };
        return true;
    }

    @Override public Bundle call(String method, String ns, Bundle extra) {
        if (getContext().checkCallingOrSelfPermission(PERM) != PackageManager.PERMISSION_GRANTED)
            throw new SecurityException("FAMILY_PREFS needed");
        String pkg = getCallingPackage();
        String app = "com.meridian.reach".equals(pkg) ? "reach" : "com.meridian.core".equals(pkg) ? "core" : null;
        Bundle out = new Bundle();
        if (ns == null || extra == null) { out.putString("err", "Core was asked for nothing."); return out; }
        SQLiteDatabase d = helper.getWritableDatabase();
        if ("get".equals(method)) {
            Cursor c = d.rawQuery("SELECT v FROM data WHERE ns=? AND k=?", new String[] { ns, extra.getString("k") });
            try { if (c.moveToFirst()) out.putString("v", c.getString(0)); } finally { c.close(); }
            return out;
        }
        if ("pub".equals(method) && ns.startsWith("port.")) {
            String why = PortGate.pub(app, ns.substring(5), extra.getString("v"));
            if (why != null) { out.putString("err", why); return out; }
            write(d, ns, "v", extra.getString("v"));
            out.putBoolean("ok", true);
            return out;
        }
        if ("log".equals(method)) {
            String port = ns.startsWith("port.") ? ns.substring(5) : ns;
            String why = PortGate.log(app, port, extra.getString("v"));
            if (why != null) { out.putString("err", why); return out; }
            write(d, ns, String.valueOf(System.currentTimeMillis()), extra.getString("v"));
            out.putBoolean("ok", true);
            return out;
        }
        out.putString("err", "Fake-core does not do " + method + ".");
        return out;
    }

    private static void write(SQLiteDatabase d, String ns, String k, String v) {
        ContentValues cv = new ContentValues();
        cv.put("ns", ns); cv.put("k", k); cv.put("v", v);
        d.insertWithOnConflict("data", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
