package meridian.front.shell;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;

/**
 * Share out through Android's share sheet (window.MeridianShareOut): a text (the work-steps run), or a file the page
 * made (the diagram's picture, a chat as Markdown). A file is written into the app's own cache (cache/share, served
 * read-only by ShareFiles) and the app that receives it may read only that file. Files older than an hour are removed.
 * Nothing goes out unless the owner picks an app in the share sheet.
 */
public final class ShareOut {
    static final long MAX = 20L * 1024 * 1024;
    private final Activity act;

    public ShareOut(Activity act) { this.act = act; }

    /** a file name that stays one plain name in the share folder: letters (č ć ž š đ become c c z s d), digits, space
        . _ - ; at most 80 characters. The page gives the title as it is; this is the one place it is cleaned. */
    public static String safeName(String name) {
        String n = name == null ? "" : java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D');
        n = n.replaceAll("[^A-Za-z0-9 ._-]", "-").replaceAll("^[.\\s-]+", "").trim();
        if (n.length() > 80) n = n.substring(n.length() - 80).replaceAll("^[.\\s-]+", "");   /* cut there, it may begin with a dot again, and ShareFiles gives no such name out */
        return n.isEmpty() ? "meridian" : n;
    }

    @JavascriptInterface public String text(String subject, String body) {
        if (body == null || body.isEmpty()) return "Nothing to share.";
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, body.length() > 200000 ? body.substring(0, 200000) : body);
        if (subject != null && !subject.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, subject);
        return chooser(i, subject);
    }

    @JavascriptInterface public String file(String name, String mime, String b64) {
        try {
            byte[] b = Base64.decode(b64 == null ? "" : b64, Base64.DEFAULT);
            if (b.length == 0) return "Nothing to share.";
            if (b.length > MAX) return "The file is larger than 20 MB.";
            File dir = ShareFiles.dir(act);
            ShareFiles.tidy(dir, System.currentTimeMillis());
            String n = safeName(name);
            File f = new File(dir, n);
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); }
            Uri u = Uri.parse("content://" + act.getPackageName() + ShareFiles.SUFFIX + "/" + Uri.encode(n));
            String type = mime == null || mime.isEmpty() ? ShareFiles.type(n) : mime;
            Intent i = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri(n, u));
            return chooser(i, n);
        } catch (Exception e) {
            String m = e.getMessage(); return m == null ? "Could not share the file." : m;
        }
    }

    /** several files in one share sheet (a tall diagram's pages): parts is a JSON list of { name, b64 }, at most 20 MB together */
    @JavascriptInterface public String files(String title, String mime, String parts) {
        try {
            org.json.JSONArray a = new org.json.JSONArray(parts == null ? "[]" : parts);
            if (a.length() == 0) return "Nothing to share.";
            File dir = ShareFiles.dir(act);
            ShareFiles.tidy(dir, System.currentTimeMillis());
            java.util.Set<String> used = new java.util.HashSet<>(); java.util.ArrayList<Uri> all = new java.util.ArrayList<>(); ClipData clip = null; long sum = 0;
            for (int k = 0; k < a.length(); k++) {
                byte[] b = Base64.decode(a.getJSONObject(k).getString("b64"), Base64.DEFAULT);
                if ((sum += b.length) > MAX) return "The files are larger than 20 MB together.";
                String n = safeName(a.getJSONObject(k).getString("name"));
                if (new File(dir, n).exists() && used.contains(n)) n = safeName((k + 1) + "-" + n);
                used.add(n);
                try (FileOutputStream o = new FileOutputStream(new File(dir, n))) { o.write(b); }
                Uri u = Uri.parse("content://" + act.getPackageName() + ShareFiles.SUFFIX + "/" + Uri.encode(n));
                all.add(u);
                if (clip == null) clip = ClipData.newRawUri(n, u); else clip.addItem(new ClipData.Item(u));
            }
            Intent i = new Intent(Intent.ACTION_SEND_MULTIPLE).setType(mime == null || mime.isEmpty() ? "*/*" : mime)
                .putParcelableArrayListExtra(Intent.EXTRA_STREAM, all).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(clip);
            return chooser(i, safeName(title));
        } catch (Exception e) {
            String m = e.getMessage(); return m == null ? "Could not share the files." : m;
        }
    }

    String chooser(Intent i, String title) {
        act.runOnUiThread(() -> {
            try { act.startActivity(Intent.createChooser(i, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (Exception ignored) { android.util.Log.w("front.shell", "the screen did not open", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        });
        return "ok";
    }
}
