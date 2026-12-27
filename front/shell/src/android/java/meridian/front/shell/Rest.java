package meridian.front.shell;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.PixelCopy;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.ImageView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONObject;

/**
 * Only the Meridian app the owner looks at works (his rule, 27 December 2026: services yes, apps no). An app that comes to the
 * front says so to the others (a broadcast only the family's own signature can send or hear). One that was left asks its page
 * whether it may rest (meridian-rest.js: nothing running, nothing playing, no password typed) and closes its screen; its page's
 * memory is Android's again. Services, Core's jobs and the models are not touched, and an app another one waits for stays.
 * Opened again, the app shows the last picture of itself at once, and its page comes back under it at the same place.
 * It closes within Android's ten seconds before a cached app is frozen (cached apps freezer): a frozen app cannot close itself.
 */
public final class Rest {
    private static final String TAG = "MeridianRest", FRONT = "com.meridian.action.IN_FRONT", FAMILY = "com.meridian.permission.CORE";
    private static final long NAP_MS = 4_000L, PICTURE_MS = 8_000L;

    /** what keeps the app awake that its page cannot know: "" when nothing */
    public interface Awake { String why(); }

    private final Activity act;
    private final Awake awake;
    private final boolean picture;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final long born = SystemClock.uptimeMillis();
    private WebView web;
    private View look;
    private boolean front, closed;
    private final Runnable nap = this::nap;
    private final BroadcastReceiver family = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (front || closed || act.getPackageName().equals(i.getStringExtra("app"))) return;
            ui.removeCallbacks(nap); ui.postDelayed(nap, NAP_MS);
        }
    };

    /** picture false: an app whose screen can show what must not lie in a file (Core: codes and addresses) */
    public Rest(Activity a, WebView w, boolean picture, Awake awake) {
        act = a; web = w; this.awake = awake; this.picture = picture;
        w.addJavascriptInterface(this, "MeridianRestHost");
        IntentFilter f = new IntentFilter(FRONT);
        if (Build.VERSION.SDK_INT >= 33) a.registerReceiver(family, f, FAMILY, null, Context.RECEIVER_EXPORTED); else a.registerReceiver(family, f, FAMILY, null);
    }

    /** after setContentView: the last picture of the app stands over the page until the page is there */
    public void show() {
        if (!picture) return;
        Look l = new Look(file("rest-look.webp"), file("rest-place.json"));
        if (!l.fresh(System.currentTimeMillis())) return;
        Bitmap b = BitmapFactory.decodeFile(l.picture.getPath());
        if (b == null || (b.getWidth() > b.getHeight()) != (act.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE)) return;
        ImageView v = new ImageView(act);
        v.setImageBitmap(b); v.setScaleType(ImageView.ScaleType.FIT_XY); v.setClickable(true); v.setContentDescription("Coming back");
        act.addContentView(v, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        look = v;
        ui.postDelayed(this::unveil, PICTURE_MS);   /* a page that never says it is ready is not hidden for ever */
    }
    private void unveil() {
        final View v = look; look = null;
        if (v == null) return;
        v.animate().alpha(0f).setDuration(120).withEndAction(() -> { if (v.getParent() instanceof ViewGroup) ((ViewGroup) v.getParent()).removeView(v); }).start();
    }

    /** the page stands (its thread, not Android's) */
    @JavascriptInterface public void ready() { ui.post(() -> { Log.i(TAG, "the page stood after " + (SystemClock.uptimeMillis() - born) + " ms"); unveil(); }); }
    /** where the page was, once; "" for a fresh start */
    @JavascriptInterface public String place() { return new Look(file("rest-look.webp"), file("rest-place.json")).take(System.currentTimeMillis()); }

    public void resumed() {
        front = true; ui.removeCallbacks(nap);
        for (String p : Look.FAMILY) if (!p.equals(act.getPackageName())) act.sendBroadcast(new Intent(FRONT).setPackage(p).putExtra("app", act.getPackageName()).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), FAMILY);
    }

    /** opened at a screen of its own (a shortcut, another app): not back to where it was. Before show() */
    public void elsewhere(Intent i) { if (i != null && !Opener.what(i.getDataString()).isEmpty()) new Look(file("rest-look.webp"), file("rest-place.json")).forget(); }

    /** before the page is told to pause: its last picture, and where it is */
    public void paused() {
        front = false;
        if (act.isFinishing() || web == null || look != null) return;   /* a page that never stood has no picture of its own */
        if (picture) keepPicture();
        ask(null);
    }

    private void keepPicture() {
        View d = act.getWindow().peekDecorView();
        if (d == null || d.getWidth() <= 0 || d.getHeight() <= 0) return;
        final Bitmap b = Bitmap.createBitmap(Math.max(1, d.getWidth() / 2), Math.max(1, d.getHeight() / 2), Bitmap.Config.ARGB_8888);
        try {
            PixelCopy.request(act.getWindow(), b, r -> {
                if (r != PixelCopy.SUCCESS) return;
                new Thread(() -> {
                    File to = file("rest-look.webp"), t = file("rest-look.tmp");
                    try (FileOutputStream o = new FileOutputStream(t)) { b.compress(Build.VERSION.SDK_INT >= 30 ? Bitmap.CompressFormat.WEBP_LOSSY : Bitmap.CompressFormat.WEBP, 72, o); }
                    catch (IOException e) { Log.w(TAG, "the picture was not kept", e); return; }
                    if (!t.renameTo(to)) Log.w(TAG, "the picture was not kept");
                }, "meridian-rest").start();
            }, ui);
        } catch (IllegalArgumentException noWindow) { Log.i(TAG, "no picture: the window was gone already"); }
    }

    /** the page's own word; then, when it may rest, what comes next */
    private void ask(Runnable may) {
        final WebView w = web;
        if (w == null) return;
        w.evaluateJavascript("window.MeridianRest?MeridianRest.state():null", v -> {
            if (closed || front) return;
            try {
                if (v == null || "null".equals(v)) return;
                JSONObject o = new JSONObject(new org.json.JSONArray("[" + v + "]").getString(0));
                Files.write(file("rest-place.json").toPath(), String.valueOf(o.opt("place")).getBytes(StandardCharsets.UTF_8));
                if (may == null) return;
                if (o.optBoolean("may")) may.run(); else Log.i(TAG, "stays: " + o.optString("why"));
            } catch (Exception e) { Log.w(TAG, "the page did not say where it is", e); }
        });
    }

    private void nap() {
        if (front || closed || act.isFinishing() || act.isDestroyed()) return;
        String why = awake.why();
        if (!why.isEmpty()) { Log.i(TAG, "stays: " + why); ui.postDelayed(nap, 30_000L); return; }
        ask(() -> { Log.i(TAG, "rests: another Meridian app is in front"); act.finish(); });
    }

    public void close() {
        closed = true; web = null; look = null; ui.removeCallbacksAndMessages(null);
        try { act.unregisterReceiver(family); } catch (IllegalArgumentException gone) { Log.i(TAG, "already let go"); }
    }

    private File file(String n) { return new File(act.getFilesDir(), n); }
}
