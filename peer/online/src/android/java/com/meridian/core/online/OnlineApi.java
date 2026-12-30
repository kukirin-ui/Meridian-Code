package com.meridian.core.online;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.meridian.core.data.AskLine;
import com.meridian.core.settings.SettingsApi;
import com.meridian.core.work.WorkService;
import com.meridian.port.OwnerQuestion;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.json.JSONObject;

import meridian.kernel.json.Json;
import meridian.peer.online.GateServer;
import meridian.peer.online.PhoneTools;
import meridian.peer.online.TunnelScript;

/**
 * Meridian's tools for an agent outside this phone, in Core. Off until the owner switches it on, never on by itself after a restart,
 * and off again after the hours he chose. Core's page uses online.*: status, on { hours }, off, allow { id }, refuse { id }, revoke { grant }.
 *   who comes in        a notification with the number the sign-in page shows; the page has the same question
 *   what runs or changes   another notification with everything the agent sent; one question at a time, in their order
 *   the tools           the phone itself, from Core (PhoneTools says what may be, PhoneWork does it through Core's helper and Termux),
 *                       and Parallel's engines, by Core's desk (AskDesk: aurora.tools, aurora.tool); closed, Parallel starts without its screen
 */
public final class OnlineApi {
    private OnlineApi() { }

    private static final String TAG = "MeridianOnline", JOB = "online-tunnel-";
    private static final int COME = 7460, DO = 7461, ASKS = 7462, SAYS = 7463;   /* while one of the first three stands, nothing is touched (phone/elevation far.*) */
    private static final Handler UI = new Handler(Looper.getMainLooper());
    private static Context app;
    private static volatile GateServer gate; private static volatile Phone phone;
    private static volatile String job = "", last = "";
    private static OwnerQuestion come, act, asks, says;
    /** the newest words of an agent to the owner, for the page: id, client, text, at, question, a, b, and answer once he gave it */
    private static volatile Map<String, Object> letter; private static volatile CountDownLatch letterWaits; private static volatile String letterSaid; private static long letterAt = -60_000; private static final Object TELL = new Object();
    /** the question about a tool that is open now, for the page: id, client, tool, text; and its answer */
    private static volatile Map<String, Object> open; private static volatile Boolean said; private static volatile CountDownLatch waits;
    private static final Object ONE = new Object();   /* one question about a tool at a time */

    /** Online is switched on: an agent works on this phone, and the owner talks to it in its app */
    public static boolean on() { return gate != null; }

    public static synchronized void install(Context c) {
        app = c.getApplicationContext() != null ? c.getApplicationContext() : c;
        come = new OwnerQuestion(app, "meridian-online", "Agents from outside", "An online agent wants to use Meridian's tools", COME, "An agent wants to come in");
        act = new OwnerQuestion(app, "meridian-online-do", "What an outside agent wants to do", "Asked before anything runs or changes on this phone", DO, "An agent waits for you");
        asks = new OwnerQuestion(app, "meridian-online-asks", "Questions of an outside agent", "It needs you to decide something", ASKS, "An agent has a question");
        says = new OwnerQuestion(app, "meridian-online-says", "Messages of an outside agent", "It tells you what it did or found", SAYS, "An agent wrote to you");
    }
    /** an agent's words to the owner, over whatever he is using. A question waits for him, at most 20 minutes */
    private static Map<String, Object> tell(String client, Map<String, Object> a) throws InterruptedException {
        final CountDownLatch w = new CountDownLatch(1); final Map<String, Object> m = new LinkedHashMap<>(); final boolean q = "question".equals(a.get("kind"));
        synchronized (TELL) {
            if (letterWaits != null) return GateServer.said(false, "Not shown: your question is still open. Wait for its answer.");
            long now = SystemClock.elapsedRealtime(); if (now - letterAt < 10_000) return GateServer.said(false, "Not shown: ten seconds between two messages.");
            OwnerQuestion o = q ? asks : says; if (!o.can()) return GateServer.said(false, "Not shown: the owner switched these messages off.");
            GateServer g = gate; if (g == null || !g.isOpen()) return GateServer.said(false, "The access is closed.");
            letterAt = now; String id = "say-" + SystemClock.elapsedRealtimeNanos(), text = PhoneTools.str(a, "text").trim(); List<String> offers = new ArrayList<>();
            for (String k : new String[] { "a", "b" }) if (q && a.get(k) != null) offers.add(PhoneTools.str(a, k).trim());
            m.put("id", id); m.put("client", client); m.put("text", text); m.put("at", (double) System.currentTimeMillis()); m.put("question", q); m.put("offers", new ArrayList<Object>(offers));
            letterSaid = null; letterWaits = q ? w : null; letter = m;
            String chat = PhoneTools.chatOf(client); Intent goes = chat.isEmpty() ? null : app.getPackageManager().getLaunchIntentForPackage(chat); if (goes == null) goes = app.getPackageManager().getLaunchIntentForPackage(app.getPackageName());
            final Intent to = goes; UI.post(() -> o.tell(id, client + (q ? " asks you" : " says"), text, q, offers, to, (i, yes, t) -> { if (q) heard(i, t); }));
        }
        if (!q) return GateServer.said(true, "Shown on the phone.");
        try {   /* outside the lock: whoever writes meanwhile hears that a question is open */
            boolean in = w.await(20, TimeUnit.MINUTES); String t = letterSaid;
            if (!in) return GateServer.said(false, "The owner did not answer in 20 minutes.");
            return t == null || t.isEmpty() ? GateServer.said(false, "The owner closed it without an answer. Do not ask the same again; go on with what needs no answer.") : GateServer.said(true, "The owner answers: " + t);
        } finally { Map<String, Object> d = new LinkedHashMap<>(m); d.put("answer", letterSaid == null ? "" : letterSaid); d.put("over", true); letter = d; letterWaits = null; UI.post(asks::drop); }
    }
    private static boolean heard(String id, String t) {
        Map<String, Object> m = letter; CountDownLatch w = letterWaits; if (m == null || w == null || !id.equals(m.get("id"))) return false;
        letterSaid = t == null ? "" : t.length() > 2000 ? t.substring(0, 2000) : t; w.countDown(); return true;
    }

    /** what another station of Core does for the tools: hung in by Core (CoreApp), since they build on this one's users */
    public interface Work {
        /** a script in Termux to its end: { text, code, err }, or an empty text and err when it did not run */
        JSONObject termux(Context c, String script, long ms, boolean heavy) throws Exception;
        /** Self-Test: start | state | stop */
        JSONObject selfTest(Context c, String what, String size) throws Exception;
    }
    public static volatile Work work;

    private static final class Phone implements GateServer.Hands {
        final PhoneTools own = new PhoneTools(SystemClock::elapsedRealtime);
        final Trip trip = new Trip(app, () -> { GateServer g = gate; return g != null && g.isOpen(); });
        /** what runs for an agent now: who, which tool, since when */
        final java.util.concurrent.CopyOnWriteArrayList<Object[]> doing = new java.util.concurrent.CopyOnWriteArrayList<>();
        private volatile boolean watched;
        /** the owner sees in Termux what an agent does there: one window for each online access (peer/online LiveLog) */
        synchronized String watch(String client, boolean again) {
            if (watched && !again) return ""; watched = true;
            String no = WorkService.termuxWindow(app, client, meridian.peer.online.LiveLog.watch(client)); if (no != null) Log.w(TAG, no); return no == null ? "" : no;
        }
        private volatile List<Object> theirs = new ArrayList<>(); private volatile String without = "";
        private java.util.concurrent.Future<?> reading; private final java.util.concurrent.ExecutorService reader = java.util.concurrent.Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "gate-parallel"); t.setDaemon(true); return t; });

        /** Core's own tools at once, Parallel's when it answers: a Parallel that stands still must not take the phone's tools with it */
        @Override public List<Object> tools() throws InterruptedException {
            java.util.concurrent.Future<?> f;
            synchronized (reader) {
                boolean first = reading == null; if (first || reading.isDone()) reading = reader.submit(() -> {
                    try { Object l = engine("aurora.tools", new LinkedHashMap<>(), 25).get("tools"); theirs = l instanceof List ? new ArrayList<>((List<?>) l) : new ArrayList<>(); without = ""; }
                    catch (RuntimeException e) { without = String.valueOf(e.getMessage()); }
                    changed();
                });
                f = first ? reading : null;
            }
            if (f != null) try { f.get(26, TimeUnit.SECONDS); } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException e) { Log.w(TAG, "Parallel's tools come later", e); }
            List<Object> l = new ArrayList<>(PhoneTools.list()); l.addAll(theirs); return l;
        }
        /** every step is measured (Trip), also one that fails */
        @Override public Map<String, Object> use(String tool, Map<String, Object> args, String client, String visit) throws Exception {
            if (tool.equals("trip_log")) { String t = trip.text(PhoneTools.num(args, "lines", 200)), b = Boolean.TRUE.equals(args.get("last")) ? Trip.before(app) : t; Map<String, Object> r = new LinkedHashMap<>(); r.put("ok", true); r.put("text", b.isEmpty() ? "No earlier trip is kept." : b); return r; }
            long t = SystemClock.elapsedRealtime(); trip.awake(); Object[] me = { client, tool, System.currentTimeMillis() }; doing.add(me);
            try { Map<String, Object> r = does(tool, args, client, visit); boolean ok = !Boolean.FALSE.equals(r.get("ok")); trip.step(client, tool, args, t, ok, ok ? "" : String.valueOf(r.get("text"))); return r; }
            catch (Exception e) { trip.step(client, tool, args, t, false, String.valueOf(e.getMessage())); throw e; }
            finally { doing.remove(me); }
        }
        private Map<String, Object> does(String tool, Map<String, Object> args, String client, String visit) throws Exception {
            if (tool.equals("tell_owner")) return tell(client, args);
            if (PhoneTools.has(tool)) { if (tool.equals("run_command")) watch(client, false); return PhoneWork.use(app, work, tool, args, OnlineApi::quiet, client); }
            Map<String, Object> q = new LinkedHashMap<>(); q.put("tool", tool); q.put("args", args); q.put("client", client); q.put("visit", visit); q.put("allowed", true);   /* GateServer asks before it comes here */
            return engine("aurora.tool", q, 1500);
        }
        @Override public String refuses(String tool, Map<String, Object> args) { return PhoneTools.refuse(tool, args); }
        @Override public PhoneTools.Ask asks(String client, String tool, Map<String, Object> args, String visit, boolean reads) {
            return PhoneTools.has(tool) ? own.asks(client, tool, args, visit) : GateServer.Hands.super.asks(client, tool, args, visit, reads);
        }
        @Override public void granted(String visit, PhoneTools.Ask q) { GateServer g = gate; boolean all = longer; longer = false; own.granted(visit, q, all, all && g != null ? g.until() - SystemClock.elapsedRealtime() : 0); changed(); }
        /* Core's desk hides what looks like a key before any engine gets it, so the owner would allow one text and another would run */
        @Override public String unfit(Map<String, Object> args) {
            for (Object v : args.values()) if (v instanceof String && !meridian.core.secrets.SecretScan.mask((String) v).equals(v)) return "Nothing was done: something in it looks like a password or a key, and Meridian does not pass those on. Send it without the value, for example read from a file or a variable.";
            return "";
        }
        @Override public Boolean allow(String client, String tool, String what, long ms) throws InterruptedException { return OnlineApi.allow(client, tool, what, "", ms); }
        @Override public Boolean allow(String client, PhoneTools.Ask q, long ms) throws InterruptedException { return OnlineApi.allow(client, q.title, q.text, q.button(), ms); }
        @Override public void ask(Map<String, Object> q) {
            String id = String.valueOf(q.get("id")); long n = q.get("number") instanceof Number ? ((Number) q.get("number")).longValue() : 0;
            UI.post(() -> come.show(id, false, "Let " + q.get("name") + " use Meridian? Number " + n,
                "Allow only when the sign-in page shows " + n + ". Answers go to " + q.get("host") + ".\nIt can read this phone's library, state and the open project. Before it touches, runs or changes anything it asks you.", (i, yes, t) -> new Thread(() -> { GateServer g = gate; if (g != null) g.consent(i, yes); }, "online-consent").start()));
        }
        @Override public String mustShut() { return netOk() ? null : "The internet is switched off for Meridian."; }
        @Override public void note(String text) { trip.note(text); }
        @Override public void changed() { if (gate != null && !gate.isOpen()) ended(); }
    }
    /** runs a touch only while no question of ours is open, and lets none open meanwhile: a question can lie over the app that is touched */
    static <T> T quiet(java.util.concurrent.Callable<T> touch) throws Exception {
        synchronized (ONE) {
            GateServer g = gate; Object w = g == null ? null : g.status().get("waiting");
            if (w instanceof List && !((List<?>) w).isEmpty()) throw new IllegalStateException("another agent waits for the owner's answer; nothing is touched until he gave it");
            return touch.call();
        }
    }
    private static boolean netOk() { return SettingsApi.netAllowed(app, "https://trycloudflare.com/"); }

    /** one ask to Parallel's engines, as Core */
    @SuppressWarnings("unchecked") private static Map<String, Object> engine(String what, Map<String, Object> input, int seconds) {
        Map<String, Object> q = new LinkedHashMap<>(); int dot = what.indexOf('.'); q.put("engine", what.substring(0, dot)); q.put("ask", what.substring(dot + 1)); q.put("input", input); q.put("seconds", (double) seconds); q.put("run", "online");
        GateServer g = gate; Thread me = Thread.currentThread();   /* interrupted: the owner sent this agent out */
        Object r = Json.parse(AskLine.answer("core", Json.json(q), () -> g == null || !g.isOpen() || me.isInterrupted()));
        Map<String, Object> m = r instanceof Map ? (Map<String, Object>) r : new LinkedHashMap<>();
        if (!"done".equals(m.get("state")) || !(m.get("output") instanceof Map)) throw new IllegalStateException(m.get("why") == null || String.valueOf(m.get("why")).isEmpty() ? "Parallel gave no answer" : String.valueOf(m.get("why")));
        return (Map<String, Object>) m.get("output");
    }

    /** the owner's second button (PhoneTools.Ask.button): Meridian's apps until the access ends, or commands for half an hour */
    private static volatile boolean longer;
    private static Boolean allow(String client, String tool, String what, String button, long ms) throws InterruptedException {
        synchronized (ONE) {
            GateServer g = gate; if (g == null || !g.isOpen()) return false;
            String id = "do-" + SystemClock.elapsedRealtimeNanos(); CountDownLatch w = new CountDownLatch(1);
            Map<String, Object> q = new LinkedHashMap<>(); q.put("id", id); q.put("client", client); q.put("tool", tool); q.put("text", what); final boolean hands = !button.isEmpty(); q.put("longer", false); q.put("button", button); longer = false;
            said = null; waits = w; open = q;
            /* a heads-up lasts seconds, and one that was not seen kept the agent waiting for 5 to 10 minutes (S26, 29 December): it comes again */
            Runnable show = () -> { if (open == q) act.show(id, false, client + ": " + tool.replace('_', ' '), what, button, (i, yes, t) -> { if (yes && hands && button.equals(t)) q.put("longer", true); answer(i, yes); }); };
            UI.post(show);
            try { for (long left = ms; left > 0 && !w.await(Math.min(left, 40_000), TimeUnit.MILLISECONDS); left -= 40_000) UI.post(show); longer = hands && Boolean.TRUE.equals(said) && Boolean.TRUE.equals(q.get("longer")); return said; }
            finally { open = null; waits = null; UI.post(act::drop); }
        }
    }
    /** for Core's own confirm: what exactly is allowed by this call of the page, "" for every other method */
    public static String asks(String method, String json) {
        if (!"online.allow".equals(method)) return "";
        try {
            String id = String.valueOf(((Map<?, ?>) Json.parse(json)).get("id")); Map<String, Object> q = open;
            if (q != null && id.equals(q.get("id"))) return q.get("client") + ": " + String.valueOf(q.get("tool")).replace('_', ' ') + "\n\n" + q.get("text");
            GateServer g = gate; Object l = g == null ? null : g.status().get("waiting");
            if (l instanceof List) for (Object x : (List<?>) l) { Map<?, ?> w = (Map<?, ?>) x; if (id.equals(w.get("id"))) return "Let " + w.get("name") + " use Meridian? Number " + Math.round(((Number) w.get("number")).doubleValue()) + ". Answers go to " + w.get("host") + "."; }
        } catch (RuntimeException e) { Log.w(TAG, "the question was not read", e); }
        return "That question is over.";
    }
    private static boolean answer(String id, boolean yes) {
        Map<String, Object> q = open; CountDownLatch w = waits;
        if (q != null && w != null && id.equals(q.get("id"))) { said = yes; w.countDown(); UI.post(act::drop); return true; }
        GateServer g = gate; if (g != null && g.consent(id, yes)) { UI.post(come::drop); return true; }
        return false;
    }

    private static synchronized String on(double hours) {
        GateServer g = gate; if (g != null && g.isOpen()) return "";
        if (!netOk()) return "The internet is switched off for Meridian. Switch it on in Settings first.";
        if (!come.can() || !act.can()) return "Core has to be able to ask you: allow notifications for Meridian Core in Android's settings.";
        try { gate = g = new GateServer(phone = new Phone(), SystemClock::elapsedRealtime, (long) (Math.max(0.25, Math.min(12, hours)) * 3_600_000)); }
        catch (IOException e) { Log.w(TAG, "no port", e); return "Core could not open a port on this phone: " + e.getMessage(); }
        last = ""; job = JOB + System.currentTimeMillis();
        try {
            app.startForegroundService(new Intent(WorkService.ACTION).setClass(app, WorkService.class).putExtra("kind", "termux").putExtra("app", "core").putExtra("id", job).putExtra("script", TunnelScript.text(g.port(), g.scriptPort(), g.key()))
                .putExtra(meridian.core.work.TermuxJobClass.EXTRA, meridian.core.work.TermuxJobClass.Kind.LIGHT.govKind));
        } catch (RuntimeException e) { Log.w(TAG, "the tunnel's job did not start", e); g.close(); gate = null; return "Termux did not take the tunnel: " + e.getMessage(); }
        g.warm();
        return "";
    }
    private static synchronized void off() { GateServer g = gate; if (g != null) g.close(); ended(); }
    /** shut, by the owner or by itself: nobody waits any more and the tunnel's job ends (its script notices too) */
    private static void ended() {
        GateServer g = gate; if (g != null && !g.why().isEmpty()) last = g.why();
        gate = null; Phone p = phone; phone = null; if (p != null) p.reader.shutdownNow(); CountDownLatch w = waits; if (w != null) { said = false; w.countDown(); } CountDownLatch l = letterWaits; if (l != null) l.countDown();
        UI.post(() -> { come.drop(); act.drop(); asks.drop(); });
        String j = job; job = "";
        if (!j.isEmpty()) try { app.startService(new Intent(WorkService.ACTION).setClass(app, WorkService.class).putExtra("kind", "cancel").putExtra("app", "core").putExtra("id", j)); } catch (RuntimeException e) { Log.w(TAG, "the tunnel's job ends by itself", e); }
    }

    /** for the Board: the state's name and one sentence */
    static String[] words() {
        GateServer g = gate;
        if (g == null || !g.isOpen()) return new String[] { "OFF", "Online access is off: no agent outside this phone can come in." + (last.isEmpty() ? "" : " Last time: " + last) };
        if (g.address().isEmpty()) return new String[] { "OK", "Online access opens: the tunnel in Termux has not said its address yet." };
        return new String[] { "OK", "Online access is on: an agent outside can use Meridian's tools, and asks before anything runs or changes." };
    }

    /** Core's own page, and only it: these are routes of CoreActivity's bridge, not of the family's data line, so no other app has them */
    @SuppressWarnings("unchecked") public static String page(String method, String json) {
        Map<String, Object> r = new LinkedHashMap<>();
        try {
            Object o = Json.parse(json == null || json.isEmpty() ? "{}" : json); Map<String, Object> in = o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>();
            String why = "";
            switch (method) {
                case "online.on": why = on(in.get("hours") instanceof Number ? ((Number) in.get("hours")).doubleValue() : 2); break;
                case "online.off": off(); last = ""; break;
                case "online.allow": case "online.refuse": if (!answer(String.valueOf(in.get("id")), method.endsWith("allow"))) why = "That question is over."; break;
                case "online.revoke": { GateServer g = gate; Phone p = phone; if (p != null) p.own.forget(String.valueOf(in.get("grant"))); if (g == null || !g.revoke(String.valueOf(in.get("grant")))) why = "It is not in any more."; break; }
                case "online.answer": if (!heard(String.valueOf(in.get("id")), String.valueOf(in.get("text")))) why = "That question is over."; break;
                case "online.watch": {
                    Phone p = phone; Intent t = app.getPackageManager().getLaunchIntentForPackage("com.termux");
                    why = p == null ? "Online access is off." : t == null ? "Termux is not on this phone." : p.watched ? "" : p.watch("Agent", false);
                    if (why.isEmpty()) app.startActivity(t.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); break;
                }
                case "online.status": break;
                case "online.trip": {
                    Phone p = phone; Map<String, Object> now = p == null ? null : p.trip.data(); boolean live = now != null && ((Number) now.get("steps")).intValue() > 0;
                    r.put("ok", true); r.put("live", live); r.put("trip", live ? now : Trip.dataBefore(app)); return Json.json(r);
                }
                default: throw new IllegalArgumentException("unknown " + method);
            }
            GateServer g = gate; boolean on = g != null && g.isOpen();
            if (on) {
                Map<String, Object> s = g.status(); Phone p = phone; r.put("agents", s.get("agents")); r.put("without", p == null ? "" : p.without);
                if (p != null && s.get("agents") instanceof List) for (Object a : (List<?>) s.get("agents")) ((Map<String, Object>) a).put("hands", (double) p.own.minutes(String.valueOf(((Map<?, ?>) a).get("grant"))));
                List<Object> now = new ArrayList<>(); if (p != null) for (Object[] d : p.doing) { Map<String, Object> x = new LinkedHashMap<>(); x.put("who", d[0]); x.put("tool", d[1]); x.put("at", ((Long) d[2]).doubleValue()); now.add(x); }
                r.put("now", now); r.put("waiting", s.get("waiting")); r.put("shut", s.get("shut")); r.put("address", g.address()); r.put("naming", (double) g.naming()); r.put("tools", (double) g.toolCount()); r.put("toolsWhy", g.toolsWhy()); r.put("minutesLeft", (double) Math.max(0, (g.until() - SystemClock.elapsedRealtime()) / 60_000)); }
            r.put("ok", why.isEmpty()); r.put("why", why); r.put("on", on); r.put("ended", last); r.put("letter", letter); r.put("question", open); r.put("canAsk", come.can() && act.can()); r.put("net", netOk());
        } catch (RuntimeException e) { r.put("ok", false); r.put("why", String.valueOf(e.getMessage())); }
        return Json.json(r);
    }
}
