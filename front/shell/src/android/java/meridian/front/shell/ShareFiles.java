package meridian.front.shell;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Serves the files ShareOut wrote (cache/share) to the app the owner shared them with: read-only, one plain name, no
 * folder above. Not exported: an app reads a file only with the grant that comes with the share.
 * Authority: <the app's package>.share (each app's manifest).
 */
public final class ShareFiles extends ContentProvider {
    static final String SUFFIX = ".share";
    static final long KEEP = 60L * 60 * 1000;

    static File dir(Context c) { File d = new File(c.getCacheDir(), "share"); d.mkdirs(); return d; }

    /** removes the shared files older than an hour */
    static void tidy(File d, long now) {
        File[] fs = d.listFiles();
        if (fs != null) for (File f : fs) if (now - f.lastModified() > KEEP) f.delete();
    }

    /** the file a uri names inside the share folder, or null for anything else (a folder, "..", a slash) */
    static File named(File d, String last) {
        if (last == null || last.isEmpty() || !last.equals(ShareOut.safeName(last))) return null;
        File f = new File(d, last);
        return f.isFile() ? f : null;
    }

    static String type(String n) {
        String l = n.toLowerCase(java.util.Locale.ROOT);
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".md")) return "text/markdown";
        if (l.endsWith(".txt")) return "text/plain";
        if (l.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { return type(String.valueOf(uri.getLastPathSegment())); }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (mode == null || !mode.equals("r")) throw new FileNotFoundException("read only");
        File f = named(dir(getContext()), uri.getLastPathSegment());
        if (f == null) throw new FileNotFoundException("not shared");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File f = named(dir(getContext()), uri.getLastPathSegment());
        MatrixCursor c = new MatrixCursor(new String[] { "_display_name", "_size" });
        if (f != null) c.addRow(new Object[] { f.getName(), f.length() });
        return c;
    }

    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException("read only"); }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
