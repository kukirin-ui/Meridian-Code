package com.meridian.shell;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.lang.ref.WeakReference;
import meridian.front.shell.AssetOrigin;
import org.json.JSONObject;

/**
 * An app's engines without its screen (Parallel's Repair and Build). Core binds this service when another app asks for an
 * engine of an app that is closed (core/work EngineHost, bus/ports AskDesk) and lets go when the last ask is done. Only Core can
 * bind it (permission com.meridian.permission.CORE), and only while Core itself works in the foreground.
 *   the app is closed          a WebView without a window shows engine.html: the same engine files and the same storage. A
 *                              WebView that was never attached to a window counts as visible, so its timers keep their pace
 *   the app is in the back     its own page goes on working (needed()), as with a lease
 *   the app opens meanwhile    its page takes the new asks; this one only finishes what it has
 * What Core reads from the binder (ALIVE): which page answers now, a number that changes when that page is gone with what it
 * was doing, and why none can start. The Coder's question to the owner is a notification: Allow and Don't allow, or an answer.
 */
public final class EngineService extends Service {
    private static final String TAG = "MeridianEngines", PAGE = "engine.html", CH = "meridian-engines", ACTION = "com.meridian.engines.OWNER";
    public static final int ALIVE = IBinder.FIRST_CALL_TRANSACTION;
    private static final int NOTE = 7440, SHOWN = 3500;

    /* all on the main thread, except generation and why, which the binder reads */
    private static EngineService live;
    private static WeakReference<MainActivity> screen = new WeakReference<>(null);
    private static volatile int generation = 1;
    private static volatile String why = "";

    private WebView web;
    private BroadcastReceiver taps;
    private String open = "";
    private final Handler ui = new Handler(Looper.getMainLooper());

    /** the app's screen is there and its page takes the asks */
    static void screen(MainActivity a, WebView w) {
        screen = new WeakReference<>(a);
        if (live != null) live.aside(true);
    }
    /** the screen ends, and with it what its page was doing for another app */
    static void screenClosed(MainActivity a) {
        if (screen.get() != a) return;   /* a newer screen is there already */
        screen = new WeakReference<>(null);
        if (live == null) return;
        if (live.web == null) { generation++; live.start(); } else live.aside(false);
    }
    /** Core waits for an answer of this app: its page keeps working when the app is left */
    static boolean needed() { return live != null; }

    @Override public IBinder onBind(Intent i) {
        live = this; why = "";
        MainActivity a = screen.get();
        if (a == null) start(); else if (a.web != null) a.web.onResume();
        return new Binder() {
            @Override protected boolean onTransact(int code, Parcel in, Parcel out, int flags) throws android.os.RemoteException {
                if (code != ALIVE) return super.onTransact(code, in, out, flags);
                out.writeNoException(); out.writeInt(generation); out.writeString(why); return true;
            }
        };
    }
    @Override public boolean onUnbind(Intent i) { stopSelf(); return false; }
    @Override public void onDestroy() {
        if (live == this) live = null;
        end();
        MainActivity a = screen.get();
        if (a != null && !a.front && a.web != null && !com.meridian.port.Lease.held()) a.web.onPause();   /* nobody waits for its page any more */
        try { if (taps != null) unregisterReceiver(taps); } catch (RuntimeException e) { Log.w(TAG, "the receiver was gone already", e); }
        taps = null;
        super.onDestroy();
    }

    private void start() {
        try {
            web = new WebView(this);
            WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowContentAccess(false);
            web.setWebViewClient(new WebViewClient() {
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { Log.w(TAG, "the engines' page ended" + (d.didCrash() ? " with a fault" : ": Android took its memory")); why = "Android ended its engines to free memory."; end(); generation++; return true; }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }   /* it goes nowhere */
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return AssetOrigin.serve(v.getContext(), r); }
            });
            web.addJavascriptInterface(new Owner(), "MeridianEngineHost");
            com.meridian.port.Port.attach(web);
            CoreAsync.attach(web);
            if (!AssetOrigin.loadEngines(this, web, PAGE)) { why = "It has to be opened once after this update."; end(); }
        } catch (RuntimeException e) { Log.w(TAG, "the engines' page did not start", e); why = "Its page could not start."; end(); }
    }
    private void end() {
        WebView w = web; web = null; drop();
        if (w != null) { w.stopLoading(); w.destroy(); }
    }
    private void js(String code) { ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); }); }
    private void aside(boolean on) { js("window.MeridianReach&&MeridianReach.aside(" + on + ")"); }

    /* ---------- the owner's word, by a notification ---------- */
    private NotificationManager notes() { return (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE); }
    private void drop() { open = ""; NotificationManager n = notes(); if (n != null) n.cancel(NOTE); }

    /** window.MeridianEngineHost, on the engines' page only (front/parallel meridian-engine-host.js) */
    public final class Owner {
        /** may a question be shown: notifications allowed for the app, and this channel not switched off */
        @JavascriptInterface public String can() {
            NotificationManager n = notes(); if (n == null || !n.areNotificationsEnabled()) return "0";
            NotificationChannel c = channel(n); return c == null || c.getImportance() == NotificationManager.IMPORTANCE_NONE ? "0" : "1";
        }
        @JavascriptInterface public void ask(String id, String kind, String title, String text) { ui.post(() -> show(String.valueOf(id), "answer".equals(kind), String.valueOf(title), String.valueOf(text))); }
        @JavascriptInterface public void drop() { ui.post(EngineService.this::drop); }
    }
    private NotificationChannel channel(NotificationManager n) {
        NotificationChannel c = n.getNotificationChannel(CH);
        if (c != null) return c;
        c = new NotificationChannel(CH, "Questions from the engines", NotificationManager.IMPORTANCE_HIGH);
        c.setDescription("The Coder asks before every change while the app is closed");
        n.createNotificationChannel(c);
        return n.getNotificationChannel(CH);
    }
    private void show(String id, boolean answer, String title, String text) {
        NotificationManager n = notes(); if (n == null || web == null) return;
        listen(); channel(n); open = id;
        String cut = text.length() > SHOWN ? text.substring(0, SHOWN) + "\n… " + (text.length() - SHOWN) + " more characters. Don't allow, and open the app to see it whole." : text;
        Notification.Builder b = new Notification.Builder(this, CH).setSmallIcon(getApplicationInfo().icon).setContentTitle(title)
            .setContentText(text.isEmpty() ? "The Coder waits for you" : text.split("\n", 2)[0]).setStyle(new Notification.BigTextStyle().bigText(cut))
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true);
        if (answer) {
            Notification.Action.Builder a = new Notification.Action.Builder(null, "Answer", tap(id, "answer", 3, true)).addRemoteInput(new RemoteInput.Builder("text").setLabel("Your answer").build());
            b.addAction(locked(a).build());
        } else {
            b.addAction(locked(new Notification.Action.Builder(null, "Allow", tap(id, "yes", 1, false))).build());
            b.addAction(new Notification.Action.Builder(null, "Don't allow", tap(id, "no", 2, false)).build());
        }
        b.setDeleteIntent(tap(id, "no", 4, false));   /* swiped away is not allowed */
        try { n.notify(NOTE, b.build()); } catch (RuntimeException e) { Log.w(TAG, "the question could not be shown", e); said(id, false, ""); }
    }
    /** a change is allowed only by the one who can unlock the phone (Android 12 and newer ask for it; below, onReceive checks) */
    private static Notification.Action.Builder locked(Notification.Action.Builder a) { if (Build.VERSION.SDK_INT >= 31) a.setAuthenticationRequired(true); return a; }
    private PendingIntent tap(String id, String what, int code, boolean typed) {
        Intent i = new Intent(ACTION).setPackage(getPackageName()).putExtra("id", id).putExtra("what", what);
        return PendingIntent.getBroadcast(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | (typed && Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : typed ? 0 : PendingIntent.FLAG_IMMUTABLE));
    }
    private void listen() {
        if (taps != null) return;
        taps = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                String id = i.getStringExtra("id"), what = i.getStringExtra("what");
                if (id == null || !id.equals(open)) return;   /* an older question's button */
                KeyguardManager k = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
                if (!"no".equals(what) && k != null && k.isDeviceLocked()) return;
                Bundle t = RemoteInput.getResultsFromIntent(i); CharSequence s = t == null ? null : t.getCharSequence("text");
                said(id, "yes".equals(what), s == null ? "" : s.toString());
            }
        };
        IntentFilter f = new IntentFilter(ACTION);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(taps, f, Context.RECEIVER_NOT_EXPORTED); else registerReceiver(taps, f);
    }
    private void said(String id, boolean yes, String text) {
        drop(); js("window.__meridianOwner&&window.__meridianOwner(" + JSONObject.quote(id) + "," + yes + "," + JSONObject.quote(text) + ")");
    }
}
