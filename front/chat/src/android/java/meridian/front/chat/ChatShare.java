package meridian.front.chat;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import meridian.front.shell.Page;
import meridian.phone.files.FilesBridge;

/**
 * Share → Meridian Chat (or Ask Aurora) from any app (window.MeridianShare). Text or a link lands in Chat's message box,
 * ready to edit; a picture or a file is copied into Chat's own storage as an attachment (FilesBridge's reader: at most
 * 10 MB, no reference to the other app's file is kept). Nothing is sent until the owner taps Send. Ask Aurora (an
 * activity alias) opens Aurora with the shared text in her field. No network. The share is delivered once, when the page
 * says it is ready.
 */
public final class ChatShare {
    static final int MAX_FILES = 10;
    private final Activity act; private final Page page; private final FilesBridge files;

    public ChatShare(Activity act, Page page, FilesBridge files) { this.act = act; this.page = page; this.files = files; }

    /** the page is up: deliver a share that opened or reached the app */
    @JavascriptInterface public void ready() { act.runOnUiThread(this::deliver); }

    public void deliver() {
        Intent in = act.getIntent();
        if (in == null) return;
        String action = in.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        boolean aurora = in.getComponent() != null && in.getComponent().getClassName().endsWith("AskAurora");
        String text = in.getStringExtra(Intent.EXTRA_TEXT), subject = in.getStringExtra(Intent.EXTRA_SUBJECT);
        List<Uri> uris = streams(in);
        if (text != null && !text.trim().isEmpty())
            page.event("share-text", "text", text.length() > 100000 ? text.substring(0, 100000) : text, "subject", subject == null ? "" : subject, "aurora", aurora);
        if (!uris.isEmpty()) {
            if (aurora) page.event("share-text", "text", "", "subject", "", "aurora", true, "files", uris.size());
            else {
                final List<Uri> take = uris.size() > MAX_FILES ? uris.subList(0, MAX_FILES) : uris;
                if (uris.size() > MAX_FILES) page.event("share-text", "text", "", "subject", "", "aurora", false, "skipped", uris.size() - MAX_FILES);
                new Thread(() -> { for (Uri u : take) files.readShared(u); }, "meridian-share").start();
            }
        }
        in.setAction(Intent.ACTION_MAIN);   /* delivered once */
    }

    /**
     * Android shares may expose the same item through EXTRA_STREAM and ClipData. Merge both sources in order and
     * de-duplicate by Uri so a provider that populates both does not create duplicate attachments. Read each source
     * independently: a malformed parcelable in one must not discard valid ClipData entries from the other.
     */
    @SuppressWarnings("deprecation")
    static List<Uri> streams(Intent in) {
        LinkedHashSet<Uri> unique = new LinkedHashSet<>();
        if (in == null) return new ArrayList<>();
        if (Intent.ACTION_SEND_MULTIPLE.equals(in.getAction())) {
            try {
                ArrayList<Uri> shared = in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (shared != null) for (Uri uri : shared) addUri(unique, uri);
            } catch (RuntimeException e) {
                android.util.Log.w("front.chat", "Could not read shared stream list");
            }
        } else if (Intent.ACTION_SEND.equals(in.getAction())) {
            try {
                addUri(unique, (Uri) in.getParcelableExtra(Intent.EXTRA_STREAM));
            } catch (RuntimeException e) {
                android.util.Log.w("front.chat", "Could not read shared stream");
            }
        }
        try {
            ClipData clip = in.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) {
                    try { addUri(unique, clip.getItemAt(i).getUri()); }
                    catch (RuntimeException e) { android.util.Log.w("front.chat", "Could not read a shared clip item"); }
                }
            }
        } catch (RuntimeException e) {
            android.util.Log.w("front.chat", "Could not read shared clip data");
        }
        return new ArrayList<>(unique);
    }

    private static void addUri(Set<Uri> target, Uri uri) {
        if (uri != null) target.add(uri);
    }
}
