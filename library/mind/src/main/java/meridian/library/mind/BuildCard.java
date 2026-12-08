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
        b.add("Data: " + data());
        m.put("body", String.join("\n", b));
        return m;
    }

    /** the same, for a reader (proven-settings): one JSON line at the card's end */
    public String data() {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("port", port); d.put("role", role); d.put("model", model); d.put("modelBytes", (double) modelBytes); d.put("build", build); d.put("device", device);
        d.put("ctx", ctx); d.put("threads", threads); d.put("cores", cores); d.put("ngl", ngl); d.put("args", args);
        d.put("ok", ok); d.put("why", why); d.put("pp", ppTps); d.put("tg", tgTps); d.put("rssMb", (double) rssMb); d.put("fitNeedMb", (double) fitNeedMb);
        if (!Double.isNaN(tempC)) d.put("tempC", tempC);
        return meridian.kernel.json.Json.json(d);
    }

    /** a card's Data line read back; null when the body has none */
    @SuppressWarnings("unchecked")
    public static BuildCard of(String body) {
        int i = body == null ? -1 : body.lastIndexOf("\nData: ");
        if (i < 0) return null;
        Map<String, Object> d = (Map<String, Object>) meridian.kernel.json.Json.parse(body.substring(i + 7).trim());
        BuildCard c = new BuildCard();
        c.port = s(d, "port"); c.role = s(d, "role"); c.model = s(d, "model"); c.modelBytes = (long) n(d, "modelBytes"); c.build = s(d, "build"); c.device = s(d, "device");
        c.ctx = s(d, "ctx"); c.threads = s(d, "threads"); c.cores = s(d, "cores"); c.ngl = s(d, "ngl"); c.args = s(d, "args");
        c.ok = Boolean.TRUE.equals(d.get("ok")); c.why = s(d, "why"); c.ppTps = n(d, "pp"); c.tgTps = n(d, "tg"); c.rssMb = (long) n(d, "rssMb"); c.fitNeedMb = (long) n(d, "fitNeedMb");
        c.tempC = d.containsKey("tempC") ? n(d, "tempC") : Double.NaN;
        return c;
    }
    private static String s(Map<String, Object> d, String k) { Object v = d.get(k); return v == null ? "" : String.valueOf(v); }
    private static double n(Map<String, Object> d, String k) { Object v = d.get(k); return v instanceof Number ? ((Number) v).doubleValue() : 0; }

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
