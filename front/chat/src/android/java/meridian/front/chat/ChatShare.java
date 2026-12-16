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
    private static final int MAX_SHARED_TEXT = 100000;
    private final Activity act; private final Page page; private final FilesBridge files;
    /* All reads/writes happen on the Activity UI thread. Do not consume an Intent until JS can receive its event. */
    private boolean pageReady;

    public ChatShare(Activity act, Page page, FilesBridge files) { this.act = act; this.page = page; this.files = files; }

    /** the page is up: deliver a share that opened or reached the app */
    @JavascriptInterface public void ready() {
        act.runOnUiThread(() -> {
            pageReady = true;
            deliver();
        });
    }

    public void deliver() {
        /* onNewIntent can arrive while the first page is still loading. Leave the Intent untouched so ready() can retry. */
        if (!pageReady) return;
        Intent in = act.getIntent();
        if (in == null) return;
        String action = in.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        boolean aurora = in.getComponent() != null && in.getComponent().getClassName().endsWith("AskAurora");
        String text = sharedText(in, Intent.EXTRA_TEXT);
        String subject = sharedText(in, Intent.EXTRA_SUBJECT);
        List<Uri> uris = streams(in);
        if (text != null && !text.trim().isEmpty())
            page.event("share-text", "text", text, "subject", subject == null ? "" : subject, "aurora", aurora);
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
     * Android may expose EXTRA_TEXT/EXTRA_SUBJECT as CharSequence, not necessarily String. Treat malformed external
     * extras as absent and cap before materializing a String so a hostile share cannot crash delivery or duplicate huge text.
     */
    private static String sharedText(Intent in, String key) {
        try {
            CharSequence value = in.getCharSequenceExtra(key);
            if (value == null) return null;
            int end = Math.min(value.length(), MAX_SHARED_TEXT);
            return value.subSequence(0, end).toString();
        } catch (RuntimeException e) {
            android.util.Log.w("front.chat", "Could not read shared text");
            return null;
        }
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
                ArrayList<?> shared = in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (shared != null) {
                    for (Object item : shared) {
                        if (item instanceof Uri) addUri(unique, (Uri) item);
                        else if (item != null) android.util.Log.w("front.chat", "Ignoring a non-URI shared stream item");
                    }
                }
            } catch (RuntimeException e) {
                android.util.Log.w("front.chat", "Could not read shared stream list");
            }
        } else if (Intent.ACTION_SEND.equals(in.getAction())) {
            try {
                Object item = in.getParcelableExtra(Intent.EXTRA_STREAM);
                if (item instanceof Uri) addUri(unique, (Uri) item);
                else if (item != null) android.util.Log.w("front.chat", "Ignoring a non-URI shared stream");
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

    /** Only content-provider URIs participate in the external share-grant contract; never reinterpret file paths. */
    private static void addUri(Set<Uri> target, Uri uri) {
        if (uri == null) return;
        if (!"content".equalsIgnoreCase(uri.getScheme()) || uri.getAuthority() == null) {
            android.util.Log.w("front.chat", "Ignoring shared URI outside the content-provider contract");
            return;
        }
        target.add(uri);
    }
}
