package com.meridian.glegoo;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import meridian.glegoo.Gemini;

/** The files the owner hands over and the ones Gemini made: in memory only, until he saves one into Downloads. */
final class Files {
    private static final int MOST = 14 << 20, KEEP = 12;
    private static final class One { final String name, mime; final byte[] bytes; String saved; One(String n, String m, byte[] b) { name = n; mime = m; bytes = b; } }
    private final LinkedHashMap<String, One> all = new LinkedHashMap<>(); private final Context c; private int n;
    Files(Context c) { this.c = c; }

    static byte[] bytes(String base64) { try { return Base64.decode(base64, Base64.DEFAULT); } catch (IllegalArgumentException e) { android.util.Log.w("glegoo", "what came back was not whole", e); return null; } }
    private synchronized String keep(One o) { String id = "f" + (++n); all.put(id, o); while (all.size() > KEEP) all.remove(all.keySet().iterator().next()); return id; }
    synchronized void drop(String id) { all.remove(id); }
    String made(String mime, byte[] b) { return keep(new One("glegoo-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.US).format(new java.util.Date()) + "." + end(mime), mime, b)); }
    private static String end(String m) { return m.contains("png") ? "png" : m.contains("jpeg") ? "jpg" : m.contains("webp") ? "webp" : m.contains("wav") ? "wav" : m.contains("mpeg") || m.contains("mp3") ? "mp3" : m.startsWith("video/") ? "mp4" : "bin"; }

    /** a file the owner picked or shared into GleGoo: { file: {id, name, mime, size} } or { why } */
    Map<String, Object> take(Uri u) {
        Map<String, Object> r = new LinkedHashMap<>(); ContentResolver s = c.getContentResolver(); String name = "file", mime = String.valueOf(s.getType(u));
        try (Cursor q = s.query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (q != null && q.moveToFirst() && q.getString(0) != null) name = q.getString(0); } catch (RuntimeException e) { android.util.Log.w("glegoo", "the file gave no name", e); }
        try (InputStream in = s.openInputStream(u)) {
            if (in == null) throw new IOException("nothing to read");
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int k;
            while ((k = in.read(b)) > 0) { o.write(b, 0, k); if (o.size() > MOST) { r.put("why", "This file is larger than 14 MB. Put it on Drive and let Gemini read it there."); return r; } }
            One x = new One(name, mime, o.toByteArray());
            if (content(x) == null) { r.put("why", "Gemini does not read this kind of file."); return r; }
            Map<String, Object> f = new LinkedHashMap<>(); f.put("id", keep(x)); f.put("name", name); f.put("mime", mime); f.put("size", (double) x.bytes.length); r.put("file", f); return r;
        } catch (IOException | SecurityException e) { android.util.Log.w("glegoo", "the file was not read", e); r.put("why", "The file could not be read."); return r; }
    }
    private static Map<String, Object> content(One x) {
        boolean plain = x.mime.startsWith("text/") || x.mime.matches("application/(json|xml|javascript|x-sh|x-python).*") || x.name.matches("(?i).*\\.(txt|md|csv|json|xml|java|kt|js|py|sh|html|css|log|yml|yaml|gradle|rs|c|cpp|h)");
        if (plain && x.bytes.length > 400_000) plain = false;
        String t = plain ? new String(x.bytes, StandardCharsets.UTF_8) : null;
        return Gemini.file(plain ? "text/plain" : x.mime, plain ? "" : Base64.encodeToString(x.bytes, Base64.NO_WRAP), t, x.name);
    }
    synchronized List<Object> content(Set<String> ids) { List<Object> l = new ArrayList<>(); for (String id : ids) { One x = all.get(id); Map<String, Object> m = x == null ? null : content(x); if (m != null) l.add(m); } return l; }

    /** into Downloads/GleGoo; Android asks for no permission for a file the app itself makes there */
    Map<String, Object> save(String id) {
        Map<String, Object> r = new LinkedHashMap<>(); One x; synchronized (this) { x = all.get(id); }
        if (x == null) { r.put("why", "It is no longer kept here. Make it again."); return r; }
        if (x.saved == null) {
            ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, x.name); v.put(MediaStore.MediaColumns.MIME_TYPE, x.mime); v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/GleGoo");
            ContentResolver s = c.getContentResolver(); Uri u = null;
            try {
                u = s.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) throw new IOException("no place");
                try (OutputStream o = s.openOutputStream(u)) { if (o == null) throw new IOException("no place"); o.write(x.bytes); }
                x.saved = u.toString();
            } catch (IOException | RuntimeException e) { android.util.Log.w("glegoo", "it was not saved", e); if (u != null) s.delete(u, null, null); r.put("why", "It could not be saved in Downloads."); return r; }
        }
        r.put("saved", "Download/GleGoo/" + x.name); return r;
    }
    synchronized String[] saved(String id) { One x = all.get(id); return x == null || x.saved == null ? null : new String[] { x.saved, x.mime }; }
}
