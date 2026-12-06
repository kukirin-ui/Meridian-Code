// found: clean-meridian@26d29d4 apps/core/android/core/src/main/java/com/meridian/core/work/Residency.java, whole file (lines 1-108)
package com.meridian.core.work;

/**
 * 3.0.37 the Framework's residency (docs/ports.json models: keep and idle on every server). Core is the one place that
 * starts a model server for a job:
 *   always: never sleeps; when a job finds it down, Core starts it again
 *   demand: when a job needs it and it is down, Core starts it; it sleeps after its idle minutes (0 = never)
 *   manual: only the owner starts and stops it; Core never touches it
 * How a server starts is the script Chat wrote the last time it started it: ~/.meridian/ports/PORT/start.sh. Sleeping is done
 * in Termux by ~/.meridian/ports/idle-watch.sh (Chat launches it with each server), so it holds while Core is not running.
 * The owner changes keep and idle in Chat › Tweaks › Framework; Chat hands them over in prm.engine "framework".
 */
public final class Residency {
    private Residency() { }

    /** how long a job waits for a server Core started (a large model on the phone loads in up to about four minutes) */
    public static final long WAKE_MS = 240_000L;

    private static String[] server(int port) {
        for (String[] s : ModelRoles.SERVERS) if (String.valueOf(port).equals(s[0])) return s;
        return null;
    }

    /** the owner's choice for this port in prm.engine ({"framework": {"8081": {"keep": "demand", "idle": 10}}}), or null */
    private static org.json.JSONObject own(int port, String engineJson) {
        if (engineJson == null || engineJson.length() == 0) return null;
        try {
            org.json.JSONObject f = new org.json.JSONObject(engineJson).optJSONObject("framework");
            return f == null ? null : f.optJSONObject(String.valueOf(port));
        } catch (Throwable t) { return null; }
    }

    /** always, demand or manual; a port the table does not declare is manual (Core never starts what it does not know) */
    public static String keep(int port, String engineJson) {
        String[] s = server(port);
        if (s == null) return "manual";
        org.json.JSONObject o = own(port, engineJson);
        String k = o == null ? "" : o.optString("keep", "");
        if ("always".equals(k) || "demand".equals(k) || "manual".equals(k)) return k;
        return s.length > 4 ? s[4] : "manual";
    }

    /** minutes without a request before a demand server sleeps; 0 = never (always and manual servers never sleep) */
    public static int idle(int port, String engineJson) {
        if (!"demand".equals(keep(port, engineJson))) return 0;
        org.json.JSONObject o = own(port, engineJson);
        if (o != null && o.has("idle")) { int v = o.optInt("idle", -1); if (v >= 0 && v <= 720) return v; }
        String[] s = server(port);
        try { return s != null && s.length > 5 ? Integer.parseInt(s[5]) : 0; } catch (NumberFormatException e) { return 0; }
    }

    public static boolean wakeable(int port, String engineJson) { return !"manual".equals(keep(port, engineJson)); }

    /**
     * The server Core should start for a job that found none: the first one of the job's order that is down and not manual
     * (a loading one is taken too: it is waited for, not started twice). 0 = none to start.
     */
    public static int target(String jobName, ModelGate.Probe probe, String engineJson) {
        ModelGate.Job j = ModelGate.job(jobName);
        if (j == null) return 0;
        for (int port : j.ports) {
            if (!wakeable(port, engineJson)) continue;
            ModelGate.Health h = probe == null ? ModelGate.Health.DOWN : probe.look(port);
            if (h == ModelGate.Health.DOWN || h == ModelGate.Health.LOADING) return port;
        }
        return 0;
    }

    /** a port named by digits (a declared server) or a job's first port Core may start; 0 = nothing to start */
    public static int portOf(String jobOrPort, String engineJson) {
        if (jobOrPort == null) return 0;
        if (jobOrPort.matches("\\d{4,5}")) { int p = Integer.parseInt(jobOrPort); return server(p) != null && wakeable(p, engineJson) ? p : 0; }
        ModelGate.Job j = ModelGate.job(jobOrPort);
        if (j == null) return 0;
        for (int p : j.ports) if (wakeable(p, engineJson)) return p;
        return 0;
    }

    /**
     * The Termux script that starts one server: nothing when it already answers (UP); its start.sh when the phone has the
     * real RAM its model needs (1.2 x the file + 400 MB), counting what background apps can move to RAM Plus; when it does
     * not, the other demand servers stop first (never an always or manual one). Prints READY, UP, STOPPED p, RAMPLUS,
     * NOMEM need free move, NOWAKE (no start.sh: Chat never started this port) as Parallel's ladder reads them.
     */
    public static String wakeScript(int port, String engineJson) {
        StringBuilder stop = new StringBuilder();
        for (String[] s : ModelRoles.SERVERS) {
            int p = Integer.parseInt(s[0]);
            if (p != port && "demand".equals(keep(p, engineJson))) stop.append(stop.length() > 0 ? " " : "").append(p);
        }
        String D = "$HOME/.meridian/ports/" + port;
        return "S=\"" + D + "/start.sh\"\n"
            + "curl -s -m 2 http://127.0.0.1:" + port + "/health 2>/dev/null | grep -q ok && { echo READY; echo UP; exit 0; }\n"
            + "[ -f \"$S\" ] || { echo NOWAKE; exit 0; }\n"
            + "F=$(sed -n \"s/^F='\\(.*\\)'$/\\1/p\" \"$S\" | head -n 1); NEED=0\n"
            + "[ -n \"$F\" ] && [ -f \"$F\" ] && NEED=$(( $(stat -c %s \"$F\") / 1048576 * 12 / 10 + 400 ))\n"
            + "free_mb() { awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo; }\n"
            + "move_mb() { awk '/^SwapFree:/ {s=$2} /^Inactive\\(anon\\):/ {i=$2} END {print int((s<i?s:i) / 1024)}' /proc/meminfo; }\n"
            + "FREE=$(free_mb); MOVE=$(move_mb); [ -n \"$MOVE\" ] || MOVE=0\n"
            + "if [ -n \"$FREE\" ] && [ \"$FREE\" -lt \"$NEED\" ]; then\n"
            + "  for P in " + (stop.length() > 0 ? stop : "none") + "; do [ \"$P\" = none ] && continue; for p in $(pgrep -x llama-server); do tr \"\\0\" \" \" < /proc/$p/cmdline | grep -q -- \"--port $P \" && { kill $p; echo \"STOPPED $P\"; }; done; done\n"
            + "  sleep 3; FREE=$(free_mb); MOVE=$(move_mb); [ -n \"$MOVE\" ] || MOVE=0\n"
            + "  if [ \"$FREE\" -lt \"$NEED\" ]; then [ $((FREE + MOVE)) -ge \"$NEED\" ] && echo \"RAMPLUS $NEED $FREE $MOVE\" || { echo \"NOMEM $NEED $FREE $MOVE\"; exit 0; }; fi\n"
            + "fi\n"
            + "sh \"$S\"";
    }
}
