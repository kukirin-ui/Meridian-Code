package meridian.engine.residency;

import java.util.Map;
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
 * A server starts with the script Chat wrote the last time it started it: ~/.meridian/ports/PORT/start.sh.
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

    /** wakeScript when the model on the port is not known to Core: the script judges the memory from the file itself */
    public String wakeScript(int port, String engineJson) { return wakeScript(port, engineJson, -1); }

    /**
     * The Termux script that starts one server: nothing when it already answers (UP); its start.sh when the phone has the
     * real RAM the start needs, counting what background apps can move to RAM Plus; when it does not, the other demand
     * servers stop first (never an always or manual one). Prints READY, UP, STOPPED p, RAMPLUS, NOMEM need free move,
     * NOWAKE (no start.sh: this port was never started).
     *
     * needMb: what must be in real RAM (memory-estimator's resident(): the weights the GPU copies, KV, buffers; weights
     * mapped from the file do not count). When Core does not know the model (-1) the script judges from the file: 1.2 x
     * its size + 400 MB, except a MoE whose start maps it (no --no-mmap, --mlock or -lm none/mlock): at most 3,072 MB.
     * The old rule was 1.2 x the file for every model, which refused a mapped MoE that runs (the owner's 8080 on
     * 2026-12-07; 3,072 MB is his fix, kept for this case only: a dense model is still counted whole).
     * MERIDIAN_MEMINFO (tests) reads another meminfo.
     */
    public String wakeScript(int port, String engineJson, long needMb) {
        StringBuilder stop = new StringBuilder();
        for (Table.Server s : table.servers) if (s.port != port && "demand".equals(keep(s.port, engineJson))) stop.append(stop.length() > 0 ? " " : "").append(s.port);
        String d = "$HOME/.meridian/ports/" + port;
        return "S=\"" + d + "/start.sh\"\n"
            + "curl -s -m 2 http://127.0.0.1:" + port + "/health 2>/dev/null | grep -q ok && { echo READY; echo UP; exit 0; }\n"
            + "[ -f \"$S\" ] || { echo NOWAKE; exit 0; }\n"
            + "F=$(sed -n \"s/^F='\\(.*\\)'$/\\1/p\" \"$S\" | head -n 1); NEED=0; MI=${MERIDIAN_MEMINFO:-/proc/meminfo}\n"
            + (needMb >= 0 ? "NEED=" + needMb + "\n"
               : "if [ -n \"$F\" ] && [ -f \"$F\" ]; then NEED=$(( $(stat -c %s \"$F\") / 1048576 * 12 / 10 + 400 ))\n"
               + "  head -c 64000000 \"$F\" 2>/dev/null | grep -a -q -E \"ffn_(gate|up)_exps\" && ! grep -q -E -- \"--no-mmap|--mlock|-lm (none|mlock|mmap[+]mlock)\" \"$S\" && [ \"$NEED\" -gt 3072 ] && NEED=3072\n"
               + "fi\n")
            + "free_mb() { awk '/^MemAvailable:/ {print int($2 / 1024)}' \"$MI\"; }\n"
            + "move_mb() { awk '/^SwapFree:/ {s=$2} /^Inactive\\(anon\\):/ {i=$2} END {print int((s<i?s:i) / 1024)}' \"$MI\"; }\n"
            + "FREE=$(free_mb); MOVE=$(move_mb); [ -n \"$MOVE\" ] || MOVE=0\n"
            + "if [ -n \"$FREE\" ] && [ \"$FREE\" -lt \"$NEED\" ]; then\n"
            + "  for P in " + (stop.length() > 0 ? stop : "none") + "; do [ \"$P\" = none ] && continue; for p in $(pgrep -x llama-server); do tr \"\\0\" \" \" < /proc/$p/cmdline | grep -q -- \"--port $P \" && { kill $p; echo \"STOPPED $P\"; }; done; done\n"
            + "  sleep 3; FREE=$(free_mb); MOVE=$(move_mb); [ -n \"$MOVE\" ] || MOVE=0\n"
            + "  if [ \"$FREE\" -lt \"$NEED\" ]; then [ $((FREE + MOVE)) -ge \"$NEED\" ] && echo \"RAMPLUS $NEED $FREE $MOVE\" || { echo \"NOMEM $NEED $FREE $MOVE\"; exit 0; }; fi\n"
            + "fi\n"
            + "sh \"$S\"";
    }
}
