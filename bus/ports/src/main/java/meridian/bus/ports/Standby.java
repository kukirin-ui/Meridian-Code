package meridian.bus.ports;

import java.util.Locale;
import java.util.Set;

/** What Core's stand-in may answer while Core's own process is away, and what it writes down about it (StandbyProvider). */
public final class Standby {
    private Standby() { }
    /** the namespace of its record; "last": the last time it stood in */
    public static final String NS = "standby";
    private static final Set<String> READ = Set.of("get", "list", "since"), WRITE = Set.of("put", "putif", "del", "add", "pub", "send", "log", "take");

    public static boolean reads(String method) { return READ.contains(String.valueOf(method)); }
    /** the shared table and the ports only. "clear" waits for Core: emptying a namespace is never urgent */
    public static boolean may(String method, String ns) {
        return method != null && ns != null && (READ.contains(method) || WRITE.contains(method)) && !ns.startsWith("learned");   /* learned cards are in the Mind's own database: read here they would look empty */
    }

    /** Core's process ended and nobody has asked for anything yet: may it be woken now? Three times within ten minutes; after that
     *  something ends it on purpose, and the next app that asks wakes it */
    public static boolean mayWake(java.util.ArrayDeque<Long> past, long now) {
        while (!past.isEmpty() && now - past.peekFirst() > 600_000L) past.removeFirst();
        if (past.size() >= 3) return false;
        past.addLast(now); return true;
    }

    public static String record(long at, long awayMs, int reads, int writes) {
        return "{\"at\":" + at + ",\"ms\":" + Math.max(0, awayMs) + ",\"reads\":" + reads + ",\"writes\":" + writes + "}";
    }
    /** one sentence for the owner */
    public static String says(long awayMs, int reads, int writes) {
        return "Core was away for " + String.format(Locale.ROOT, "%.1f", Math.max(0, awayMs) / 1000.0) + " s and came back by itself. Its stand-in answered the apps meanwhile ("
            + reads + (reads == 1 ? " reading, " : " readings, ") + writes + (writes == 1 ? " change kept)." : " changes kept).");
    }
}
