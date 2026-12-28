package meridian.engine.residency;

import java.util.Map;
import meridian.engine.memory.Fit;
import meridian.engine.router.Router;
import meridian.engine.router.Table;
import meridian.kernel.json.Json;

/**
 * Which model server is kept, started on demand or left to the owner, and when an idle one sleeps (the old Core
 * Residency, 3.0.37). The table gives every server keep and idle; the owner may change them (Chat's engine record,
 * "framework": {"8081": {"keep": "demand", "idle": 10}}).
 *   always: never sleeps; when a job finds it down, it is started again
 *   demand: started when a job needs it and it is down; sleeps after its idle minutes (0 = never)
 *   manual: only the owner starts and stops it; never touched
 * A server starts from its own preset (~/.meridian/ports/PORT/preset.env) with engine/start-port, and only when the Fit
 * (engine/fit) says it fits: the same answer the screen shows.
 */
public final class Residency {
    /** how long a job waits for a server that was started (a large model on the phone loads in up to about four minutes) */
    public static final long WAKE_MS = 240_000L;

    private final Table table;
    public Residency(Table table) { this.table = table; }

    /** the owner's choice for this port, or null (no record, not JSON, no "framework" object, no entry for the port) */
    @SuppressWarnings("unchecked")
    static Map<String, Object> own(int port, String engineJson) {
        if (engineJson == null || engineJson.length() == 0) return null;
        try {
            Object o = Json.parse(engineJson);
            if (!(o instanceof Map) || !(((Map<String, Object>) o).get("framework") instanceof Map)) return null;
            Object p = ((Map<String, Object>) ((Map<String, Object>) o).get("framework")).get(String.valueOf(port));
            return p instanceof Map ? (Map<String, Object>) p : null;
        } catch (RuntimeException e) { return null; }
    }

    /** always, demand or manual; a port the table does not declare is manual (nothing unknown is ever started) */
    public String keep(int port, String engineJson) {
        Table.Server s = table.server(port);
        if (s == null) return "manual";
        Map<String, Object> o = own(port, engineJson);
        Object k = o == null ? null : o.get("keep");
        if ("always".equals(k) || "demand".equals(k) || "manual".equals(k)) return (String) k;
        return s.keep;
    }

    /** minutes without a request before a demand server sleeps; 0 = never (always and manual servers never sleep) */
    public int idle(int port, String engineJson) {
        if (!"demand".equals(keep(port, engineJson))) return 0;
        Map<String, Object> o = own(port, engineJson);
        if (o != null && o.containsKey("idle")) { int v = whole(o.get("idle")); if (v >= 0 && v <= 720) return v; }
        Table.Server s = table.server(port);
        return s == null ? 0 : s.idle;
    }

    /** a number as Android's org.json optInt reads it: a number cut to a whole one, a string read as a number, else -1 */
    static int whole(Object v) {
        if (v instanceof Number) return ((Number) v).intValue();
        if (v instanceof String) { try { return (int) Double.parseDouble((String) v); } catch (NumberFormatException e) { return -1; } }
        return -1;
    }

    public boolean wakeable(int port, String engineJson) { return !"manual".equals(keep(port, engineJson)); }

    /** The server to start for a job that found none: the first of the job's order that is down and not manual (a loading
     *  one is taken too: it is waited for, not started twice). 0 = none to start. */
    public int target(String jobName, Router.Probe probe, String engineJson) {
        Table.Job j = table.job(jobName);
        if (j == null) return 0;
        for (int port : j.ports) {
            if (!wakeable(port, engineJson)) continue;
            Router.Health h = probe == null ? Router.Health.DOWN : probe.look(port);
            if (h == Router.Health.DOWN || h == Router.Health.LOADING) return port;
        }
        return 0;
    }

    /** a port named by digits (a declared server) or a job's first port that may be started; 0 = nothing to start */
    public int portOf(String jobOrPort, String engineJson) {
        if (jobOrPort == null) return 0;
        if (jobOrPort.matches("\\d{4,5}")) { int p = Integer.parseInt(jobOrPort); return table.server(p) != null && wakeable(p, engineJson) ? p : 0; }
        Table.Job j = table.job(jobOrPort);
        if (j == null) return 0;
        for (int p : j.ports) if (wakeable(p, engineJson)) return p;
        return 0;
    }

    /**
     * The Termux script that starts one server, when the Fit allows it. Nothing when it already answers (READY, UP); NOWAKE
     * when the port has no preset; UNKNOWN reason when the Fit could not tell what the model needs (never started on a
     * guess). Else the decision is made again on the phone at that moment (engine/fit/script/decide.sh, Fit.status's rule)
     * with what is free then; when it is not FIT, the other demand servers stop one after another (never an always or a manual
     * one, never one that is answering: busy), and after each it is decided again, so no more models stop than needed. FIT starts; TIGHT starts only when the owner allows it (else TIGHT need free); NOFIT need free.
     * RAM Plus is not counted. The owner turns that check off with a file ~/.meridian/fit.off (absent means on): the port
     * starts and the line is FITOFF, with no reading of what the model needs. The start itself is engine/start-port's,
     * whose last line follows.
     * MERIDIAN_MEMINFO (tests) reads another meminfo; MERIDIAN_ENGINE where the engine stations are installed.
     */
    public String wakeScript(int port, String engineJson, Fit.Result fit) { return wakeScript(port, engineJson, fit, false, java.util.Set.of()); }

    /**
     * The same; fresh: the owner chose what this port runs (another model, a changed setting), so a server that answers but
     * runs something else is replaced. Without it a server that answers is left alone, whatever it runs: a job that only
     * wants the port awake never stops a model that works. The old server's memory comes back before it is measured: when
     * the new run does not fit beside it, it is stopped first (engine/stop-port), then the others.
     */
    public String wakeScript(int port, String engineJson, Fit.Result fit, boolean fresh) { return wakeScript(port, engineJson, fit, fresh, java.util.Set.of()); }

    /** A model whose file stays mapped (a MoE's experts) starts in little memory, but every page that finds no room is read from
     *  the storage again: 0.2 tokens a second beside another model, 9.6 alone (S26). So the others make room for most of the
     *  file too, not only for the need. 0: the need is all there is. */
    static long room(Fit.Result f) { return f.weightsMapped > 2e9 ? f.needMb + Math.round(0.6 * f.weightsMapped / 1048576) : 0; }

    /** every declared server's port */
    public java.util.List<Integer> ports() { java.util.List<Integer> out = new java.util.ArrayList<>(); for (Table.Server s : table.servers) out.add(s.port); return out; }

    /** the servers the script may stop to make room for port, in this order: the other demand ones that answer nobody now,
     *  those the owner lets sleep first, those that never sleep on their own (the main chat model) last */
    public java.util.List<Integer> mayStop(int port, String engineJson, java.util.Set<Integer> busy) {
        java.util.List<Integer> out = new java.util.ArrayList<>(), last = new java.util.ArrayList<>();
        for (Table.Server s : table.servers) if (s.port != port && "demand".equals(keep(s.port, engineJson)) && !busy.contains(s.port)) (idle(s.port, engineJson) > 0 ? out : last).add(s.port);
        out.addAll(last);
        return out;
    }

    /** The same; busy: the ports that answer somebody now. They are never stopped, and when the model does not fit beside
     *  them, the last line names them (NOFIT need free BUSY=8080,8081). */
    public String wakeScript(int port, String engineJson, Fit.Result fit, boolean fresh, java.util.Set<Integer> busy) {
        StringBuilder stop = new StringBuilder(), held = new StringBuilder();
        for (int p : mayStop(port, engineJson, busy)) stop.append(stop.length() > 0 ? " " : "").append(p);
        for (Table.Server s : table.servers) if (s.port != port && busy.contains(s.port)) held.append(held.length() > 0 ? "," : " BUSY=").append(s.port);
        String head = "P=\"$HOME/.meridian/ports/" + port + "/preset.env\"; E=\"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}\"; MI=${MERIDIAN_MEMINFO:-/proc/meminfo}\n"
            + "{ echo " + idle(port, engineJson) + " > \"$HOME/.meridian/ports/" + port + "/idle\"; } 2>/dev/null\n"   // the port's own keeper reads it (engine/start-port, meridian-hold)
            + "curl -s -m 2 http://127.0.0.1:" + port + "/health 2>/dev/null | grep -q ok && { "
            + (fresh ? "S=$(sh \"$E/start-port/script/start.sh\" \"$P\" same | tail -n 1); case \"$S\" in UP*) echo READY; echo UP; exit 0;; OTHER*) ;; *) echo \"$S\"; exit 0;; esac; }\n"
                     : "echo READY; echo UP; exit 0; }\n")
            + "[ -f \"$P\" ] || { echo NOWAKE; exit 0; }\n"
            + "[ -f \"$HOME/.meridian/fit.off\" ] && { echo FITOFF; sh \"$E/start-port/script/start.sh\" \"$P\"; exit 0; }\n";
        if (fit == null || fit.needMb < 0) return head + "echo \"UNKNOWN " + (fit == null ? "NO_FIT_ASKED" : fit.reason) + "\"\n";
        return head
            + "NEED=" + fit.needMb + "; MARGIN=" + fit.marginMb + "; CAP=" + fit.capMb + "; TIGHT=" + (fit.allowTight ? 1 : 0) + "; ROOM=" + room(fit) + "\n"
            + "free_mb() { awk '/^MemAvailable:/ {a = 1} /^(MemAvailable|GpuFreePagePool|GPUReclaim):/ {s += $2} END {if (a) print int(s / 1024)}' \"$MI\"; }\n"   // with what the graphics driver keeps ready (FREE in Fit.java)
            + "FREE=$(free_mb); D=$(sh \"$E/fit/script/decide.sh\" \"$NEED\" \"$MARGIN\" \"$CAP\" \"${FREE:--1}\")\n"
            + (fresh ? "[ \"$D\" = FIT ] || case \"$(sh \"$E/stop-port/script/stop.sh\" " + port + ")\" in STOPPED*) sleep 2; FREE=$(free_mb); D=$(sh \"$E/fit/script/decide.sh\" \"$NEED\" \"$MARGIN\" \"$CAP\" \"${FREE:--1}\");; esac\n" : "")
            /* one at a time, each through its own stop (engine/stop-port waits until the server is gone), and only until it fits */
            + "for P2 in " + (stop.length() > 0 ? stop : "none") + "; do\n"
            + "  [ \"$P2\" = none ] && break; [ \"$D\" = FIT ] && [ \"$FREE\" -ge \"$ROOM\" ] && break\n"
            + "  S=$(sh \"$E/stop-port/script/stop.sh\" \"$P2\" 2>/dev/null | tail -n 1)\n"
            + "  case \"$S\" in STOPPED*) echo \"$S\"; sleep 2; FREE=$(free_mb); D=$(sh \"$E/fit/script/decide.sh\" \"$NEED\" \"$MARGIN\" \"$CAP\" \"${FREE:--1}\");; esac\n"
            + "done\n"
            + "case \"$D\" in FIT) ;; TIGHT) [ \"$TIGHT\" = 1 ] || { echo \"TIGHT $NEED $FREE" + held + "\"; exit 0; };; NOFIT) echo \"NOFIT $NEED $FREE" + held + "\"; exit 0;; *) echo \"UNKNOWN NO_MEMORY_READING\"; exit 0;; esac\n"
            + "sh \"$E/start-port/script/start.sh\" \"$P\"";
    }
}
