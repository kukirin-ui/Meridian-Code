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
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;

import meridian.bus.link.BoundedCalls;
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
    /** the same call without a deadline of its own, for langAsync, which bounds it with LANG_MS on LANG_CALL */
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
        final String args = json == null ? "{}" : json;
        /* 2026-12-13 a search or a draw the page waits for (it is blocked while a bridge call runs) gets SEARCH_MS: past it the
           page goes on without it and the call finishes in Core on its own. Writes are never cut short. */
        if ("query".equals(op) || "rank".equals(op)) {
            return BoundedCalls.call(MIND, () -> {
                Bundle b = call("mind." + op, "mind", null, args);
                return b == null || b.getString("v") == null ? "" : b.getString("v");
            }, SEARCH_MS, MIND_BUSY, "");
        }
        Bundle b = call("mind." + op, "mind", null, args);
        return b == null || b.getString("v") == null ? "" : b.getString("v");
    }
    static final long SEARCH_MS = 1500;
    static final String MIND_BUSY = "{\"ok\":false,\"busy\":true,\"why\":\"Core is busy: the page did not wait\"}";
    /* 2026-12-14 bounded: at most two searches run and four wait; the rest answer busy at once (BoundedCalls) instead of a
       new thread each while Core is slow. */
    private static final ExecutorService MIND = BoundedCalls.lane("meridian-mind-call", 2, 2, 4);   /* core 2: a pool grows past core only when its queue is full */
    /* translations, one at a time in order; a page that asks for more than sixteen at once gets busy for the rest */
    private static final ExecutorService LANG = BoundedCalls.lane("meridian-lang", 1, 1, 16);
    static final String LANG_BUSY = "{\"ok\":false,\"busy\":true,\"why\":\"Translator is busy: try again\"}";
    /* 2026-12-14 the call behind one translation has LANG_MS: a Core that never answers no longer holds the one LANG thread,
       so the translations behind it are not stuck for good (the late call finishes in Core on its own) */
    private static final ExecutorService LANG_CALL = BoundedCalls.lane("meridian-lang-call", 1, 2, 2);
    static final long LANG_MS = 120_000;
    static final String LANG_LATE = "{\"ok\":false,\"why\":\"Translator did not answer in time\"}";

    /**
     * 3.0.00: Core · Translator (window.MeridianLang, shared/web/meridian-lang.js). op: status, prepare, translate, detect;
     * json: the arguments. "" when Core did not answer (not installed, older Core): the app then shows the text as it is.
     */
    @JavascriptInterface public String lang(String op, String json) { return lang(op, json, false); }
    private String lang(String op, String json, boolean waiting) {
        if (op == null || !op.matches("[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown Translator method\"}";
        String v = json == null ? "{}" : json;
        if (waiting) {
            final String args = v;
            return BoundedCalls.call(LANG_CALL, () -> {
                Bundle b = callWaiting("lang." + op, "lang", args);
                return b == null || b.getString("v") == null ? "" : b.getString("v");
            }, LANG_MS, LANG_LATE, "");
        }
        Bundle b = call("lang." + op, "lang", null, v);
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

    /** One ask for a rule Core already decides. method is "engine.<name>". "" when Core did not answer. */
    @JavascriptInterface public String call(String method, String json) {
        /* engine.* (the engine's rules) and fixer.* (the read-only guard): the page asks Core, Core's station answers */
        if (method == null || !method.matches("(engine|fixer)\\.[a-z]{1,16}")) return "{\"ok\":false,\"why\":\"unknown method\"}";
        Bundle b = call(method, method.substring(0, method.indexOf('.')), null, json == null ? "{}" : json);
        return b == null || b.getString("v") == null ? "" : b.getString("v");
    }

    /**
     * 3.0.00: the same, without holding the page: Core answers on a background thread and the answer comes back through
     * window.__meridianLang(id, answer). A translation takes about a second per paragraph; the page keeps working meanwhile.
     */
    @JavascriptInterface public void langAsync(final String op, final String json, final String id) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,40}")) return;
        if (!BoundedCalls.start(LANG, () -> langReply(id, lang(op, json, true)))) langReply(id, LANG_BUSY);
    }
    private void langReply(final String id, final String r) {
        web.post(new Runnable() { public void run() {
            try { web.evaluateJavascript("window.__meridianLang&&window.__meridianLang(" + Port.quote(id) + "," + Port.quote(r) + ")", null); } catch (Throwable t) { android.util.Log.w("bus.link", "the translation answer did not reach the page", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        } });
    }

    /* 3.0.00: the castle of mirrors. Core's knowledge is one read-only shared memory region (MindService); this app maps it
       and reads it in place, no copy kept. The binding is released as soon as the region is mapped, so this app never keeps
       Core running; the mapping stays valid on its own. 3.0.12: bound in the background, never waited for: the table is ""
       until the region is mapped, and after a binding that failed or took too long the next try waits a minute. */
    private static Object mirrorMem;                 /* android.os.SharedMemory (API 27+) */
    private static java.nio.ByteBuffer mirrorBuf;

    /**
     * The hall of mirrors' table: {"version": v, "sections": {"cards": 3, "fixes": 7, ...}} (each section's own version), read
     * under Core's sequence lock (meridian.bus.ports.MirrorLayout, the one layout Core writes). want: the version tlm.mind
     * announced (0 = any): when the mapped region is older (Core restarted and made a new one), the region is fetched again.
     * "" when there is no Core, no mirror yet, or Android is older than 8.1.
     */
    @JavascriptInterface public String mirrorIndex(String want) {
        if (android.os.Build.VERSION.SDK_INT < 27) return "";
        int w = 0;
        try { w = Integer.parseInt(want == null ? "0" : want.trim()); } catch (NumberFormatException e) { w = 0; }
        synchronized (Data.class) {
            if (mirrorBuf == null || (w > 0 && mirrorBuf.getInt(8) < w)) { mapMirror(); if (mirrorBuf == null) return ""; }
            String index = meridian.bus.ports.MirrorLayout.index(mirrorBuf);
            int version = packVersion(index);
            if (version >= 0 && version != mirrorPackExpectedVersion) {
                mirrorPackExpectedVersion = version;
                mirrorPackLoadedVersion = -1;
                mirrorPackJson = null;
                mirrorPackLoading = false;
                schedulePackSectionLocked(version, web);
            }
            return index;
        }
    }

    /** The 7.5 MB pack is copied from shared memory on a worker; the page gets a cached one-shot result. */
    @JavascriptInterface public String mirrorSection(String name) {
        if ("pack".equals(name)) {
            String cached = mirrorPackJson;
            int expected = mirrorPackExpectedVersion;
            if (cached != null && expected >= 0 && mirrorPackLoadedVersion == expected) {
                synchronized (Data.class) {
                    if (mirrorPackJson == cached && mirrorPackLoadedVersion == expected) {
                        mirrorPackJson = null;
                        mirrorPackLoadedVersion = -1;
                    }
                }
                return cached;
            }
            synchronized (Data.class) {
                if (mirrorBuf != null && mirrorPackExpectedVersion >= 0 && !mirrorPackLoading &&
                    mirrorPackLoadedVersion != mirrorPackExpectedVersion) {
                    schedulePackSectionLocked(mirrorPackExpectedVersion, web);
                }
            }
            return "";
        }
        synchronized (Data.class) { return mirrorBuf == null ? "" : meridian.bus.ports.MirrorLayout.section(mirrorBuf, name); }
    }

    private static int packVersion(String index) {
        try {
            JSONObject root = new JSONObject(index);
            JSONObject sections = root.optJSONObject("sections");
            return sections == null ? -1 : sections.optInt("pack", -1);
        } catch (Throwable t) { return -1; }
    }

    /* Called with Data.class held. MirrorLayout.section can copy megabytes, so it never runs on the WebView bridge thread. */
    private static void schedulePackSectionLocked(final int version, final WebView target) {
        if (mirrorPackLoading || mirrorBuf == null) return;
        final java.nio.ByteBuffer source = mirrorBuf;
        mirrorPackLoading = true;
        try {
            MIRROR_SECTION.execute(new Runnable() {
                public void run() {
                    String value = "";
                    for (int attempt = 0; attempt < 3; attempt++) {
                        synchronized (Data.class) {
                            if (mirrorBuf != source || mirrorPackExpectedVersion != version) break;
                            if (packVersion(meridian.bus.ports.MirrorLayout.index(source)) == version)
                                value = meridian.bus.ports.MirrorLayout.section(source, "pack");
                            if (value != null && value.length() > 0) {
                                mirrorPackJson = value;
                                mirrorPackLoadedVersion = version;
                                break;
                            }
                        }
                        try { Thread.sleep(120L); }
                        catch (InterruptedException e) { Thread.currentThread().interrupt(); break; }
                    }
                    boolean ready;
                    synchronized (Data.class) {
                        if (mirrorBuf == source && mirrorPackExpectedVersion == version) mirrorPackLoading = false;
                        ready = mirrorBuf == source && mirrorPackExpectedVersion == version &&
                            mirrorPackLoadedVersion == version && mirrorPackJson != null;
                    }
                    if (ready && target != null) MAIN.post(new Runnable() {
                        public void run() {
                            try { target.evaluateJavascript("window.dispatchEvent(new Event('meridian-pack-ready'))", null); }
                            catch (Throwable t) { }
                        }
                    });
                }
            });
        } catch (RejectedExecutionException e) { mirrorPackLoading = false; }
    }

    private static volatile String mirrorPackJson;
    private static volatile int mirrorPackExpectedVersion = -1, mirrorPackLoadedVersion = -1;
    private static boolean mirrorPackLoading;             /* guarded by Data.class */
    private static final long MIRROR_BIND_MS = 3000, MIRROR_RETRY_MS = 60000;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService MIRROR = Executors.newSingleThreadExecutor(new ThreadFactory() {
        public Thread newThread(Runnable r) { Thread t = new Thread(r, "meridian-mirror"); t.setDaemon(true); return t; }
    });
    private static final ExecutorService MIRROR_SECTION = Executors.newSingleThreadExecutor(new ThreadFactory() {
        public Thread newThread(Runnable r) { Thread t = new Thread(r, "meridian-mirror-section"); t.setDaemon(true); return t; }
    });
    private static Binding mirrorBinding;            /* the binding under way, or null; guarded by Data.class */
    private static long mirrorFailedAt = -MIRROR_RETRY_MS;

    /** Starts mapping Core's region in the background, unless a binding is under way or the last one failed within a minute. Holds Data.class. */
    private void mapMirror() {
        if (mirrorBinding != null || SystemClock.uptimeMillis() - mirrorFailedAt < MIRROR_RETRY_MS) return;
        final Binding b = new Binding(ctx, web);
        mirrorBinding = b;
        MAIN.post(new Runnable() { public void run() { b.start(); } });
    }

    /** One binding to MindService: connected, it fetches the region on the mirror thread and lets go; anything else ends it as failed. */
    private static final class Binding implements ServiceConnection {
        private final Context ctx;
        private final WebView web;
        private boolean bound, over;                 /* main thread only */
        private final Runnable late = new Runnable() { public void run() { end(false); } };

        Binding(Context c, WebView w) { ctx = c; web = w; }

        void start() {
            try { bound = ctx.bindService(new Intent().setComponent(new ComponentName("com.meridian.core", meridian.bus.ports.MirrorLayout.SERVICE)), this, Context.BIND_AUTO_CREATE); }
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
            if (ok && web != null) try { web.evaluateJavascript("window.dispatchEvent(new Event('meridian-mirror-ready'))", null); } catch (Throwable t) { }
        }

        /** mirror thread: asks MindService for the region and maps it read-only; true when it is Core's region */
        private static boolean fetch(IBinder service) {
            android.os.Parcel d = android.os.Parcel.obtain(), r = android.os.Parcel.obtain();
            try {
                d.writeInterfaceToken(meridian.bus.ports.MirrorLayout.DESC);
                service.transact(meridian.bus.ports.MirrorLayout.GET_MIRROR, d, r, 0);
                r.readException();
                if (r.readInt() != 1) return false;
                android.os.SharedMemory m = r.readParcelable(android.os.SharedMemory.class.getClassLoader());
                if (m == null) return false;
                java.nio.ByteBuffer b = m.mapReadOnly();
                b.order(java.nio.ByteOrder.LITTLE_ENDIAN);
                if (b.getInt(0) != meridian.bus.ports.MirrorLayout.MAGIC) { m.close(); return false; }
                synchronized (Data.class) {
                    if (mirrorMem != null) { try { ((android.os.SharedMemory) mirrorMem).close(); } catch (Throwable t) { } }
                    mirrorMem = m; mirrorBuf = b;
                    mirrorPackJson = null; mirrorPackExpectedVersion = -1; mirrorPackLoadedVersion = -1; mirrorPackLoading = false;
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
