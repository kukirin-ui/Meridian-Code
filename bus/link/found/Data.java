// found: clean-meridian@5cc46d7 shared/java/port/com/meridian/port/Data.java, whole file (lines 1-401)
package com.meridian.port;

import android.content.ComponentName;
import android.content.ContentProviderClient;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.database.ContentObserver;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * 2.5.0: window.MeridianData in each of the four apps: the family's shared data in Meridian Core
 * (content://com.meridian.core.data, FamilyDataProvider; signature permission FAMILY_PREFS). Direct Binder calls, no polling:
 * a namespace the page watches calls window.__meridianData(namespace) when Core says it changed.
 * Every method answers "" (or "0") when Core is not installed, so each app keeps working alone.
 * 3.0.12: the page never waits on Core for long. Every call has a deadline and runs on a lane of its own (one worker
 * thread); a call past its deadline answers as if Core were not there and the lane rests a moment, so a Core that hangs
 * or is still starting costs the page one short wait, not one per call. The knowledge mirror is bound in the background.
 */
public final class Data {
    private static final Uri BASE = Uri.parse("content://com.meridian.core.data");
    private final WebView web;
    private final Context ctx;
    private final Set<String> watched = new HashSet<String>();

    Data(WebView w) { web = w; ctx = w.getContext().getApplicationContext(); }

    /** One worker thread for Core calls, a deadline per call, and a rest after a call that missed it. */
    private static final class Lane {
        private final ExecutorService worker;
        private final long deadlineMs, restMs;
        private volatile long restUntil;

        Lane(final String name, long deadlineMs, long restMs) {
            this.deadlineMs = deadlineMs; this.restMs = restMs;
            worker = Executors.newSingleThreadExecutor(new ThreadFactory() {
                public Thread newThread(Runnable r) { Thread t = new Thread(r, name); t.setDaemon(true); return t; }
            });
        }

        /** Core's answer, or null when Core is not there, failed, or did not answer within the deadline */
        Bundle ask(final Context ctx, final String method, final String ns, final Bundle x) {
            if (SystemClock.uptimeMillis() < restUntil) return null;
            Future<Bundle> f;
            try {
                f = worker.submit(new Callable<Bundle>() {
                    public Bundle call() {
                        ContentProviderClient c = ctx.getContentResolver().acquireUnstableContentProviderClient(BASE);
                        if (c == null) return null;
                        try { return c.call(method, ns, x); } catch (Throwable e) { return null; } finally { c.close(); }
                    }
                });
            } catch (Throwable e) { return null; }
            try { return f.get(deadlineMs, TimeUnit.MILLISECONDS); }
            catch (TimeoutException e) { f.cancel(false); restUntil = SystemClock.uptimeMillis() + restMs; return null; }
            catch (Throwable e) { return null; }
        }
    }
    /* reads and writes of rows and ports: quick in Core */
    private static final Lane DATA = new Lane("meridian-core-data", 300, 5000);
    /* Core's own work behind a call (the library, Mind, Translator, Auralis): a longer deadline, a lane of its own */
    private static final Lane WORK = new Lane("meridian-core-work", 3000, 10000);

    private Bundle call(String method, String ns, String k, String v) { return call(method, ns, k, v, null); }
    private Bundle call(String method, String ns, String k, String v, String t) {
        Bundle x = new Bundle();
        if (k != null) x.putString("k", k);
        if (v != null) x.putString("v", v);
        if (t != null) x.putString("t", t);
        return (method.indexOf('.') > 0 ? WORK : DATA).ask(ctx, method, ns, x);
    }
    /** the same call without a deadline, for a thread of its own that may wait (langAsync) */
    private Bundle callWaiting(String method, String ns, String v) {
        Bundle x = new Bundle();
        if (v != null) x.putString("v", v);
        try { return ctx.getContentResolver().call(BASE, method, ns, x); } catch (Throwable e) { return null; }
    }

    @JavascriptInterface public String available() { Bundle b = call("get", "meta", "ping", null); return b != null ? "1" : "0"; }
    @JavascriptInterface public String get(String ns, String k) { Bundle b = call("get", ns, k, null); return b == null || b.getString("v") == null ? "" : b.getString("v"); }
    @JavascriptInterface public String put(String ns, String k, String v) { return call("put", ns, k, v) != null ? "ok" : ""; }
    @JavascriptInterface public String del(String ns, String k) { return call("del", ns, k, null) != null ? "ok" : ""; }
    @JavascriptInterface public String list(String ns) { Bundle b = call("list", ns, null, null); return b == null || b.getString("v") == null ? "{}" : b.getString("v"); }
    @JavascriptInterface public String add(String ns, String v) { Bundle b = call("add", ns, null, v); return b == null || b.getString("k") == null ? "" : b.getString("k"); }
    /** 2026-11-16: the rows written after a cursor ({rows, next, more}); "" when Core does not know "since" (an older Core). */
    @JavascriptInterface public String since(String ns, String cursor) { Bundle b = call("since", ns, cursor == null ? "" : cursor, null); return b == null || b.getString("v") == null ? "" : b.getString("v"); }
    /** 2026-11-16: write only when the row's time is still t: {"ok":true,"t":..} or {"conflict":true,"v":..,"t":..}; "" when it could not ask. */
    @JavascriptInterface public String putIf(String ns, String k, String v, String t) {
        Bundle b = call("putif", ns, k, v, t == null ? "0" : t);
        if (b == null || b.getString("err") != null) return "";
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            if (b.getBoolean("ok", false)) { o.put("ok", true); o.put("t", b.getString("t")); }
            else if (b.getBoolean("conflict", false)) { o.put("conflict", true); o.put("t", b.getString("t")); if (b.getString("v") != null) o.put("v", b.getString("v")); }
            else return "";
            return o.toString();
        } catch (Throwable e) { return ""; }
    }
    /* Ports (docs/ports.json): Core checks every write (PortRules) and answers {"ok":true,"seq":n} or {"ok":false,"why":..} */
    @JavascriptInterface public String pub(String port, String json) { return portAnswer(call("pub", "port." + port, null, json)); }
    @JavascriptInterface public String send(String port, String json) { return portAnswer(call("send", "port." + port, null, json)); }
    @JavascriptInterface public String log(String port, String json) { return portAnswer(call("log", "port." + port, null, json)); }
    /** key: one entry of a cmd port (its key from list), "" for all of them */
    @JavascriptInterface public String take(String port, String key) { return portAnswer(call("take", "port." + port, key == null || key.length() == 0 ? null : key, null)); }
    private static String portAnswer(Bundle b) {
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            if (b == null) { o.put("ok", false); o.put("why", "Meridian Core did not answer"); }
            else if (b.getString("err") != null) { o.put("ok", false); o.put("why", "method".equals(b.getString("err")) ? "Meridian Core is older than this app: update Core" : b.getString("err")); }
            else { o.put("ok", b.getBoolean("ok", false)); if (b.getString("seq") != null) o.put("seq", Long.parseLong(b.getString("seq"))); }
            return o.toString();
        } catch (Throwable e) { return "{\"ok\":false}"; }
    }
    /**
     * 2026-11-17: the family's fix library in Core (window.MeridianLibrary, shared/web/meridian-library.js). op: put, search, get,
     * stats; json: the card or the arguments. Core answers JSON ({ok, ...} or {ok:false, why}). "" when Core did not answer (not
     * installed, not running), and {ok:false, old:true} when Core is older than the library: the page keeps the card in its queue.
     * One method for the four operations, because Core checks and shapes every answer itself.
     */
    @JavascriptInterface public String lib(String op, String json) {
        if (op == null || !op.matches("[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown library method\"}";
        Bundle b = call("lib." + op, "lib", null, json == null ? "" : json);
        if (b == null) return "";
        if (b.getString("v") == null) return "{\"ok\":false,\"old\":true,\"why\":\"Meridian Core is older than this app: update Core\"}";
        return b.getString("v");
    }
    /**
     * 3.0.00: Core's Mind (window.MeridianMind, shared/web/meridian-mind.js). op: put, query, outcome, trust, stats; json: the
     * arguments. Core answers JSON ({ok, ...} or {ok:false, why}); "" when Core did not answer (not installed, older Core).
     */
    @JavascriptInterface public String mind(String op, String json) {
        if (op == null || !op.matches("[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown Mind method\"}";
        Bundle b = call("mind." + op, "mind", null, json == null ? "{}" : json);
        return b == null || b.getString("v") == null ? "" : b.getString("v");
    }

    /**
     * 3.0.00: Core · Translator (window.MeridianLang, shared/web/meridian-lang.js). op: status, prepare, translate, detect;
     * json: the arguments. "" when Core did not answer (not installed, older Core): the app then shows the text as it is.
     */
    @JavascriptInterface public String lang(String op, String json) { return lang(op, json, false); }
    private String lang(String op, String json, boolean waiting) {
        if (op == null || !op.matches("[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown Translator method\"}";
        String v = json == null ? "{}" : json;
        Bundle b = waiting ? callWaiting("lang." + op, "lang", v) : call("lang." + op, "lang", null, v);
        return b == null || b.getString("v") == null ? "" : b.getString("v");
    }

    /**
     * 3.0.00 Auralis (Aurora's ears and voice, in Core): op "state", "say" {text}, "hush", "ptt" {down}, "stop" ...
     * Changing what Aurora learned, downloads and starting the microphone are Core's own (Core answers why not).
     * "" when Core did not answer (older Core): the page then uses Aurora's Termux engine as before.
     */
    /** Auralis: start listening (Core opens an invisible screen for a moment: Android starts the microphone only from the app in front) */
    @JavascriptInterface public String auralisListen() {
        try {
            android.content.Intent i = new android.content.Intent().setClassName("com.meridian.core", "com.meridian.core.auralis.AuralisStart");
            i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_NO_ANIMATION);
            web.getContext().startActivity(i); return "ok";
        } catch (Throwable t) { return ""; }
    }

    /**
     * 3.0.15 Auralis: Aurora's ears back on after an update or a restart, from this app while it is in front. Core gives a
     * PendingIntent only when you had listening on and it is off; this app sends it while visible (Android's exemption for a
     * while-in-use foreground service), so no screen opens. "" when Core has nothing to start (or is older).
     */
    @JavascriptInterface public String auralisResume() {
        try {
            Bundle b = call("auralis.resume", "auralis", null, "{}");
            if (b == null) return "";
            android.app.PendingIntent pi = b.getParcelable("pi");
            if (pi == null) return b.getString("v") == null ? "" : b.getString("v");
            pi.send();
            return "{\"ok\":true,\"act\":\"START\"}";
        } catch (Throwable t) { return ""; }
    }

    @JavascriptInterface public String auralis(String op, String json) {
        if (op == null || !op.matches("[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown Auralis method\"}";
        Bundle b = call("auralis." + op, "auralis", null, json == null ? "{}" : json);
        return b == null || b.getString("v") == null ? "" : b.getString("v");
    }

    /**
     * 3.0.00: the same, without holding the page: Core answers on a background thread and the answer comes back through
     * window.__meridianLang(id, answer). A translation takes about a second per paragraph; the page keeps working meanwhile.
     */
    @JavascriptInterface public void langAsync(final String op, final String json, final String id) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,40}")) return;
        new Thread(new Runnable() { public void run() {
            final String r = lang(op, json, true);
            web.post(new Runnable() { public void run() {
                try { web.evaluateJavascript("window.__meridianLang&&window.__meridianLang(" + Port.quote(id) + "," + Port.quote(r) + ")", null); } catch (Throwable t) { }
            } });
        } }, "meridian-lang").start();
    }

    /* 3.0.00: the castle of mirrors. Core's knowledge is one read-only shared memory region (MindService); this app maps it
       and reads it in place, no copy kept. The binding is released as soon as the region is mapped, so this app never keeps
       Core running; the mapping stays valid on its own. 3.0.12: bound in the background, never waited for: the table is ""
       until the region is mapped, and after a binding that failed or took too long the next try waits a minute. */
    private static Object mirrorMem;                 /* android.os.SharedMemory (API 27+) */
    private static java.nio.ByteBuffer mirrorBuf;

    /* 3.0.00: "pack" is the knowledge pack (in Core only); appended, never renumbered (Core's Mirror.SECTIONS) */
    private static final String[] SECTIONS = { "cards", "fixes", "lessons", "learned", "docs", "arms", "trust", "care", "pack" };
    /* the table holds 16 entries (Core's Mirror.TABLE). A section this app does not know yet (a newer Core appended it) is
       skipped, not a reason to read nothing: an older app keeps working with a newer Core */
    private static final int TABLE = 16;

    /**
     * The hall of mirrors' table: {"version": v, "sections": {"cards": 3, "fixes": 7, ...}} (each section's own version), read
     * under Core's sequence lock. want: the version tlm.mind announced (0 = any): when the mapped region is older (Core
     * restarted and made a new one), the region is fetched again. "" when there is no Core, no mirror yet, or Android is
     * older than 8.1.
     */
    @JavascriptInterface public String mirrorIndex(String want) {
        if (android.os.Build.VERSION.SDK_INT < 27) return "";
        int w = 0;
        try { w = Integer.parseInt(want == null ? "0" : want.trim()); } catch (NumberFormatException e) { w = 0; }
        synchronized (Data.class) {
            if (mirrorBuf == null || (w > 0 && mirrorBuf.getInt(8) < w)) { mapMirror(); if (mirrorBuf == null) return ""; }
            for (int tries = 0; tries < 8; tries++) {
                int s1 = mirrorBuf.getInt(4);
                if ((s1 & 1) == 1) { Thread.yield(); continue; }
                fence();
                if (mirrorBuf.capacity() < 528 || mirrorBuf.getInt(0) != 0x4D524433) return "";
                int version = mirrorBuf.getInt(8), n = mirrorBuf.getInt(12);
                if (version < 0 || n < 0 || n > TABLE) return "";
                StringBuilder b = new StringBuilder("{\"version\":").append(version).append(",\"sections\":{");
                boolean[] seen = new boolean[TABLE];
                for (int i = 0; i < n; i++) {
                    int e = 16 + i * 32, id = mirrorBuf.getInt(e), sv = mirrorBuf.getInt(e + 12);
                    if (id < 0 || id >= TABLE || seen[id] || sv < 0) return "";
                    seen[id] = true;
                    if (id >= SECTIONS.length) continue;
                    if (b.charAt(b.length() - 1) != '{') b.append(',');
                    b.append('"').append(SECTIONS[id]).append("\":").append(sv);
                }
                b.append("}}");
                fence();
                if (mirrorBuf.getInt(0) == 0x4D524433 && mirrorBuf.getInt(4) == s1) return b.toString();
            }
            return "";
        }
    }

    /** One section's JSON, read in place under the sequence lock; "" when it is not there or Core is writing for too long. */
    @JavascriptInterface public String mirrorSection(String name) {
        synchronized (Data.class) {
            if (mirrorBuf == null || name == null) return "";
            for (int tries = 0; tries < 8; tries++) {
                int s1 = mirrorBuf.getInt(4);
                if ((s1 & 1) == 1) { Thread.yield(); continue; }
                fence();
                if (mirrorBuf.capacity() < 528 || mirrorBuf.getInt(0) != 0x4D524433) return "";
                int n = mirrorBuf.getInt(12), off = -1, len = 0, crc = 0;
                if (n < 0 || n > TABLE || mirrorBuf.getInt(8) < 0) return "";
                boolean[] seen = new boolean[TABLE];
                for (int i = 0; i < n; i++) {
                    int e = 16 + i * 32, id = mirrorBuf.getInt(e), o = mirrorBuf.getInt(e + 4), l = mirrorBuf.getInt(e + 8), sv = mirrorBuf.getInt(e + 12);
                    if (id < 0 || id >= TABLE || seen[id] || sv < 0 || o < 528 || l < 0 || (long) o + (long) l > mirrorBuf.capacity()) return "";
                    seen[id] = true;
                    if (id < SECTIONS.length && SECTIONS[id].equals(name)) { off = o; len = l; crc = mirrorBuf.getInt(e + 16); }
                }
                if (off < 528 || len < 0 || (long) off + (long) len > mirrorBuf.capacity()) return "";
                byte[] p = new byte[len];
                java.nio.ByteBuffer view = mirrorBuf.duplicate(); view.position(off); view.get(p);
                fence();
                if (mirrorBuf.getInt(0) != 0x4D524433 || mirrorBuf.getInt(4) != s1) continue;
                /* the bytes are the section Core wrote only when their CRC32 matches the table's */
                java.util.zip.CRC32 c = new java.util.zip.CRC32(); c.update(p, 0, p.length);
                if ((int) c.getValue() == crc) return new String(p, java.nio.charset.StandardCharsets.UTF_8);
            }
            return "";
        }
    }

    /** A full memory barrier (ART emits one for a monitor enter and exit): the reader's side of Core's barriers. */
    private static final Object FENCE = new Object();
    private static int fenceTick;
    private static void fence() { synchronized (FENCE) { fenceTick++; } }

    private static final long MIRROR_BIND_MS = 3000, MIRROR_RETRY_MS = 60000;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService MIRROR = Executors.newSingleThreadExecutor(new ThreadFactory() {
        public Thread newThread(Runnable r) { Thread t = new Thread(r, "meridian-mirror"); t.setDaemon(true); return t; }
    });
    private static Binding mirrorBinding;            /* the binding under way, or null; guarded by Data.class */
    private static long mirrorFailedAt = -MIRROR_RETRY_MS;

    /** Starts mapping Core's region in the background, unless a binding is under way or the last one failed within a minute. Holds Data.class. */
    private void mapMirror() {
        if (mirrorBinding != null || SystemClock.uptimeMillis() - mirrorFailedAt < MIRROR_RETRY_MS) return;
        final Binding b = new Binding(ctx);
        mirrorBinding = b;
        MAIN.post(new Runnable() { public void run() { b.start(); } });
    }

    /** One binding to MindService: connected, it fetches the region on the mirror thread and lets go; anything else ends it as failed. */
    private static final class Binding implements ServiceConnection {
        private final Context ctx;
        private boolean bound, over;                 /* main thread only */
        private final Runnable late = new Runnable() { public void run() { end(false); } };

        Binding(Context c) { ctx = c; }

        void start() {
            try { bound = ctx.bindService(new Intent().setComponent(new ComponentName("com.meridian.core", "com.meridian.core.mind.MindService")), this, Context.BIND_AUTO_CREATE); }
            catch (Throwable t) { bound = false; }
            if (!bound) { end(false); return; }
            MAIN.postDelayed(late, MIRROR_BIND_MS);
        }

        public void onServiceConnected(ComponentName n, final IBinder service) {
            if (over) return;
            MAIN.removeCallbacks(late);
            try {
                MIRROR.execute(new Runnable() { public void run() {
                    final boolean ok = fetch(service);
                    MAIN.post(new Runnable() { public void run() { end(ok); } });
                } });
            } catch (Throwable t) { end(false); }
        }
        public void onServiceDisconnected(ComponentName n) { end(false); }
        public void onBindingDied(ComponentName n) { end(false); }
        public void onNullBinding(ComponentName n) { end(false); }

        /** main thread: lets go of the binding once, and lets the next mapping start (now, or in a minute after a failure) */
        private void end(boolean ok) {
            if (over) return;
            over = true;
            MAIN.removeCallbacks(late);
            if (bound) { try { ctx.unbindService(this); } catch (Throwable t) { } bound = false; }
            synchronized (Data.class) {
                if (mirrorBinding == this) mirrorBinding = null;
                mirrorFailedAt = ok ? -MIRROR_RETRY_MS : SystemClock.uptimeMillis();
            }
        }

        /** mirror thread: asks MindService for the region and maps it read-only; true when it is Core's region */
        private static boolean fetch(IBinder service) {
            android.os.Parcel d = android.os.Parcel.obtain(), r = android.os.Parcel.obtain();
            try {
                d.writeInterfaceToken("com.meridian.core.mind.IMind");
                service.transact(1, d, r, 0);
                r.readException();
                if (r.readInt() != 1) return false;
                android.os.SharedMemory m = r.readParcelable(android.os.SharedMemory.class.getClassLoader());
                if (m == null) return false;
                java.nio.ByteBuffer b = m.mapReadOnly();
                b.order(java.nio.ByteOrder.LITTLE_ENDIAN);
                if (b.getInt(0) != 0x4D524433) { m.close(); return false; }
                synchronized (Data.class) {
                    if (mirrorMem != null) { try { ((android.os.SharedMemory) mirrorMem).close(); } catch (Throwable t) { } }
                    mirrorMem = m; mirrorBuf = b;
                }
                return true;
            } catch (Throwable t) {
                return false;
            } finally {
                d.recycle(); r.recycle();
            }
        }
    }

    @JavascriptInterface public String clear(String ns) { return call("clear", ns, null, null) != null ? "ok" : ""; }

    @JavascriptInterface
    public String watch(final String ns) {
        synchronized (watched) { if (!watched.add(ns)) return "ok"; }
        try {
            ctx.getContentResolver().registerContentObserver(Uri.parse("content://com.meridian.core.data/" + ns), false,
                new ContentObserver(new Handler(Looper.getMainLooper())) {
                    @Override public void onChange(boolean self) {
                        try { web.evaluateJavascript("window.__meridianData&&window.__meridianData(" + Port.quote(ns) + ")", null); } catch (Throwable t) { }
                    }
                });
            return "ok";
        } catch (Throwable t) { synchronized (watched) { watched.remove(ns); } return ""; }
    }
}
