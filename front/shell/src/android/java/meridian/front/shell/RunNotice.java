package meridian.front.shell;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/**
 * Long work in a notification (window.MeridianRunNotice): while the Coder, the Fixer, a Lab or Media keeps working and the
 * app is not on screen, the work-steps run (front/steps) shows as a progress notification: the engine and its task, the
 * step now, a bar when the number of steps is known, and Stop when the engine can stop. Android 16: its progress-centric
 * style; before that a normal progress notification. Back on screen, the notification goes away; a run that ends in the
 * background says how it ended. Android 13+ asks the owner first (ask(), once, at the first run).
 */
public final class RunNotice {
    static final String CH = "meridian-work";
    static final int ID = 7301;
    private final Activity act;
    private final Page page;
    private final String stopAction;
    private boolean visible = true;
    private BroadcastReceiver stopper;
    private JSONObject run;

    public RunNotice(Activity act, Page page) { this.act = act; this.page = page; this.stopAction = act.getPackageName() + ".RUN_STOP"; }

    /** the page: the open run ({engine,title,step,done,total,ended,ok,summary,stop}), or "" when none */
    @JavascriptInterface public void run(String json) {
        JSONObject j = null;
        try { j = json == null || json.isEmpty() ? null : new JSONObject(json); } catch (Exception e) { j = null; }
        synchronized (this) { run = j; }
        if (!visible) act.runOnUiThread(this::post);
    }

    /** the page, at its first run: Android 13+ asks the owner whether Meridian may show notifications */
    @JavascriptInterface public String ask() {
        if (Build.VERSION.SDK_INT < 33) return "allowed";
        if (act.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED) return "allowed";
        act.runOnUiThread(() -> act.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 7302));
        return "asked";
    }

    /** the activity: on screen (onResume) or not (onPause) */
    public void shown(boolean on) { visible = on; if (on) cancel(); else post(); }

    /** the words and numbers of a run, as the notification shows them; null when nothing is running or ended */
    public static String[] words(JSONObject r) {
        if (r == null) return null;
        String engine = r.optString("engine", "Meridian"), title = r.optString("title", "");
        boolean ended = r.optBoolean("ended", false);
        String head = engine + (title.isEmpty() ? "" : ": " + title);
        String line = ended ? (r.optBoolean("ok", false) ? "Done" : "Failed") + (r.optString("summary").isEmpty() ? "." : ": " + r.optString("summary"))
            : (r.optString("step").isEmpty() ? "Working…" : r.optString("step"));
        int done = r.optInt("done", 0), total = r.optInt("total", 0);
        return new String[] { head, line, String.valueOf(done), String.valueOf(total), ended ? "1" : "0", r.optBoolean("stop", false) && !ended ? "1" : "0" };
    }

    void post() {
        JSONObject r; synchronized (this) { r = run; }
        String[] w = words(r);
        NotificationManager nm = (NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (w == null) { nm.cancel(ID); return; }
        try {
            nm.createNotificationChannel(new NotificationChannel(CH, "Long work", NotificationManager.IMPORTANCE_LOW));
            boolean ended = "1".equals(w[4]);
            int done = Integer.parseInt(w[2]), total = Integer.parseInt(w[3]);
            Intent open = act.getPackageManager().getLaunchIntentForPackage(act.getPackageName());
            Notification.Builder b = new Notification.Builder(act, CH).setSmallIcon(act.getApplicationInfo().icon)
                .setContentTitle(w[0]).setContentText(w[1]).setOnlyAlertOnce(true).setOngoing(!ended).setAutoCancel(ended)
                .setCategory(Notification.CATEGORY_PROGRESS);
            if (open != null) b.setContentIntent(PendingIntent.getActivity(act, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            if (!ended) {
                if (!progressStyle(b, done, total)) b.setProgress(total > 0 ? total : 0, total > 0 ? Math.min(done, total) : 0, total <= 0);
                if ("1".equals(w[5])) {
                    listen();
                    PendingIntent stop = PendingIntent.getBroadcast(act, 1, new Intent(stopAction).setPackage(act.getPackageName()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                    b.addAction(new Notification.Action.Builder(null, "Stop", stop).build());
                }
            }
            nm.notify(ID, b.build());
        } catch (Exception ignored) { android.util.Log.w("front.shell", "the notice was not posted", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /** Android 16 (API 36): the progress-centric style, reached by name (the apps are built against API 35) */
    static boolean progressStyle(Notification.Builder b, int done, int total) {
        if (Build.VERSION.SDK_INT < 36) return false;
        try {
            Class<?> ps = Class.forName("android.app.Notification$ProgressStyle");
            Object s = ps.getConstructor().newInstance();
            if (total > 0) ps.getMethod("setProgress", int.class).invoke(s, Math.round(100f * Math.min(done, total) / total));   /* the style's own length is 100 */
            else ps.getMethod("setProgressIndeterminate", boolean.class).invoke(s, true);
            b.getClass().getMethod("setStyle", Notification.Style.class).invoke(b, s);
            return true;
        } catch (Throwable t) { return false; }
    }

    void listen() {
        if (stopper != null) return;
        BroadcastReceiver r = stopper = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) { page.call("window.MeridianSteps&&MeridianSteps.stop&&MeridianSteps.stop()"); }
        };
        IntentFilter f = new IntentFilter(stopAction);
        if (Build.VERSION.SDK_INT >= 33) act.registerReceiver(r, f, Context.RECEIVER_NOT_EXPORTED); else act.registerReceiver(r, f);
    }

    /** the activity ends: its receiver goes, and so does a notification of a run still shown */
    public void close() {
        try { if (stopper != null) act.unregisterReceiver(stopper); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        stopper = null;
    }

    void cancel() {
        NotificationManager nm = (NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(ID);
    }
}
