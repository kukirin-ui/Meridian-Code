package com.meridian.core.supervisor;

import android.content.Context;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import meridian.os.supervisor.Supervisor;
import meridian.os.supervisor.Watch;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The Supervisor in Core: what must always run is brought back when it dies, by the OTP rules of care/supervisor
 * (restart limit per part, a growing wait, given up past the limit, every decision written down).
 *
 * Its children are the model ports Core keeps always (keep = always in Residency: the embedding model and the search
 * server, and any port the owner set to always), in port order. Every 20 s it reads each child's health from Core's
 * own port probe (WorkService.PROBE, no Termux job): a child that stopped answering is reported to the Supervisor,
 * which decides; a restart goes through Core's normal port start (CorePorts.start, the wake job with its RAM check).
 * A port paused by the owner or by Heat Guard is not a death. Decisions go to the Journal and the pulse; its state is
 * on the Board (SupervisorProbe).
 */
public final class CoreSupervisor {
    private CoreSupervisor() { }

    static final long EVERY_S = 20, PERIOD_MS = 10 * 60_000L;
    static final int INTENSITY = 3, MISSES = 3;
    private static final Map<String, Integer> MISSED = new java.util.HashMap<>();
    private static volatile Supervisor sup;
    private static volatile List<String> children = new ArrayList<>();
    private static final Object TURN = new Object();
    private static volatile ScheduledExecutorService lane, watcher;
    /* two that watch each other: the Supervisor's thread leaves a sign after every good look, the watcher's thread after every
       beat; whoever falls silent is started again by the other. uptimeMillis stands still while the phone sleeps */
    private static final Watch LOOKS = new Watch(android.os.SystemClock::uptimeMillis, 60_000, 120_000), BEATS = new Watch(android.os.SystemClock::uptimeMillis, EVERY_S * 1000, 180_000);
    private static ScheduledExecutorService thread(String name) { return Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, name); t.setDaemon(true); return t; }); }
    private static volatile boolean started;

    /** Core started: begin watching (once per process) */
    public static synchronized void start(Context c) {
        if (started) return;
        started = true;
        final Context a = c.getApplicationContext();
        lookAgain(a, 30); watchAgain(a);
    }

    private static void lookAgain(final Context a, long inS) {
        ScheduledExecutorService old;
        synchronized (TURN) { old = lane; lane = thread("meridian-supervisor"); }   /* never this class's own lock: a look that is stuck holds it */
        if (old != null) { old.shutdownNow(); sup = null; }   /* what waited on the old thread is gone: the next look counts the ports anew */
        lane.scheduleWithFixedDelay(() -> {
            try { look(a); LOOKS.sign(); } catch (Throwable e) { android.util.Log.w("care.supervisor", "a look failed", e); }
            Watch.Say s = BEATS.tick();
            if (s == Watch.Say.REVIVE) { said(a, "watcher", "the Supervisor's watcher was silent and is started again", BEATS.silentMs()); watchAgain(a); }
        }, inS, EVERY_S, TimeUnit.SECONDS);
    }
    private static void watchAgain(final Context a) {
        ScheduledExecutorService old;
        synchronized (TURN) { old = watcher; watcher = thread("meridian-watcher"); }
        if (old != null) old.shutdownNow();
        watcher.scheduleWithFixedDelay(() -> {
            BEATS.sign();
            if (LOOKS.tick() != Watch.Say.REVIVE) return;
            said(a, "supervisor", "the Supervisor was silent and is started again", LOOKS.silentMs()); lookAgain(a, 1);
            com.meridian.core.pulse.CoreBoard.poke(a, "care/supervisor");
        }, 60, 60, TimeUnit.SECONDS);
    }
    private static void said(Context a, String who, String words, long ms) {
        try { com.meridian.core.ledger.CoreJournal.write(a, meridian.core.ledger.Journal.FAILURE, "supervisor " + who, null, "started again", words, "silent for " + ms / 1000 + " s"); }
        catch (Throwable e) { android.util.Log.w("care.supervisor", words, e); }
    }
    /** Repair: the owner starts the Supervisor again */
    public static void restart(Context c) { lookAgain(c.getApplicationContext(), 0); }
    /** seconds since its last good look, or -1 while it is on time */
    static long silentS() { return started && LOOKS.silent() ? LOOKS.silentMs() / 1000 : -1; }

    /* Core's stand-in, asked by Core's composition root (front/core StandIn): when it last answered, and how long it took */
    private static volatile long standInAt = -1, standInMs;
    public static void standIn(long tookMs) { standInMs = tookMs; standInAt = android.os.SystemClock.uptimeMillis(); }
    static long standInSilentS() { return standInAt < 0 ? -1 : (android.os.SystemClock.uptimeMillis() - standInAt) / 1000; }
    static long standInMs() { return standInMs; }

    /** port -> {health, keep, paused} from Core's own port state */
    static Map<String, JSONObject> ports(Context c) throws Exception {
        Map<String, JSONObject> m = new LinkedHashMap<>();
        JSONArray a = new JSONObject(com.meridian.core.work.CorePorts.state(c)).optJSONArray("ports");
        if (a != null) for (int i = 0; i < a.length(); i++) { JSONObject p = a.getJSONObject(i); m.put("port:" + p.optInt("port"), p); }
        return m;
    }

    static synchronized void look(final Context c) throws Exception {
        Map<String, JSONObject> ps = ports(c);
        List<String> want = new ArrayList<>();
        for (Map.Entry<String, JSONObject> e : ps.entrySet()) if ("always".equals(e.getValue().optString("keep"))) want.add(e.getKey());
        if (sup == null || !want.equals(children)) {   /* the owner changed which ports are kept always: a new supervisor for the new set */
            List<Supervisor.Child> kids = new ArrayList<>();
            for (String id : want) kids.add(new Supervisor.Child(id, Supervisor.Restart.PERMANENT, INTENSITY, PERIOD_MS));
            children = want;
            sup = new Supervisor(Supervisor.Strategy.ONE_FOR_ONE, kids, starter(c), recorder(c),
                (id, ok, ms, note, err) -> com.meridian.core.pulse.Beats.mark(c, "supervisor." + id, ok, ms, note, err), System::currentTimeMillis);
            for (Supervisor.Decision d : sup.startAll()) later(c, d);
        }
        for (String id : children) {
            JSONObject p = ps.get(id);
            boolean down = p == null || "DOWN".equals(p.optString("health"));
            if (!down) { MISSED.remove(id); sup.seen(id); continue; }
            if (p != null && p.optBoolean("paused") || sup.state(id) != Supervisor.State.RUNNING) continue;
            /* one late answer is not a death: a phone that is busy with a model answers late. Three looks in a row, a minute, are */
            int n = MISSED.merge(id, 1, Integer::sum);
            if (n >= MISSES) { MISSED.remove(id); later(c, sup.exited(id, false, id.replace("port:", "port ") + " gave no answer for a minute")); }
        }
        com.meridian.core.pulse.CoreBoard.poke(c, "care/supervisor");
    }

    /** a restart waits its time on the Supervisor's own thread, then stops and starts what the decision says */
    static void later(final Context c, final Supervisor.Decision d) {
        if (d == null || d.outcome != Supervisor.Outcome.RESTART) return;
        lane.schedule(() -> { try { synchronized (CoreSupervisor.class) { sup.apply(d); } com.meridian.core.pulse.CoreBoard.poke(c, "care/supervisor"); }
            catch (Throwable e) { android.util.Log.w("care.supervisor", "a restart failed", e); } }, d.waitMs, TimeUnit.MILLISECONDS);
    }

    static Supervisor.Starter starter(final Context c) {
        return new Supervisor.Starter() {
            @Override public boolean start(String id) {
                int port = Integer.parseInt(id.substring(5));
                try {
                    JSONObject p = ports(c).get(id);
                    if (p != null && !"DOWN".equals(p.optString("health"))) return true;   /* already answering: nothing to start */
                    return new JSONObject(com.meridian.core.work.CorePorts.start(c, port)).optBoolean("ok", false);
                } catch (Exception e) { return false; }
            }
            @Override public void stop(String id) {
                try { com.meridian.core.work.CorePorts.stop(c, Integer.parseInt(id.substring(5))); } catch (Exception ignored) { }
            }
        };
    }

    static Supervisor.Recorder recorder(final Context c) {
        return (event, subject, decision, reason) -> com.meridian.core.ledger.CoreJournal.write(c,
            decision.contains("gave up") || decision.contains("given up") ? meridian.core.ledger.Journal.FAILURE : meridian.core.ledger.Journal.NOTE,
            "supervisor " + subject, null, decision, decision + ": " + reason, null);
    }

    /** the owner (or Core) taps Repair: its history is forgotten and it is started again. null: done, else why not */
    public static synchronized String again(Context c, int port) {
        String id = "port:" + port;
        if (sup == null || !children.contains(id)) return "Core does not keep port " + port + " running by itself";
        MISSED.remove(id); sup.reset(id);
        for (Supervisor.Decision d : sup.startAll()) later(c, d);
        com.meridian.core.pulse.CoreBoard.poke(c, "care/supervisor");
        return sup.state(id) == Supervisor.State.RUNNING ? null : "it did not start";
    }

    /** each child and its state, for the probe */
    static Map<String, Supervisor.State> states() {
        Map<String, Supervisor.State> m = new LinkedHashMap<>();
        Supervisor s = sup;
        if (s != null) for (String id : children) m.put(id, s.state(id));
        return m;
    }
}
