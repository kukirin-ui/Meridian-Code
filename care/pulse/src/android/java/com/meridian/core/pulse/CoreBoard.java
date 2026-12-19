package com.meridian.core.pulse;

import android.content.Context;
import com.meridian.core.data.FamilyDataProvider;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import meridian.bus.organism.Registry;
import meridian.checks.pulse.Board;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Looks;
import meridian.checks.pulse.Probe;
import meridian.kernel.json.Json;

/**
 * The Board in Core. Its probes are the stations' own (station.json "probe", carried by the registry), made once with
 * Core's Context. A reader asks for the Board and only what is stale is looked at again; there is no loop. A station
 * that changed something (a download finished, Termux's check came back) pokes its own probe.
 *
 * Other apps read the Board Core publishes (namespace board, key state); they never look themselves.
 */
public final class CoreBoard {
    private CoreBoard() { }

    public static final String NS = "board";
    /** who hears every change (Core's composition root hands the Journal in: CoreApp), so the Board needs no history of its own */
    private static volatile java.util.function.BiConsumer<Context, List<Board.Change>> listener;
    public static void onChanges(java.util.function.BiConsumer<Context, List<Board.Change>> l) { listener = l; }
    private static final Object LOCK = new Object();
    private static volatile Looks looks;
    private static final ExecutorService LANE = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "meridian-board"); t.setDaemon(true); return t; });

    static Looks looks(Context c) {
        Looks l = looks;
        if (l != null) return l;
        synchronized (LOCK) {
            if (looks == null) looks = new Looks(new Board(), probes(c.getApplicationContext()), System::currentTimeMillis);
            return looks;
        }
    }

    /** every probe of a station that runs in Core; a probe that cannot be made is a probe that always fails, so it shows */
    static List<Probe> probes(Context c) {
        List<Probe> out = new ArrayList<>();
        for (Registry.Node n : new Registry().home("core")) {
            if (n.probe.isEmpty()) continue;
            Probe p;
            try {
                Class<?> k = Class.forName(n.probe);
                Object o;
                try { o = k.getConstructor(Context.class).newInstance(c); }
                catch (NoSuchMethodException none) { o = k.getConstructor().newInstance(); }
                p = (Probe) o;
                if (!n.id.equals(p.owner())) p = broken(n.id, n.probe + " says it speaks for " + p.owner());
            } catch (Throwable e) { p = broken(n.id, n.probe + " could not be made: " + e); }
            out.add(p);
        }
        return out;
    }

    static Probe broken(final String owner, final String why) {
        return new Probe() {
            @Override public String owner() { return owner; }
            @Override public long maxAgeMs() { return Long.MAX_VALUE; }
            @Override public List<Fact.Draft> look() { throw new IllegalStateException(why); }
        };
    }

    /** look again where stale (owner null: every station; force: even when fresh), publish, and give the Board. Not on the main thread. */
    public static Map<String, Object> state(Context c, String owner, boolean force) {
        Looks l = looks(c);
        List<Board.Change> ch;
        synchronized (LOCK) { ch = l.look(owner, force); }
        Map<String, Object> m = l.board().toMap();
        if (!ch.isEmpty() || FamilyDataProvider.read(c, NS, "state") == null) publish(c, m, ch);
        return m;
    }

    /** the facts of one station, looked at again if stale. Not on the main thread. */
    public static List<Fact> of(Context c, String owner) {
        state(c, owner, false);
        return looks(c).board().of(owner);
    }

    /** every fact on the Board as it stands (no new look) */
    public static List<Fact> facts(Context c) { return looks(c).board().all(); }

    /** a station changed something: its probe looks again soon, off the caller's thread */
    public static void poke(final Context c, final String owner) {
        final Context a = c.getApplicationContext();
        LANE.execute(() -> { try { state(a, owner, true); } catch (Throwable e) { android.util.Log.w("core.board", "the look after a change failed", e); } });
    }

    static void publish(Context c, Map<String, Object> m, List<Board.Change> ch) {
        try { FamilyDataProvider.write(c, NS, "state", Json.json(m)); }
        catch (Throwable e) { android.util.Log.w("core.board", "the Board was not published", e); }
        java.util.function.BiConsumer<Context, List<Board.Change>> l = listener;
        if (l != null && !ch.isEmpty()) try { l.accept(c, ch); } catch (Throwable e) { android.util.Log.w("core.board", "the changes were not handed on", e); }
    }
}
