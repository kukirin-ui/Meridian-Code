package meridian.library.mind;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The contract for a model build's result (bench-runner measures, proven-settings sends): one port's settings measured on
 * this phone, turned into the Mind's card and outcome. The card's id is the configuration itself (port, model file,
 * llama.cpp build, the device, every setting), so measuring the same configuration again updates the same card and a
 * changed one is another card. Trust is never set here: the card is put as SOURCE at most, and the outcome (scope
 * "measured") makes it OBSERVED when the run succeeded with its numbers; VERIFIED only from real use later.
 */
public final class BuildCard {
    /** what was run */
    public String port, role, model, build, device; public long modelBytes;
    public String ctx, threads, cores, ngl, args;
    /** what was measured: reading and writing tokens per second, the process's real RAM after load, the Fit's need, °C */
    public double ppTps, tgTps; public long rssMb, fitNeedMb; public double tempC = Double.NaN;
    /** true when the server started and answered; false with why when it did not */
    public boolean ok; public String why = "";

    /** the card's id: build-PORT- and 16 hex of the configuration */
    public String id() { return "build-" + port + "-" + Mind.sha256(String.join("\n", port, role, model, String.valueOf(modelBytes), build, device, ctx, threads, cores, ngl, args)).substring(0, 16); }

    void check() {
        if (port == null || !port.matches("\\d{4,5}")) throw new IllegalArgumentException("a build card needs its port");
        for (String[] f : new String[][] { { "role", role }, { "model", model }, { "build", build }, { "device", device } })
            if (f[1] == null || f[1].isEmpty()) throw new IllegalArgumentException("a build card needs its " + f[0]);
        if (ok && !(ppTps > 0 && tgTps > 0 && rssMb > 0)) throw new IllegalArgumentException("a successful run carries its speeds and its RAM");
    }

    /** the mind.put payload */
    public Map<String, Object> put() {
        check();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", "card"); m.put("id", id()); m.put("trust", "SOURCE");
        m.put("title", String.format(Locale.ROOT, "Port %s, %s: %s (%s build)", port, role, model, build));
        List<String> b = new ArrayList<>();
        b.add("Port: " + port + " (" + role + ")"); b.add("Model: " + model + " (" + modelBytes + " bytes)"); b.add("Build: " + build); b.add("Device: " + device);
        b.add("Settings: CTX " + ctx + ", THREADS " + threads + ", CORES " + cores + ", NGL " + ngl + ", ARGS " + args);
        if (ok) b.add(String.format(Locale.ROOT, "Measured: reading %.1f t/s, writing %.1f t/s, real RAM %d MB (the Fit said %d MB)%s", ppTps, tgTps, rssMb, fitNeedMb,
            Double.isNaN(tempC) ? "" : String.format(Locale.ROOT, ", %.0f °C", tempC)));
        else b.add("Did not run: " + why);
        m.put("body", String.join("\n", b));
        return m;
    }

    /** the mind.outcome payload: reward 1 for a run that worked with its numbers, 0 for one that did not */
    public Map<String, Object> outcome() {
        check();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("learner", "proven-settings"); m.put("action", "bench:" + port); m.put("ctx", id()); m.put("card", id());
        m.put("reward", ok ? 1.0 : 0.0); m.put("scope", "measured");
        m.put("evidence", ok ? String.format(Locale.ROOT, "measured on the phone: pp %.1f, tg %.1f t/s, %d MB", ppTps, tgTps, rssMb) : "measured on the phone: " + why);
        return m;
    }

    /** puts the card and its outcome as the caller; the Mind's answers to both */
    public List<Map<String, Object>> write(Mind mind, String caller) {
        List<Map<String, Object>> r = new ArrayList<>();
        r.add(mind.put(put(), caller)); r.add(mind.outcome(outcome(), caller)); return r;
    }
}
