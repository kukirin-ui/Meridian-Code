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
    private static final ScheduledExecutorService LANE = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "meridian-supervisor"); t.setDaemon(true); return t; });
    private static volatile boolean started;

    /** Core started: begin watching (once per process) */
    public static synchronized void start(Context c) {
        if (started) return;
        started = true;
        final Context a = c.getApplicationContext();
        LANE.scheduleWithFixedDelay(() -> { try { look(a); } catch (Throwable e) { android.util.Log.w("care.supervisor", "a look failed", e); } }, 30, EVERY_S, TimeUnit.SECONDS);
    }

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
        LANE.schedule(() -> { try { synchronized (CoreSupervisor.class) { sup.apply(d); } com.meridian.core.pulse.CoreBoard.poke(c, "care/supervisor"); }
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
