package meridian.agent.turn;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * The agent's phone side, written in Java from the old shell's smali (AgentTools.mem, parallelTarget, installed,
 * parallelBridge's intent; FamilyTools.nullcloud and confirm with the runnables a, b, c, d; ArtifactBuilder.writePdf).
 */
public final class AgentPhone implements AgentTools.Phone, ArtifactBuilder.Pdf {
    /** FamilyTools.host: the activity a confirmation is asked in (null while the app is not in front) */
    public static volatile Activity host;
    static final Uri NULLCLOUD_ASK = Uri.parse("content://com.meridian.nullcloud.ask");

    final Context ctx;

    public AgentPhone(Context ctx) { this.ctx = ctx.getApplicationContext(); }

    public String facts() { return ctx.getSharedPreferences("meridian_chat_memory", 0).getString("facts", "[]"); }
    public void facts(String json) { ctx.getSharedPreferences("meridian_chat_memory", 0).edit().putString("facts", json).apply(); }

    public File artifact(String kind, String title, String content) throws Exception { return ArtifactBuilder.write(new File(ctx.getFilesDir(), "artifacts"), kind, title, content, this); }

    /** writePdf: A4 pages (595 x 842), 48 margin, 11 pt text 499 wide, at most 40 pages */
    public File write(File dir, String name, String text) throws Exception {
        File f = new File(dir, name + "-" + System.currentTimeMillis() + ".pdf");
        PdfDocument doc = new PdfDocument();
        TextPaint paint = new TextPaint(); paint.setAntiAlias(true); paint.setTextSize(11f); paint.setColor(0xff111111);
        if (text == null) text = "";
        StaticLayout lay = StaticLayout.Builder.obtain(text, 0, text.length(), paint, 499).setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(0f, 1.15f).setIncludePad(false).build();
        int y = 0, page = 1;
        while (y < lay.getHeight()) {
            PdfDocument.Page p = doc.startPage(new PdfDocument.PageInfo.Builder(595, 842, page).create());
            Canvas c = p.getCanvas(); c.save(); c.translate(48f, (float) (48 - y)); lay.draw(c); c.restore();
            doc.finishPage(p);
            y += 746;
            if (++page > 40) break;
        }
        try (FileOutputStream o = new FileOutputStream(f)) { doc.writeTo(o); }
        doc.close();
        return f;
    }

    public String parallelTarget() {
        if (ctx.getPackageName().endsWith(".private") && installed("com.meridian.parallel.private")) return "com.meridian.parallel.private";
        return installed("com.meridian.parallel") ? "com.meridian.parallel" : null;
    }

    public String packageName() { return ctx.getPackageName(); }
    public boolean vpnActive() { return meridian.phone.netswitch.Vpn.active(ctx); }

    public boolean installed(String p) { try { ctx.getPackageManager().getPackageInfo(p, 0); return true; } catch (Exception e) { return false; } }

    public void askParallel(String target, String id, String command) throws Exception {
        Intent back = new Intent(ctx, com.meridian.shell.agent.ParallelReply.class).putExtra(com.meridian.shell.agent.ParallelReply.EXTRA_REQUEST, id);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, id.hashCode(), back, Build.VERSION.SDK_INT >= 31 ? 0x4a000000 : 0x48000000);
        ctx.startActivity(new Intent("com.meridian.parallel.ACTION_RUN_COMMAND").setPackage(target).putExtra("command", command).putExtra("confirm", true)
            .putExtra("caller", ctx.getPackageName()).putExtra("reply", pi).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    /** FamilyTools.nullcloud: the owner allows it first; NullCloud answers with the phone's model */
    public String nullcloud(JSONObject a) {
        try {
            String mode = a.optString("mode", "summary"), url = a.optString("url", "").trim(), text = a.optString("text", "");
            String what = !url.isEmpty() ? url : text.length() > 80 ? text.substring(0, 80) + "…" : text;
            if (what.isEmpty()) return "Give NullCloud a url or text.";
            if (!confirm("Ask NullCloud?", "Chat wants NullCloud to run \"" + mode + "\" on:\n\n" + what + "\n\nNullCloud answers with the model on this phone.")) return "The user did not allow the NullCloud request.";
            Bundle b = new Bundle(); b.putString("mode", mode);
            if (!url.isEmpty()) b.putString("url", url);
            if (!text.isEmpty()) b.putString("text", text);
            String q = a.optString("question", a.optString("q", "")); if (!q.isEmpty()) b.putString("q", q);
            String lang = a.optString("lang", ""); if (!lang.isEmpty()) b.putString("lang", lang);
            Bundle r = ctx.getContentResolver().call(NULLCLOUD_ASK, "ask", null, b);
            if (r == null) return "NullCloud did not answer.";
            if (r.getInt("status") == 200) return "NullCloud (" + mode + "):\n" + r.getString("answer", "");
            return "NullCloud error: " + r.getString("error", "status " + r.getInt("status"));
        } catch (Exception e) { return "NullCloud is not installed or refused the request."; }
    }

    /** a dialog in the app; no answer in 60 s, Cancel, back or no app in front: not allowed */
    public static boolean confirm(final String title, final String message) {
        final Activity a = host;
        if (a == null) return false;
        final CountDownLatch done = new CountDownLatch(1); final AtomicBoolean ok = new AtomicBoolean(false);
        a.runOnUiThread(() -> {
            try {
                com.meridian.port.OwnFinger.only(new AlertDialog.Builder(a).setTitle(title).setMessage(message)
                    .setPositiveButton("Allow", (d, w) -> { ok.set(true); done.countDown(); })
                    .setNegativeButton("Cancel", (d, w) -> done.countDown())
                    .setOnCancelListener(d -> done.countDown()).show());
            } catch (Exception e) { done.countDown(); }
        });
        try { done.await(60, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        return ok.get();
    }
}
