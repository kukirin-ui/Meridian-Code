package meridian.agent.turn;

import java.util.ArrayList;
import java.util.List;
import java.util.function.LongSupplier;
import org.json.JSONArray;
import org.json.JSONObject;

/** What the turn did, for the owner, written in Java from the old shell's smali (agent/WorkLog, Step). */
public final class WorkLog {
    public static final class Step { public String tool, detail; public long ms; }

    private final List<Step> steps = new ArrayList<>();
    private final long started;
    private final LongSupplier clock;

    public WorkLog() { this(System::currentTimeMillis); }
    WorkLog(LongSupplier clock) { this.clock = clock; this.started = clock.getAsLong(); }

    public synchronized void add(String tool, String detail) {
        Step s = new Step(); s.tool = tool; s.detail = detail == null ? "" : detail; s.ms = clock.getAsLong() - started; steps.add(s);
    }

    /** e.g. "1 plan · 2 calc · read 1 pages · 4s", or "answered directly · 1s" */
    public synchronized String summary() {
        int plan = 0, calc = 0, read = 0, file = 0, other = 0;
        for (Step s : steps) {
            if ("calculate".equals(s.tool)) calc++;
            else if ("fetch_url".equals(s.tool)) read++;
            else if ("create_artifact".equals(s.tool)) file++;
            else if ("update_plan".equals(s.tool)) plan++;
            else other++;
        }
        long secs = Math.max(1L, (clock.getAsLong() - started) / 1000);
        List<String> l = new ArrayList<>();
        if (plan > 0) l.add(plan + " plan");
        if (calc > 0) l.add(calc + " calc");
        if (read > 0) l.add("read " + read + " pages");
        if (file > 0) l.add(file + " file");
        if (other > 0) l.add(other + " tools");
        if (l.isEmpty()) l.add("answered directly");
        return String.join(" · ", l) + " · " + secs + "s";
    }

    public synchronized JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("summary", summary());
            JSONArray a = new JSONArray();
            for (Step s : steps) a.put(new JSONObject().put("tool", s.tool).put("detail", s.detail).put("ms", s.ms));
            o.put("steps", a);
        } catch (Exception e) { java.util.logging.Logger.getLogger("agent.turn").log(java.util.logging.Level.WARNING, "a field was not written", e); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        return o;
    }
}
