package meridian.bus.link;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/**
 * What a page asked Core a moment ago, so it does not stand still for the same answer twice. A page that opens asks Core
 * for 75 to 190 readings one after another, and every question holds the page until it is answered: at 15 ms each it
 * stood for 2 to 5 s in whatever state it was. The readings of the last start are remembered and asked for in the
 * background while the page is still being read, and an answer counts for a short time: longer while the page starts,
 * a quarter of a second after that. A write, or Core's word that a namespace changed, ends its answers at once; an answer
 * that was on its way then is not kept.
 */
public final class RecentReads<V> {
    public static final long START_MS = 8000, START_FRESH_MS = 2500, FRESH_MS = 250;
    public static final int MOST = 120;
    private static final class Row<V> { final V v; final long at; Row(V v, long at) { this.v = v; this.at = at; } }
    private final Map<String, Row<V>> rows = new HashMap<>();
    private final Map<String, Long> turns = new HashMap<>();
    private final LinkedHashSet<String> asked = new LinkedHashSet<>();
    private long startedAt = Long.MIN_VALUE / 2;

    /** only plain readings; messages and commands to an app are always read from Core itself */
    public static boolean kept(String method, String ns) {
        return ns != null && !ns.startsWith("port.cmd.") && !ns.startsWith("port.evr.") && ("get".equals(method) || "list".equals(method) || "since".equals(method));
    }
    public static String key(String method, String ns, String k) { return method + "\n" + ns + "\n" + (k == null ? "" : k); }
    /** {method, ns, k} of a key, null for one that is none */
    public static String[] parts(String key) { String[] p = key == null ? new String[0] : key.split("\n", -1); return p.length == 3 && kept(p[0], p[1]) ? p : null; }

    public synchronized void started(long now) { startedAt = now; asked.clear(); }
    private boolean starting(long now) { return now - startedAt < START_MS; }

    /** the answer when there is a fresh one, else null */
    public synchronized V now(String key, long now) {
        if (starting(now) && asked.size() < MOST) asked.add(key);
        Row<V> r = rows.get(key);
        if (r == null) return null;
        if (now - r.at <= (starting(now) ? START_FRESH_MS : FRESH_MS)) return r.v;
        rows.remove(key); return null;
    }
    /** taken before Core is asked, given back with the answer */
    public synchronized long turn(String ns) { Long t = turns.get(ns); return t == null ? 0 : t; }
    public synchronized void heard(String key, String ns, V v, long turn, long now) {
        if (v == null || turn != turn(ns)) return;
        if (rows.size() > 4 * MOST) rows.clear();
        rows.put(key, new Row<>(v, now));
    }
    /** something was written there, or Core says so */
    public synchronized void changed(String ns) {
        if (ns == null) return;
        turns.merge(ns, 1L, Long::sum);
        String in = "\n" + ns + "\n"; rows.keySet().removeIf(k -> k.contains(in));
    }
    /** what this start asked, for the next one */
    public synchronized List<String> asked() { return new ArrayList<>(asked); }
}
