package meridian.engine.composer;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.engine.flags.Flags;
import meridian.kernel.jscompat.Js;

/**
 * One model's settings, composed (the old Chat meshTune, meshTuneFor and portTune): the owner's defaults for every model,
 * then the model's own settings (saved before 3.0.37: moved once), then a seat's role preset where the model leaves cores
 * and threads empty. The result (tu) is what settings-to-flags reads. Values keep the types the old code gave them.
 */
public final class Composer {
    private Composer() { }

    static Object or(Object v, Object def) { return v == null || "".equals(v) ? def : v; }

    /** The owner's defaults for every model (Tweaks: threads, GPU layers, context, thinking, reply length, heat pause). */
    public static Map<String, Object> defaults(Map<String, Object> t) {
        if (t == null) t = Map.of();
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("threads", nz(Js.number(t.get("threads")), 2)); Object ngl = t.get("ngl");
        d.put("ngl", ngl == null || "".equals(ngl) ? 99.0 : Js.number(ngl));
        d.put("ctx", nz(Js.number(t.get("ctx")), 8192)); d.put("think", Js.truthy(t.get("think")));
        d.put("freeRam", !Boolean.FALSE.equals(t.get("freeRam"))); d.put("auto", !Boolean.FALSE.equals(t.get("auto")));
        String n = t.containsKey("n") ? (t.get("n") == null ? "null" : Js.string(t.get("n"))) : "undefined";
        d.put("n", n.matches("\\d+") ? n : "");
        double h = Js.number(t.get("heatC")); d.put("heatC", h >= 30 ? h : 0.0);   // 0 = off until the owner sets it
        return d;
    }
    /** JavaScript's x || def for a number: 0 and NaN give def */
    static double nz(double x, double def) { return x == 0 || Double.isNaN(x) ? def : x; }

    private static final Pattern CORES = Pattern.compile("^\\d+(-\\d+)?(,\\d+(-\\d+)?)*");

    /**
     * A model's settings: its own where set, else the owner's defaults. tune: the model's saved settings (moved in place
     * once, as before); meshDefaults: the owner's raw defaults; xclipse: the GPU is an Xclipse (Samsung's Vulkan driver: flash
     * attention off reads long prompts about ten times faster there, so it is off by default when the model leaves it empty).
     */
    public static Map<String, Object> forModel(Map<String, Object> tune, Map<String, Object> meshDefaults, boolean xclipse) {
        Map<String, Object> d = defaults(meshDefaults), t = Flags.tuneMigrate(tune == null ? new LinkedHashMap<>() : tune);
        Object beV = or(t.get("backend"), "gpu");
        boolean s26 = !"cpu".equals(beV) && xclipse;
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("backend", beV);
        o.put("threads", nz(Js.number(or(t.get("threads"), d.get("threads"))), 2));
        o.put("ngl", Js.number(or(t.get("ngl"), d.get("ngl"))));
        o.put("ctx", nz(Js.number(or(t.get("ctx"), d.get("ctx"))), 8192));
        o.put("b", or(t.get("b"), "")); o.put("ub", or(t.get("ub"), ""));
        o.put("fa", or(t.get("fa"), s26 ? "off" : "auto")); o.put("ctk", or(t.get("ctk"), "f16")); o.put("bin", or(t.get("bin"), ""));
        o.put("s26", s26 && (t.get("fa") == null || "".equals(t.get("fa"))));
        o.put("n", or(t.get("n"), d.get("n")));
        Object th = or(t.get("think"), d.get("think")); o.put("think", Boolean.TRUE.equals(th) || "true".equals(th));
        o.put("extra", or(t.get("extra"), "")); o.put("sme", Flags.smeMode(or(t.get("sme"), "")));
        Map<String, Object> adv = new LinkedHashMap<>(); for (String k : Flags.ADV_KEYS) adv.put(k, Js.string(or(t.get(k), ""))); o.put("adv", adv);
        Matcher c = CORES.matcher(Js.string(or(t.get("cores"), "")).replaceAll(Js.SPACE + "+", ""));
        o.put("cores", c.find() ? c.group() : "");
        return o;
    }

    /* ---------------------------------------------------------------- a seat's role (ports-page.js ROLE) */

    /** where each seat runs on a 10-core Exynos with an Xclipse GPU (cores 6-9 are the big ones): port -> cores, threads */
    public static final Map<Integer, Object[]> ROLE = Map.of(8080, new Object[] { "6-9", 4.0 }, 8081, new Object[] { "2-5", 4.0 }, 8082, new Object[] { "0-1", 2.0 });

    /** the role preset fills only what the model's own settings leave empty, and only on such a phone (big) */
    public static Map<String, Object> role(int port, Map<String, Object> raw, boolean big) {
        Object[] r = ROLE.get(port); Map<String, Object> out = new LinkedHashMap<>();
        if (raw == null) raw = Map.of();
        if (r == null || !big) return out;
        if (raw.get("cores") == null || "".equals(raw.get("cores"))) { out.put("cores", r[0]); if (raw.get("threads") == null || "".equals(raw.get("threads"))) out.put("threads", r[1]); }
        return out;
    }

    /** tu with the seat's role applied. xclipse and cores: the phone's GPU and core count. */
    public static Map<String, Object> forPort(Map<String, Object> tu, Map<String, Object> tune, int port, boolean xclipse, int cores) {
        Map<String, Object> r = role(port, tune, xclipse && cores >= 10);
        if (r.isEmpty()) return tu;
        Map<String, Object> o = new LinkedHashMap<>(tu); o.putAll(r); return o;
    }

    /* ---------------------------------------------------------------- sampling the model's makers recommend */

    /** The cards (conf/model-cards.json): a family matched on the file or name, its plain and thinking sampling. */
    public static final class Cards {
        final List<Object[]> cards = new ArrayList<>();
        @SuppressWarnings("unchecked")
        public Cards(Map<String, Object> json) {
            for (Object o : (List<Object>) json.get("cards")) {
                Map<String, Object> c = (Map<String, Object>) o;
                cards.add(new Object[] { Js.re((String) c.get("match"), String.valueOf(c.get("flags")).contains("i") ? Js.I : 0), c.get("plain"), c.get("think") });
            }
        }
        /** the values for this file or name, or none */
        @SuppressWarnings("unchecked")
        public Map<String, Object> sampling(String id, boolean think) {
            for (Object[] c : cards) if (((Pattern) c[0]).matcher(id).find()) return new LinkedHashMap<>((Map<String, Object>) (think ? c[2] : c[1]));
            return new LinkedHashMap<>();
        }
    }

    private static final Map<String, String> OWN = Map.of("temperature", "temp", "top_p", "topp", "top_k", "topk", "min_p", "minp");

    /** Sampling per request: the makers' values, except where the owner typed one in Tweaks (the server flag then holds). */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> sampling(Cards cards, Map<String, Object> m, Map<String, Object> tu, boolean think) {
        if (m == null) return new LinkedHashMap<>();
        Object id = Js.truthy(m.get("file")) ? m.get("file") : Js.truthy(m.get("name")) ? m.get("name") : "";
        Map<String, Object> want = cards.sampling(Js.string(id), think), out = new LinkedHashMap<>();
        if (want.isEmpty()) return out;
        Map<String, Object> a = Js.truthy(tu.get("adv")) ? (Map<String, Object>) tu.get("adv") : Map.of();
        for (Map.Entry<String, Object> e : want.entrySet()) {
            String k = OWN.get(e.getKey()); Object v = k == null ? null : a.get(k);
            if (v == null || Js.trim(Js.string(v)).isEmpty()) out.put(e.getKey(), e.getValue());
        }
        return out;
    }

    /* ---------------------------------------------------------------- presets: the run part (Tweaks › Pro) */

    public static final List<String> RUN_KEYS;
    static { List<String> l = new ArrayList<>(List.of("backend", "threads", "ngl", "ctx", "b", "ub", "fa", "ctk", "n", "think", "extra", "cores", "sme")); l.addAll(Flags.ADV_KEYS); RUN_KEYS = List.copyOf(l); }

    /** a model's run settings as a preset keeps them: what is set */
    public static Map<String, Object> captureRun(Map<String, Object> tune) {
        Map<String, Object> p = new LinkedHashMap<>();
        for (String k : RUN_KEYS) { if (tune == null || !tune.containsKey(k)) continue; Object v = tune.get(k); if (!"".equals(v)) p.put(k, v); }
        return p;
    }
    /** a preset's run settings onto a model's (only options that still exist); returns the new settings */
    public static Map<String, Object> applyRun(Map<String, Object> run, Map<String, Object> tune) {
        Map<String, Object> o = new LinkedHashMap<>(tune == null ? Map.of() : tune);
        for (String k : RUN_KEYS) if (run.containsKey(k)) o.put(k, run.get(k));
        return o;
    }
    /** an imported preset's run settings: known keys only, text at most 120 units, true and false kept */
    public static Map<String, Object> cleanRun(Map<String, Object> run) {
        Map<String, Object> o = new LinkedHashMap<>();
        for (String k : RUN_KEYS) {
            if (!run.containsKey(k)) continue; Object v = run.get(k);
            if (v instanceof Boolean) o.put(k, v); else { String s = v == null ? "null" : Js.string(v); o.put(k, s.length() > 120 ? s.substring(0, 120) : s); }
        }
        return o;
    }

    /* ---------------------------------------------------------------- Auto-tune's helpers */

    public static final double[] CTX_STEPS = { 4096, 8192, 12288, 16384, 24576, 32768 };

    /**
     * The longest context step that fits in 85% of the RAM available now and the model's trained context, if longer than
     * the one set; 0 otherwise. memAvailKb: /proc/meminfo's MemAvailable; need: (ctx, cache type) -> bytes (memory-estimator).
     */
    public static double fitCtx(double trainCtx, double memAvailKb, Map<String, Object> tu, BiFunction<Double, String, Double> need) {
        if (memAvailKb == 0 || Double.isNaN(memAvailKb)) return 0;
        double avail = memAvailKb * 1024, cap = trainCtx != 0 && !Double.isNaN(trainCtx) ? trainCtx : 32768, best = 0;
        Object ctk = Js.truthy(tu.get("ctk")) ? tu.get("ctk") : "f16";
        for (double c : CTX_STEPS) if (c <= cap && need.apply(c, Js.string(ctk)) <= avail * 0.85) best = c;
        double set = Js.truthy(tu.get("ctx")) ? Js.number(tu.get("ctx")) : 0;
        return best > set ? best : 0;
    }

    /** llama-bench's -ngl for settings s (layers: the model's, 32 when unknown) */
    public static double benchNgl(double layers, Map<String, Object> s) {
        double l = layers != 0 && !Double.isNaN(layers) ? layers : 32; Object b = s.get("backend"); double n = Js.number(s.get("ngl"));
        if ("cpu".equals(b)) return 0;
        if ("gpu-ffn".equals(b) || "gpu-attn".equals(b)) return 99;
        if ("hybrid".equals(b)) return n > 0 && n < l ? n : Math.max(1, Math.floor(l / 2));
        return n > 0 ? n : 99;
    }

    /** a taskset core list ("6-8", "4,5,6") as llama-bench's -C mask ("0x1C0"); "" for none. A core listed twice counts twice, as before. */
    public static String coresMask(Object c) {
        double v = 0; boolean any = false;
        for (String p : (Js.truthy(c) ? Js.string(c) : "").split(",", -1)) {
            Matcher r = Pattern.compile("(\\d+)(?:-(\\d+))?").matcher(Js.trim(p)); if (!r.matches()) continue;
            double a = Double.parseDouble(r.group(1)), z = Double.parseDouble(r.group(2) != null ? r.group(2) : r.group(1));
            for (double i = a; i <= z; i++) { v += Math.pow(2, i); any = true; }
        }
        if (!any) return "";
        return "0x" + (Double.isInfinite(v) ? "INFINITY" : new BigDecimal(v).toBigInteger().toString(16).toUpperCase());
    }
}
