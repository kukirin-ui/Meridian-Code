package meridian.phone.termuxjobs;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.ref.WeakReference;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/**
 * The page's Termux bridge, written in Java from the old Chat app's smali (MainActivity$Deck: startJob, jobStatus,
 * cancelJob, termuxCheck, termuxLinked, askTermuxPermission, openTermux, openInTermux, markLinked, termuxBattery;
 * MainActivity: c, h, K, L, M, B, E, P, Q, R, p, w, x; the runnables m, r, s, t(1), L, i(2); TermuxResult). Behaviour
 * kept; what decides is PageJob (tested on the JVM); this file is only the Android calls around it.
 *
 * The shell registers it with webView.addJavascriptInterface(bridge, name) under the same name the old Deck had and
 * forwards onRequestPermissionsResult(7, ...) to {@link #permissionResult}. The manifest declares {@link Result} as a
 * receiver (not exported) and the com.termux.permission.RUN_COMMAND permission.
 */
public final class TermuxBridge {
    public static final String RESULT_ACTION = "com.meridian.deck.TERMUX_RESULT", PING_ACTION = "com.meridian.deck.TERMUX_PING";
    public static final String PERMISSION = "com.termux.permission.RUN_COMMAND";
    public static final int PERMISSION_REQUEST = 7;

    /** the old static state: one job for the app, and the last Termux notice while no page is up */
    static final PageJob JOB = new PageJob();
    static volatile ServerSocket socket;
    static volatile int pingGen = 0;
    static volatile String lastKind = "unknown", lastText = "";
    static volatile WeakReference<TermuxBridge> current = new WeakReference<>(null);
    /** the receiver the manifest declares (the app names it; Result or a subclass of it) */
    public static volatile Class<? extends BroadcastReceiver> receiver = Result.class;

    final Activity act; final WebView web; final Handler ui = new Handler(Looper.getMainLooper());
    final SecureRandom random = new SecureRandom();
    /** x: the prompt was shown once; y: a prompt is up; A: open Termux once the prompt is answered */
    boolean asked = false, prompting = false;
    public boolean openAfterPermission = false;

    public TermuxBridge(Activity act, WebView web) { this.act = act; this.web = web; current = new WeakReference<>(this); }

    /* ------------------------------------------------------------------ the page's calls */

    @JavascriptInterface public String startJob(String cmd) {
        String no = PageJob.refuse(cmd);
        if (no != null) return no;                       // the old app returned the reason itself
        if (!installed()) { synchronized (JOB.lock) { JOB.out = PageJob.MISSING; JOB.code = 1; JOB.done = true; } return "missing"; }
        if (!linked()) return "setup";
        synchronized (JOB.lock) {
            JOB.releaseIfReady();
            if (JOB.busy) return "busy";
            JOB.busy = true;
        }
        run(cmd);                                        // on the bridge's own thread, as before
        return "ok";
    }

    @JavascriptInterface public String jobStatus() {
        if (!JOB.owns("legacy", JOB.gen)) return "{\"done\":true,\"out\":\"No legacy Termux job is owned by this page.\",\"code\":1}";
        try { return JOB.status(); } catch (Exception e) { return "{\"done\":true,\"out\":\"status error\",\"code\":1}"; }
    }

    @JavascriptInterface public String startOwnedJob(String owner, String cmd) {
        if (!PageJob.validOwner(owner)) return "{\"ok\":false,\"why\":\"owner\"}";
        String no = PageJob.refuse(cmd);
        if (no != null) return "{\"ok\":false,\"why\":" + PageJob.json(no) + "}";
        if (!installed()) return "{\"ok\":false,\"why\":\"missing\"}";
        if (!linked()) return "{\"ok\":false,\"why\":\"setup\"}";
        synchronized (JOB.lock) {
            JOB.releaseIfReady();
            if (JOB.busy) return "{\"ok\":false,\"why\":\"busy\"}";
            JOB.busy = true;
        }
        int generation = run(cmd, owner);
        return "{\"ok\":true,\"id\":\"" + generation + "\"}";
    }

    @JavascriptInterface public String jobStatusOwned(String owner, String rawId) {
        int generation;
        try { generation = Integer.parseInt(rawId); } catch (Exception e) { return "{\"done\":true,\"out\":\"invalid job id\",\"code\":1}"; }
        if (!JOB.mayRead(owner, generation)) return "{\"done\":true,\"out\":\"This page no longer owns that Termux job.\",\"code\":1}";
        try { return JOB.status(); } catch (Exception e) { return "{\"done\":true,\"out\":\"status error\",\"code\":1}"; }
    }

    @JavascriptInterface public String cancelOwnedJob(String owner, String rawId) {
        int generation;
        try { generation = Integer.parseInt(rawId); } catch (Exception e) { return "none"; }
        synchronized (JOB.lock) {
            if (!JOB.owns(owner, generation) || JOB.done) return "none";
        }
        boolean sent = send(intent(PageJob.KILL, true));
        if (!sent) return "none";
        synchronized (JOB.lock) {
            if (JOB.owns(owner, generation)) { JOB.stopped(generation, owner); closeSocket(); }   /* a newer job keeps its own line */
        }
        return "ok";
    }

    @JavascriptInterface public String cancelJob() {
        int g = JOB.gen;
        synchronized (JOB.lock) { if (!JOB.owns("legacy", g) || JOB.done) return "none"; }
        boolean sent = send(intent(PageJob.KILL, true));
        if (!sent) return "none";
        synchronized (JOB.lock) { if (JOB.stopped(g, "legacy")) closeSocket(); }
        return "ok";
    }

    /** the old Deck.bond: missing, setup, ask (and the permission prompt), or termux */
    public String bond() {
        if (!installed()) return "missing";
        if (!linked()) return "setup";
        if (!allowed()) { ask(false); return "ask"; }
        return "termux";
    }

    @JavascriptInterface public String termuxCheck() {
        if (!installed()) { notice("missing", ""); return "missing"; }
        if (!linked()) { notice("setup", ""); return "setup"; }
        if (!allowed()) { notice("permission", ""); return "permission"; }
        final int ping = ++pingGen; lastKind = "checking";
        Intent i = intent(PageJob.PING, true);
        Intent back = new Intent(act, receiver).setAction(PING_ACTION).putExtra("ping", ping);
        i.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", PendingIntent.getBroadcast(act, 990, back, flags()));
        if (!send(i)) { notice("asleep", ""); return "asleep"; }
        ui.postDelayed(() -> { if (ping == pingGen && "checking".equals(lastKind)) notice("timeout", ""); }, 8000);
        return "checking";
    }

    @JavascriptInterface public String termuxLinked() { return linked() ? "1" : "0"; }

    @JavascriptInterface public String askTermuxPermission() {
        if (!installed()) return "missing";
        return ask(true) ? "granted" : "asked";
    }

    @JavascriptInterface public void openTermux() { openTermuxApp(); }

    @JavascriptInterface public String openInTermux(String cmd) {
        if (!installed()) return "missing";
        if (PageJob.refuse(cmd) != null) return "refused";
        boolean sent = false;
        if (!allowed()) { ask(false); tell("permission", ""); }
        else { sent = send(intent(PageJob.visible(cmd), false)); openTermuxApp(); }
        return sent ? "ok" : "asleep";
    }

    /** firstConnect (and the runnable V): the setup command goes to the clipboard, a short note is shown, and Termux
     *  opens; without the permission it is asked first and Termux opens once it is answered */
    @JavascriptInterface public String firstConnect(final String setup, final String note) {
        if (!installed()) return "missing";
        if (setup == null || setup.length() == 0 || setup.length() > 2000) return "refused";
        act.runOnUiThread(() -> {
            try { android.content.ClipboardManager c = (android.content.ClipboardManager) act.getSystemService("clipboard"); if (c != null) c.setPrimaryClip(android.content.ClipData.newPlainText("meridian", setup)); } catch (Exception e) { /* no clipboard: the note still shows */ }
            if (note != null && note.length() > 0 && note.length() < 400) android.widget.Toast.makeText(act, note, android.widget.Toast.LENGTH_LONG).show();
            if (allowed()) { openTermuxApp(); return; }
            openAfterPermission = true;
            if (ask(true)) { openAfterPermission = false; openTermuxApp(); }
        });
        return allowed() ? "open" : "asked";
    }

    @JavascriptInterface public void markLinked() { setLinked(true); }

    /** the family's one link line (PageJob.linkLine), bringing the owner back to this app */
    @JavascriptInterface public String linkLine() { return PageJob.linkLine(act.getPackageName() + "/" + act.getClass().getName()); }

    /** the battery page of Termux, so the owner can let it run unrestricted */
    @JavascriptInterface public void termuxBattery() {
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS").setData(Uri.parse("package:com.termux")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { /* a missing settings page is not a crash */ }
        });
    }

    /** Deck.run: one command, its answer when it ends (up to 25 s), on the caller's thread; the files calls use it */
    public String runNow(String cmd) {
        if (!installed()) return PageJob.RUN_MISSING;
        String no = PageJob.refuse(cmd);
        if (no != null) return no.concat("\nexit 1");
        synchronized (JOB.lock) { JOB.releaseIfReady(); if (JOB.busy) return PageJob.RUN_BUSY; JOB.busy = true; }
        try { run(cmd); return JOB.waitOut(25000); } finally { JOB.busy = false; }
    }

    /** onCreate: a linked Termux whose command permission is off gets the prompt at start */
    public void askAtStart() { if (installed() && linked()) ask(false); }

    /** the activity's onRequestPermissionsResult for request 7 */
    public void permissionResult() {
        prompting = false;
        if (openAfterPermission) { openAfterPermission = false; openTermuxApp(); return; }
        notice(allowed() ? "unknown" : "permission", "");
    }

    /** the page asks for the last notice when it comes up */
    public void replayNotice() { notice(lastKind, lastText); }

    /* ------------------------------------------------------------------ c: one job */

    void run(String cmd) { run(cmd, "legacy"); }

    int run(String cmd, String owner) {
        int g = JOB.begin(owner);
        if (!allowed()) {
            ask(false); tell("permission", "");
            synchronized (JOB.lock) { JOB.end(PageJob.PERMISSION_OFF, 1); }
            return g;
        }
        JOB.started = false; JOB.token = PageJob.token(random);
        int port = 0;
        try {
            ServerSocket old = socket; socket = null; if (old != null) try { old.close(); } catch (Exception e) { /* the old port is already closed */ }
            final ServerSocket ss = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            socket = ss;
            new Thread(() -> read(ss), "meridian-termux-live").start();
            port = ss.getLocalPort();
        } catch (Exception e) { /* no live port: the result still comes back */ }
        String script = PageJob.script(cmd, port, JOB.token, "MERIDIAN_RUN_" + PageJob.token(random));
        Intent i = intent(script, true);
        Intent back = new Intent(act, receiver).setAction(RESULT_ACTION).putExtra("gen", g);
        i.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", PendingIntent.getBroadcast(act, 1000 + g % 50, back, flags()));
        final int p = port;
        if (send(i)) { if (p > 0) ui.postDelayed(() -> { if (JOB.timeout(g)) tell("timeout", ""); }, 20000); return g; }
        openTermuxApp();
        try { Thread.sleep(1200); } catch (InterruptedException e) { /* the pause can be cut short */ }
        if (send(i)) {
            act.runOnUiThread(this::backToFront);
            if (p > 0) ui.postDelayed(() -> { if (JOB.timeout(g)) tell("timeout", ""); }, 20000);
            return g;
        }
        act.runOnUiThread(this::backToFront);
        synchronized (JOB.lock) { JOB.end(PageJob.ASLEEP, 1); }
        return g;
    }

    /** t(1): connections to the job's socket; only one that starts with the token is read */
    static void read(ServerSocket ss) {
        PageJob.Live live = JOB.new Live();
        while (socket == ss && !ss.isClosed()) {
            Socket s;
            try { s = ss.accept(); } catch (Exception e) { return; }
            try (BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8))) {
                s.setSoTimeout(10_000); boolean ours = live.first(r.readLine()); if (!ours) continue;   /* a stranger who says nothing does not hold the line */
                s.setSoTimeout(0);
                if (!"ok".equals(lastKind)) lastKind = "ok";
                String l;
                while ((l = r.readLine()) != null) live.line(l, android.os.SystemClock.uptimeMillis());
                live.end();
            } catch (Exception e) { /* the line ended: the result comes in later */
            } finally { try { s.close(); } catch (Exception e) { /* the line is already closed */ } }
        }
    }

    static void closeSocket() { ServerSocket s = socket; if (s != null) try { s.close(); } catch (Exception e) { /* the port is already closed */ } }

    /* ------------------------------------------------------------------ Android around it */

    /** Q */
    static Intent intent(String script, boolean background) {
        Intent i = new Intent();
        i.setClassName("com.termux", "com.termux.app.RunCommandService");
        i.setAction("com.termux.RUN_COMMAND");
        i.putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash");
        i.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-lc", script });
        i.putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home");
        i.putExtra("com.termux.RUN_COMMAND_BACKGROUND", background);
        i.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0");
        return i;
    }

    static int flags() { return Build.VERSION.SDK_INT >= 31 ? 0xa000000 : 0x8000000; }

    /** K: only a linked Termux is sent commands */
    boolean send(Intent i) {
        if (!linked()) return false;
        try { act.startService(i); return true; } catch (Exception e) { return false; }
    }

    /** P */
    boolean installed() { try { act.getPackageManager().getPackageInfo("com.termux", 0); return true; } catch (Exception e) { return false; } }

    /** w */
    boolean allowed() { return act.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED; }

    /** x and L: the owner linked Termux (allow-external-apps set) */
    boolean linked() { try { return prefs().getBoolean("linked", false); } catch (Exception e) { return false; } }
    void setLinked(boolean on) { try { prefs().edit().putBoolean("linked", on).apply(); } catch (Exception e) { /* no storage: the link flag is not kept */ } }
    SharedPreferences prefs() { return act.getSharedPreferences("meridian_link", 0); }

    /** p and r(1): true when allowed; else the prompt (or, once denied for good, the app's settings page) */
    boolean ask(final boolean settingsWhenDenied) {
        if (allowed()) return true;
        act.runOnUiThread(() -> {
            try {
                if (prompting) return;
                if (settingsWhenDenied && asked && !act.shouldShowRequestPermissionRationale(PERMISSION)) {
                    act.startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS").setData(Uri.parse("package:" + act.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                }
                asked = true; prompting = true;
                act.requestPermissions(new String[] { PERMISSION }, PERMISSION_REQUEST);
            } catch (Exception e) { /* no prompt: the caller already says permission */ }
        });
        return false;
    }

    /** R */
    void openTermuxApp() {
        try {
            Intent i = act.getPackageManager().getLaunchIntentForPackage("com.termux");
            if (i == null) return;
            i.addFlags(0x10010000);
            act.startActivity(i);
        } catch (Exception e) { /* Termux did not open: the caller already knows */ }
    }

    /** i(2): Chat back in front after Termux was woken */
    void backToFront() { try { act.startActivity(new Intent(act, act.getClass()).addFlags(0x20030000)); } catch (Exception e) { /* the activity is gone: the job still runs */ } }

    /** M */
    void notice(String kind, String text) {
        lastKind = kind; lastText = text == null ? "" : text;
        final String js = PageJob.notice(lastKind, lastText);
        act.runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    /** B: a notice from anywhere; kept for the page when none is up */
    static void tell(String kind, String text) {
        TermuxBridge b = current.get();
        if (b != null) b.notice(kind, text); else { lastKind = kind; lastText = text; }
    }

    /** E: a ping's answer */
    static void pinged(int ping, String status, String text) {
        if (ping != pingGen) return;
        TermuxBridge b = current.get();
        Boolean link = PageJob.linkAfter(status);
        if (b != null && link != null) b.setLinked(link);
        String told = b != null ? PageJob.told(status) : status;
        if (b != null) b.notice(told, text); else { lastKind = told; lastText = text; }
    }

    /** TermuxResult: Termux's answer to a job or a ping */
    public static class Result extends BroadcastReceiver {
        @Override public void onReceive(Context ctx, Intent in) {
            Bundle b = in.getBundleExtra("result");
            if (b == null) b = in.getBundleExtra("com.termux.RUN_COMMAND_RESULT_BUNDLE");
            int err = b != null && b.containsKey("err") ? b.getInt("err", -1) : -1;
            String errmsg = b != null ? b.getString("errmsg", "") : "";
            if (errmsg == null) errmsg = "";
            String kind = PageJob.refusalKind(errmsg);
            int ping = in.getIntExtra("ping", -1);
            if (ping >= 0) {
                if (err != -1) { pinged(ping, kind, errmsg); return; }
                String out = b == null ? "" : b.getString("stdout", "");
                pinged(ping, PageJob.pingStatus(err, errmsg, out), out == null ? "" : out);
                return;
            }
            int gen = in.getIntExtra("gen", -1);
            if (gen != JOB.gen) return;
            if (err != -1) tell(kind, errmsg);
            String stdout = b == null ? null : b.getString("stdout", ""), stderr = b == null ? null : b.getString("stderr", "");
            int code = b == null ? -1 : b.containsKey("exitCode") ? b.getInt("exitCode", -1) : b.getInt("exit_code", -1);
            String orig = b == null ? "0" : b.getString("stdout_original_length", "0");
            JOB.result(gen, err, errmsg, stdout, stderr, code, orig);
            synchronized (JOB.lock) { if (JOB.gen - gen <= 1) closeSocket(); }
        }
    }
}
