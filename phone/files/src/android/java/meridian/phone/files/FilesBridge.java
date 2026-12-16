package meridian.phone.files;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicBoolean;
import meridian.front.shell.Page;
import meridian.phone.termuxjobs.TermuxBridge;

/**
 * The page's file calls and attachment picker. Attachment IO is bounded, cancellable on owner teardown,
 * limited to 10 MiB without first buffering an oversized provider stream, and page events are delivered on main.
 */
public final class FilesBridge implements AutoCloseable {
    public static final int PICK_ATTACH = 0x1c87;
    static final int MAX_ATTACH = 10 * 1024 * 1024;
    final Activity act;
    final Page page;
    final TermuxBridge termux;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final AtomicReference<InputStream> activeInput = new AtomicReference<>();
    private final ThreadPoolExecutor reads = new ThreadPoolExecutor(
            1, 1, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(4),
            r -> { Thread t = new Thread(r, "meridian-attach"); t.setDaemon(true); return t; },
            new ThreadPoolExecutor.AbortPolicy());

    public FilesBridge(Activity act, Page page, TermuxBridge termux) {
        this.act = act; this.page = page; this.termux = termux;
    }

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

    /** Android picker for a file or image. */
    public void pickAttach(final String kind) {
        if (closed.get()) return;
        act.runOnUiThread(() -> {
            if (closed.get() || act.isFinishing() || act.isDestroyed()) return;
            try {
                boolean photo = "image".equals(kind) && android.os.Build.VERSION.SDK_INT >= 33;
                Intent i = photo ? new Intent("android.provider.action.PICK_IMAGES")
                        : new Intent("android.intent.action.GET_CONTENT").addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("image".equals(kind) ? "image/*" : "*/*");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { act.startActivityForResult(i, PICK_ATTACH); }
                catch (android.content.ActivityNotFoundException none) {
                    if (!photo) throw none;
                    Intent fallback = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    act.startActivityForResult(fallback, PICK_ATTACH);
                }
            } catch (Exception e) {
                event(false, "No file picker on this phone.");
            }
        });
    }

    /** onActivityResult for PICK_ATTACH; true when it was ours */
    public boolean result(int request, int resultCode, Intent data) {
        if (request != PICK_ATTACH) return false;
        final Uri u = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (u == null) { event(false, "cancel"); return true; }
        enqueueRead(u);
        return true;
    }

    /** Read a file another app shared with Chat. */
    public void readShared(Uri u) { enqueueRead(u); }

    private void enqueueRead(final Uri u) {
        if (closed.get()) return;
        if (u == null) { event(false, "Could not read the file."); return; }
        try {
            reads.execute(() -> readNow(u));
        } catch (java.util.concurrent.RejectedExecutionException full) {
            event(false, "The attachment queue is full. Try again after the current file finishes.");
        }
    }

    /** Runs only on the bounded attachment worker. Reads at most MAX_ATTACH + 1 bytes. */
    void readNow(Uri u) {
        if (closed.get()) return;
        ContentResolver cr = act.getContentResolver();
        String name = "file", mime = "application/octet-stream";
        try {
            String t = cr.getType(u);
            if (t != null && !t.trim().isEmpty()) mime = t;
            try (Cursor c = cr.query(u, new String[] { "_display_name" }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int i = c.getColumnIndex("_display_name");
                    if (i >= 0 && c.getString(i) != null) name = c.getString(i);
                }
            } catch (Exception ignored) { }
            ByteArrayOutputStream bo = new ByteArrayOutputStream(32 * 1024);
            byte[] buf = new byte[16 * 1024];
            InputStream in = cr.openInputStream(u);
            if (in == null) throw new Exception("Could not open the selected file.");
            activeInput.set(in);
            // Close the open/register race with close(): if teardown won while the provider opened the stream,
            // do not begin reading it after the owner has gone away.
            if (closed.get()) {
                activeInput.compareAndSet(in, null);
                try { in.close(); } catch (Exception ignored) { }
                return;
            }
            try (InputStream owned = in) {
                int n;
                while (!closed.get() && (n = owned.read(buf, 0, Math.min(buf.length, MAX_ATTACH + 1 - bo.size()))) != -1) {
                    if (n == 0) continue;
                    if (bo.size() + n > MAX_ATTACH) throw new AttachmentTooLargeException();
                    bo.write(buf, 0, n);
                }
            } finally {
                activeInput.compareAndSet(in, null);
            }
            if (closed.get()) return;
            byte[] b = bo.toByteArray();
            final String resultName = name, resultMime = mime;
            final String encoded = Base64.encodeToString(b, Base64.NO_WRAP);
            ui.post(() -> {
                if (!closed.get() && !act.isFinishing() && !act.isDestroyed())
                    page.event("attach-picked", "ok", Boolean.TRUE, "name", resultName, "mime", resultMime, "size", b.length, "b64", encoded);
            });
        } catch (AttachmentTooLargeException e) {
            if (!closed.get()) event(false, "File is larger than 10 MB.");
        } catch (SecurityException e) {
            if (!closed.get()) event(false, "Permission to read the selected file was denied.");
        } catch (Exception e) {
            if (!closed.get()) event(false, "Could not read the selected file.");
        }
    }

    private static final class AttachmentTooLargeException extends Exception {
        private static final long serialVersionUID = 1L;
    }

    private void event(final boolean ok, final String message) {
        if (closed.get()) return;
        ui.post(() -> {
            if (!closed.get() && !act.isFinishing() && !act.isDestroyed())
                page.event("attach-picked", "ok", Boolean.valueOf(ok), "message", message);
        });
    }

    /** Call from the owning Activity/WebView teardown. Pending reads are interrupted and no later page events fire. */
    @Override public void close() {
        if (!closed.compareAndSet(false, true)) return;
        InputStream in = activeInput.getAndSet(null);
        if (in != null) {
            try { in.close(); } catch (Exception ignored) { }
        }
        reads.shutdownNow();
    }
}
