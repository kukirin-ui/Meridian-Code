package meridian.engine.residency;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.engine.memory.Fit;
import meridian.engine.memory.Room;
import meridian.engine.portpreset.Preset;

/**
 * Aurora's Turbo: her model port on the cores that are fastest for a model on this phone, every layer on the GPU and the
 * largest context Core's one Fit allows, up to 65,536 (engine/fit Room). The cores come from the optimizer (native/tune,
 * op start): measured here, else published for the chip, else the big ones. All cores at once is not faster: on the S26
 * cores 6-9 with four threads are the fastest (github.com/kukirin-ui/s26-llamacpp-tuning), the small ones only wait. Off puts back exactly what the preset had before. Only Core restarts the port (WorkService,
 * kind "turbo"); this class only decides, from the port's own preset and model file (PortFit.factsScript), and writes
 * the Termux lines that change the preset through engine/port-preset's change.sh, so every step is kept and undoable.
 * When the memory does not allow it, or the Fit cannot tell, it says so and changes nothing.
 */
public final class Turbo {
    private Turbo() { }

    /** the threads and cores a GPU model is fastest with, and how that is known (the optimizer's answer) */
    public static final class Cores {
        final String threads, cores, from;
        public Cores(int threads, String cores, String from) { this.threads = String.valueOf(threads); this.cores = cores; this.from = from; }
    }
    /** what Turbo changes in a preset, in this order */
    public static final List<String> KEYS = List.of("THREADS", "CORES", "NGL", "CTX");
    /** where the preset's own values wait while Turbo is on (rule 5: ~/.meridian/<place>/<area>-<id>) */
    public static String saved(int port) { return "$HOME/.meridian/state/engine-residency-manager/turbo-" + port + ".env"; }

    public static final class Plan {
        public final boolean ok; public final String why;
        public final int port;
        /** the preset's values now and what Turbo sets, keyed by KEYS */
        public final Map<String, String> before, after;
        public final Fit.Result fit;
        Plan(boolean ok, String why, int port, Map<String, String> before, Map<String, String> after, Fit.Result fit) {
            this.ok = ok; this.why = why; this.port = port; this.before = before; this.after = after; this.fit = fit;
        }
        static Plan no(int port, String why) { return new Plan(false, why, port, Map.of(), Map.of(), null); }
        /** one sentence for the owner */
        public String words() {
            if (!ok) return why;
            return "Port " + port + ": " + after.get("THREADS") + " threads on cores " + after.get("CORES") + ", all layers on the GPU, context "
                + after.get("CTX") + " (was " + before.get("THREADS") + " threads, cores " + before.get("CORES") + ", " + before.get("NGL")
                + " GPU layers, context " + before.get("CTX") + ").";
        }
    }

    /**
     * Turbo on for the port in facts (PortFit.factsScript's output). availMb: MemAvailable now. running: the port's server
     * runs now, so the memory it holds comes back when it restarts (its own Fit, from the same preset).
     */
    public static Plan on(String facts, long availMb, Cores best, boolean running, Fit.Policy policy) {
        Preset p = PortFit.preset(facts);
        if (p == null) return Plan.no(0, "The port has no preset on the phone, so Turbo has nothing to change.");
        int port; try { port = p.port(); } catch (NumberFormatException e) { return Plan.no(0, "The port's preset has no port number."); }
        if ("litert".equals(p.get("BUILD"))) return Plan.no(port, "Port " + port + " runs LiteRT-LM, which Turbo does not tune.");
        if (!"chat".equals(p.role())) return Plan.no(port, "Port " + port + " is not a chat model, so it is not Aurora's.");
        if (best == null || best.cores.isEmpty()) return Plan.no(port, "Core could not read the phone's cores.");
        if (availMb < 0) return Plan.no(port, "Core could not read the free memory, so Turbo does not guess.");
        Fit.Policy pol = policy == null ? new Fit.Policy() : policy;
        long free = availMb;
        if (running) {
            Fit.Result now = PortFit.fit(facts, availMb, pol);
            if (now == null || now.needMb < 0) return Plan.no(port, "Core's memory check cannot tell how much port " + port + " holds now, so Turbo does not guess.");
            free += now.needMb;
        }
        Map<String, String> before = new LinkedHashMap<>();
        for (String k : KEYS) before.put(k, p.get(k));
        int ctxNow; try { ctxNow = Integer.parseInt(p.get("CTX")); } catch (NumberFormatException e) { ctxNow = 4096; }
        long room = free;
        Map<String, String> after = new LinkedHashMap<>();
        after.put("THREADS", best.threads); after.put("CORES", best.cores); after.put("NGL", "99");
        Room.Pick r = Room.largest(Math.min(ctxNow, Room.MAX), Room.MAX, ctx -> {
            Map<String, String> v = new LinkedHashMap<>(after); v.put("CTX", String.valueOf(ctx));
            return PortFit.fit(with(facts, v), room, pol);
        });
        if (r.fit == null) return Plan.no(port, "The port's preset could not be read.");
        if (r.fit.status == Fit.Status.UNKNOWN) return Plan.no(port, "Core's memory check cannot tell for this model (" + r.fit.why + "), so Turbo does not guess.");
        if (r.ctx > 0) { after.put("CTX", String.valueOf(r.ctx)); return new Plan(true, "", port, before, after, r.fit); }
        return new Plan(false, "The memory does not allow Turbo now: with all layers on the GPU, even context " + Math.min(ctxNow, Room.MAX)
            + " needs " + r.fit.needMb + " MB and " + free + " MB is free (" + pol.marginMb + " MB kept free). Nothing was changed.",
            port, before, Map.of(), r.fit);
    }

    /** the facts with some preset values changed, for the Fit */
    static String with(String facts, Map<String, String> v) {
        StringBuilder b = new StringBuilder();
        boolean in = false;
        for (String l : facts.split("\n", -1)) {
            if (l.equals("PRESET")) in = true; else if (l.equals("END")) in = false;
            String out = l;
            if (in) for (Map.Entry<String, String> e : v.entrySet()) if (l.startsWith(e.getKey() + "='")) out = e.getKey() + "='" + e.getValue() + "'";
            b.append(out).append('\n');
        }
        return b.substring(0, b.length() - 1);
    }

    /** the Termux lines for Turbo on: keep the preset's values (once), change each key through change.sh, then stop the
     *  port so Core starts it again with the new preset. A refused change takes back the ones already made. */
    public static String onScript(Plan p) {
        if (!p.ok) throw new IllegalArgumentException(p.why);
        StringBuilder s = new StringBuilder(head(p.port));
        s.append("if [ ! -f \"$S\" ]; then printf '%s\\n'");
        for (String k : KEYS) s.append(" ").append(sq(k + "='" + p.before.get(k) + "'"));
        s.append(" > \"$S.part\" && mv \"$S.part\" \"$S\" || { echo \"TURBO-FAILED the preset's own values could not be kept\"; exit 1; }; fi\n");
        s.append("n=0\n");
        for (String k : KEYS) s.append("put ").append(k).append(' ').append(sq(p.after.get(k))).append('\n');
        return s.append(tail(p.port)).toString();
    }

    /** the Termux lines for Turbo off: the kept values back through change.sh, the kept file removed, the port stopped */
    public static String offScript(int port) {
        StringBuilder s = new StringBuilder(head(port));
        s.append("[ -f \"$S\" ] || { echo \"TURBO-OFF-ALREADY " + port + "\"; exit 0; }\n");
        s.append("n=0\n");
        for (String k : KEYS) s.append("V=$(sed -n \"s/^" + k + "='\\(.*\\)'$/\\1/p\" \"$S\" | head -n 1); put " + k + " \"$V\"\n");
        s.append("rm -f \"$S\"\n");
        return s.append(tail(port)).toString();
    }

    /** which ports have Turbo on now: lines "TURBO-ON port" */
    public static String stateScript() {
        return "for f in \"$HOME/.meridian/state/engine-residency-manager\"/turbo-*.env; do [ -f \"$f\" ] || continue; "
            + "p=${f##*/turbo-}; echo \"TURBO-ON ${p%.env}\"; done; echo TURBO-STATE";
    }

    private static String head(int port) {
        return "S=\"" + saved(port) + "\"; mkdir -p \"${S%/*}\" || exit 1\n"
            + "C=\"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/port-preset/script/change.sh\"\n"
            + "[ -f \"$C\" ] || { echo \"TURBO-FAILED Core's setup has not installed the preset tools\"; exit 1; }\n"
            + "P=\"$HOME/.meridian/ports/" + port + "/preset.env\"\n"
            + "put() { [ \"$(sed -n \"s/^$1='\\\\(.*\\\\)'$/\\\\1/p\" \"$P\" | head -n 1)\" = \"$2\" ] && { echo \"SAME $1\"; return 0; }; "
            + "R=$(sh \"$C\" " + port + " \"$1\" \"$2\"); echo \"$R\"; case \"$R\" in OK*) n=$((n+1));; "
            + "*) while [ $n -gt 0 ]; do sh \"$C\" " + port + " --undo >/dev/null; n=$((n-1)); done; echo \"TURBO-FAILED $1: $R\"; exit 1;; esac; }\n";
    }

    private static String tail(int port) {
        return "sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/stop-port/script/stop.sh\" " + port + "\necho TURBO-SET " + port + "\n";
    }

    static String sq(String s) { return "'" + s.replace("'", "'\\''") + "'"; }

    /** the ports in stateScript's output that have Turbo on */
    public static List<Integer> on(String stateOut) {
        List<Integer> l = new ArrayList<>();
        if (stateOut == null) return l;
        for (String x : stateOut.split("\n")) if (x.startsWith("TURBO-ON ")) try { l.add(Integer.parseInt(x.substring(9).trim())); } catch (NumberFormatException ignored) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ }
        return l;
    }
}
