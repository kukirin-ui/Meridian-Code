package meridian.phone.files;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import meridian.front.shell.Page;
import meridian.phone.termuxjobs.TermuxBridge;

/**
 * The page's file calls, written in Java from the old Chat shell's smali (Deck.entries, makeDir, readFile, writeFile,
 * pickAttach; AttachPick; AttachReader; MainActivity.onActivityResult request 0x1c87). The commands are HomeFiles'.
 * The shell's MeridianPhone object forwards these calls and the activity result here.
 */
public final class FilesBridge {
    public static final int PICK_ATTACH = 0x1c87;
    final Activity act; final Page page; final TermuxBridge termux;

    public FilesBridge(Activity act, Page page, TermuxBridge termux) { this.act = act; this.page = page; this.termux = termux; }

    public String entries(String p) { String q = HomeFiles.path(p); return q == null ? HomeFiles.OUTSIDE : termux.runNow(HomeFiles.entries(q)); }
    public String makeDir(String p) { String q = HomeFiles.path(p); return q == null ? HomeFiles.OUTSIDE : termux.runNow(HomeFiles.makeDir(q)); }
    public String readFile(String p) { String q = HomeFiles.path(p); return q == null ? HomeFiles.OUTSIDE : termux.runNow(HomeFiles.readFile(q)); }
    public String writeFile(String p, String text) { String q = HomeFiles.path(p); return q == null ? HomeFiles.OUTSIDE : termux.runNow(HomeFiles.writeFile(q, text)); }

    /** removePath: rm -rf inside the home, never the home itself */
    public String removePath(String p) {
        String q = HomeFiles.path(p);
        if (q == null || "\"$HOME\"".equals(q)) return HomeFiles.OUTSIDE;
        return termux.runNow(HomeFiles.remove(q));
    }

    /** renamePath: mv -n, both paths inside the home, and not renaming the home itself */
    public String renamePath(String from, String to) {
        String a = HomeFiles.path(from), b = HomeFiles.path(to);
        if (a == null || b == null || "\"$HOME\"".equals(a)) return HomeFiles.OUTSIDE;
        return termux.runNow(HomeFiles.rename(a, b));
    }

    /** AttachPick: Android's picker for any file; for "image" on Android 13+ Android's photo picker (no storage permission,
        only the picture picked is readable), before that the same file picker for pictures. The answer is an attach-picked event */
    public void pickAttach(final String kind) {
        act.runOnUiThread(() -> {
            try {
                boolean photo = "image".equals(kind) && android.os.Build.VERSION.SDK_INT >= 33;
                Intent i = photo ? new Intent("android.provider.action.PICK_IMAGES") : new Intent("android.intent.action.GET_CONTENT").addCategory("android.intent.category.OPENABLE");
                i.setType("image".equals(kind) ? "image/*" : "*/*");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { act.startActivityForResult(i, PICK_ATTACH); }
                catch (android.content.ActivityNotFoundException none) {   /* a phone without the photo picker: the file picker */
                    if (!photo) throw none;
                    act.startActivityForResult(new Intent("android.intent.action.GET_CONTENT").addCategory("android.intent.category.OPENABLE").setType("image/*"), PICK_ATTACH);
                }
            } catch (Exception e) { page.event("attach-picked", "ok", Boolean.FALSE, "message", "No file picker on this phone."); }
        });
    }

    /** onActivityResult for PICK_ATTACH; true when it was ours */
    public boolean result(int request, int resultCode, Intent data) {
        if (request != PICK_ATTACH) return false;
        final Uri u = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (u == null) { page.event("attach-picked", "ok", Boolean.FALSE, "message", "cancel"); return true; }
        new Thread(() -> read(u), "meridian-attach").start();
        return true;
    }

    /** a file another app shared with Chat (ChatShare): read the same way as a picked one, as an attach-picked event */
    public void readShared(Uri u) { read(u); }

    /** AttachReader: name, type and the bytes (up to 10 MB) as base64 */
    void read(Uri u) {
        ContentResolver cr = act.getContentResolver();
        String name = "file", mime = "application/octet-stream";
        try {
            String t = cr.getType(u); if (t != null) mime = t;
            try (Cursor c = cr.query(u, null, null, null, null)) {
                if (c != null && c.moveToFirst()) { int i = c.getColumnIndex("_display_name"); if (i >= 0 && c.getString(i) != null) name = c.getString(i); }
            } catch (Exception e) { }
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] buf = new byte[0x4000];
            try (InputStream in = cr.openInputStream(u)) {
                int n;
                while ((n = in.read(buf)) > 0) { bo.write(buf, 0, n); if (bo.size() > 0xa00000) throw new Exception("File is larger than 10 MB."); }
            }
            byte[] b = bo.toByteArray();
            page.event("attach-picked", "ok", Boolean.TRUE, "name", name, "mime", mime, "size", b.length, "b64", Base64.encodeToString(b, Base64.NO_WRAP));
        } catch (Exception e) {
            String m = e.getMessage(); page.event("attach-picked", "ok", Boolean.FALSE, "message", m == null ? "Could not read the file." : m);
        }
    }
}
