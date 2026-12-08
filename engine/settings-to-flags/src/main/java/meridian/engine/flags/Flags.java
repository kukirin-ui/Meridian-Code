package meridian.engine.flags;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * A model's composed settings to llama-server's options and the start script's settings lines (the old Chat 3.0.x code,
 * answer for answer). tu: the composed settings (config-composer); m: the model as the catalogue keeps it. Both are kept
 * as the old code kept them, values of any type read as JavaScript read them: what the owner typed may be text or a number.
 */
public final class Flags {
    private Flags() { }

    public static final String TERMUX_HOME = "/data/data/com.termux/files/home", TERMUX_MODELS = TERMUX_HOME + "/models";

    /** a shell word in single quotes */
    public static String sq(Object v) { return "'" + Js.string(v).replace("'", "'\\''") + "'"; }

    /* ---------------------------------------------------------------- llama-server's own options (Tweaks › Advanced) */

    public static final List<String> ADV_KEYS = List.of("mlock", "mmap", "ncmoe", "moe", "prio", "poll", "cpustrict", "cram", "slots", "slotcap", "temp", "topk", "topp", "minp",
        "tb", "ropes", "spec", "dmax");
    public static final List<String> SPEC_KEYS = List.of("spec", "dmax"), MEM_KEYS = List.of("cram", "slots", "slotcap", "moe");

    private static final class Adv { final Pattern p; final UnaryOperator<String> f; Adv(String p, UnaryOperator<String> f) { this.p = Pattern.compile(p); this.f = f; } }
    private static final Map<String, Adv> ADV = new LinkedHashMap<>();
    static {
        /* mlock and mmap are one flag upstream now (-lm/--load-mode): loadMode builds it */
        ADV.put("mlock", new Adv("on", v -> "")); ADV.put("mmap", new Adv("off", v -> ""));
        ADV.put("ncmoe", new Adv("\\d{1,3}", v -> "--n-cpu-moe " + v)); ADV.put("prio", new Adv("[0-3]", v -> "--prio " + v));
        ADV.put("poll", new Adv("\\d{1,3}", v -> "--poll " + Js.string(Math.min(100, Js.number(v))))); ADV.put("cpustrict", new Adv("on", v -> "--cpu-strict 1"));
        ADV.put("temp", new Adv("\\d(\\.\\d{1,2})?", v -> "--temp " + v)); ADV.put("topk", new Adv("\\d{1,3}", v -> "--top-k " + v));
        ADV.put("topp", new Adv("(0(\\.\\d{1,3})?|1(\\.0+)?)", v -> "--top-p " + v)); ADV.put("minp", new Adv("(0(\\.\\d{1,3})?|1(\\.0+)?)", v -> "--min-p " + v));
        /* upstream renamed --draft-max to --spec-draft-n-max (the old name now stops the server); specOpts builds both */
        ADV.put("dmax", new Adv("\\d{1,2}", v -> "--spec-draft-n-max " + v)); ADV.put("spec", new Adv("(auto|mtp|ngram|draft|off)", v -> v));
        ADV.put("cram", new Adv("-?\\d{1,5}", v -> "--cache-ram " + v)); ADV.put("slots", new Adv("(on|off)", v -> v));
        ADV.put("slotcap", new Adv("\\d{2,5}", v -> v)); ADV.put("moe", new Adv("(auto|off)", v -> v));
        ADV.put("tb", new Adv("\\d{1,2}", v -> "-tb " + v));
        /* longer context: YaRN stretches the model's trained context 2 or 4 times */
        ADV.put("ropes", new Adv("[24]", v -> "--rope-scaling yarn --rope-scale " + v));
    }

    @SuppressWarnings("unchecked")
    static Object adv(Map<String, Object> tu, String k) { Object a = tu.get("adv"); return Js.truthy(a) && a instanceof Map ? ((Map<String, Object>) a).get(k) : null; }

    /** the owner's value for an advanced option is set and has its form */
    public static boolean advOk(Map<String, Object> tu, String k) {
        Object v = adv(tu, k); Adv a = ADV.get(k);
        return Js.truthy(v) && a != null && a.p.matcher(Js.string(v)).matches();
    }

    /* ---------------------------------------------------------------- settings saved before 3.0.37 */

    /** a CPU mask (0x3C0) as cores ("6-9"); "" for none. A negative mask (which made the old loop run forever) is none. */
    public static String maskCores(Object mask) {
        String s = (Js.truthy(mask) ? Js.string(mask) : "").replaceFirst("^(?i)0x", "");
        double n = parseHex(s); if (n == 0 || Double.isNaN(n) || n < 0) return "";
        List<Integer> on = new ArrayList<>();
        for (int c = 0; n != 0; c++, n = Math.floor(n / 2)) if (n % 2 == 1) on.add(c);
        List<int[]> r = new ArrayList<>();
        for (int c : on) { int[] l = r.isEmpty() ? null : r.get(r.size() - 1); if (l != null && l[1] == c - 1) l[1] = c; else r.add(new int[] { c, c }); }
        StringBuilder b = new StringBuilder();
        for (int[] x : r) { if (b.length() > 0) b.append(','); b.append(x[0] == x[1] ? String.valueOf(x[0]) : x[0] + "-" + x[1]); }
        return b.toString();
    }
    /** parseInt(s, 16): white space first, a sign, a 0x, then as many hex digits as there are; NaN for none */
    static double parseHex(String s) {
        Matcher m = Pattern.compile("^" + Js.SPACE + "*([+-]?)(?:0[xX])?([0-9a-fA-F]+)").matcher(s);
        if (!m.find()) return Double.NaN;
        double v = new BigInteger(m.group(2), 16).doubleValue();
        return "-".equals(m.group(1)) ? -v : v;
    }

    public static final List<String> ADV_GONE = List.of("creuse", "nkvo", "rep", "pres", "freq", "seed", "miro", "typ", "xtc", "dry", "thttp", "dev", "nopoff", "ot", "kvu", "swafull", "ropefb", "ropefs", "ngn", "ngm", "draft", "cpumask");

    /** moves settings saved before 3.0.37 into the merged options once (in place) */
    public static Map<String, Object> tuneMigrate(Map<String, Object> t) {
        if (t == null || Js.truthy(t.get("v37"))) return t;
        if (Js.truthy(t.get("cpumask")) && !Js.truthy(t.get("cores"))) t.put("cores", maskCores(t.get("cpumask")));
        if (Js.truthy(t.get("ropes")) && !Js.string(t.get("ropes")).matches("[24]")) t.remove("ropes");
        for (String k : ADV_GONE) t.remove(k);
        t.put("v37", 1.0); return t;
    }

    /* ---------------------------------------------------------------- what every llama.cpp program starts with */

    /**
     * The owner's own build when chosen, the Vulkan driver and switches chosen (~/.meridian/vk_icd, ~/.meridian/env), SME2
     * kernels as asked, no filename globbing. portEnv: the port's own environment (Tweaks › Ports), last so it wins; "" for none.
     */
    public static String llamaEnv(Map<String, Object> tu, Integer port, String portEnv) {
        String side = tu != null && "cpu".equals(tu.get("backend")) ? "cpu" : "gpu";
        Object bin = tu == null ? null : tu.get("bin");
        String pick = "build".equals(bin) || "package".equals(bin) ? "UB=" + ("build".equals(bin) ? "yes" : "no") + "\n"
            : "UB=\"\"; [ -f $HOME/.meridian/use_build ] && UB=$(cat $HOME/.meridian/use_build) && case \"$UB\" in \"\"|all|" + side + ") UB=yes;; *) UB=\"\";; esac\n";
        return "set -f\n" + pick
            + "[ \"$UB\" = yes ] && [ -x $HOME/.meridian/bin/llama-server ] && export PATH=\"$HOME/.meridian/bin:$PATH\" LD_LIBRARY_PATH=\"$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}\"\n"
            + "[ -s $HOME/.meridian/vk_icd ] && export VK_ICD_FILENAMES=\"$(cat $HOME/.meridian/vk_icd)\"\n"
            + "[ -f $HOME/.meridian/env ] && . $HOME/.meridian/env\n"
            + smeEnv(tu)
            + (port != null && port != 0 && portEnv != null ? portEnv : "");
    }

    /** SME2: llama.cpp reads GGML_KLEIDIAI_SME as a thread cap (unset = auto, 0 = off, N = at most N threads) */
    public static String smeMode(Object v) { String s = v == null ? "" : Js.string(v); return "off".equals(s) ? "off" : s.matches("[1-8]") ? s : "auto"; }
    public static String smeEnv(Map<String, Object> tu) {
        String s = tu != null ? smeMode(tu.get("sme")) : "auto";
        return "off".equals(s) ? "export GGML_KLEIDIAI_SME=0\n" : "auto".equals(s) ? "[ \"$GGML_KLEIDIAI_SME\" = 1 ] && unset GGML_KLEIDIAI_SME\n" : "export GGML_KLEIDIAI_SME=" + s + "\n";
    }

    /* ---------------------------------------------------------------- where the model runs */

    @SuppressWarnings("unchecked")
    static Object layersOf(Map<String, Object> m) { Object meta = m == null ? null : m.get("meta"); return Js.truthy(meta) && meta instanceof Map ? ((Map<String, Object>) meta).get("layers") : null; }

    /** GPU layers for the chosen backend; CPU + GPU (hybrid) is the owner's own number, half the layers when none is set */
    public static Object ngl(Map<String, Object> m, Map<String, Object> tu) {
        Object be = tu.get("backend"), n = tu.get("ngl");
        if ("cpu".equals(be)) return 0.0;
        if ("hybrid".equals(be)) {
            Object l = layersOf(m);
            if (Js.finite(n) && Js.number(n) > 0) return Js.truthy(l) ? (Object) Math.min(Js.number(n), Js.number(l)) : n;
            return Js.truthy(l) ? Math.max(1, Math.floor(Js.number(l) / 2)) : 16.0;
        }
        return Js.finite(n) ? n : 99.0;
    }

    /** The split, in words: where each part of the model runs; ot: the -ot option it needs; warn: the owner should look. */
    public static final class Split { public final String ot, text; public final boolean warn; Split(String ot, boolean warn, String text) { this.ot = ot; this.warn = warn; this.text = text; } }

    public static Split split(Map<String, Object> m, Map<String, Object> tu) {
        Object l0 = layersOf(m); Object L = Js.truthy(l0) ? l0 : 0.0; Object n = ngl(m, tu), b = tu.get("backend"), tn = tu.get("ngl");
        String ls = Js.string(L), ns = Js.string(n);
        if ("cpu".equals(b)) return new Split("", false, "Everything on the CPU");
        if ("gpu-ffn".equals(b)) return new Split("-ot ffn_=CPU", false, "Attention on the GPU, feed-forward on the CPU, in every layer");
        if ("gpu-attn".equals(b)) return new Split("-ot attn_=CPU", false, "Feed-forward on the GPU, attention on the CPU, in every layer");
        if ("hybrid".equals(b)) {
            boolean lt = Js.truthy(L);
            if (!(Js.finite(tn) && Js.number(tn) > 0)) return new Split("", true, "No GPU layer count set: half (" + ns + (lt ? " of " + ls : "") + ") go to the GPU until you set one");
            if (lt && Js.number(tn) >= Js.number(L)) return new Split("", true, "All " + ls + " layers on the GPU: that is GPU, not a split. Set fewer than " + ls + " to split");
            return new Split("", false, ns + (lt ? " of " + ls : "") + " layers on the GPU, " + (lt ? Js.string(Js.number(L) - Js.number(n)) + " on the CPU" : "the rest on the CPU"));
        }
        return new Split("", false, Js.truthy(L) ? "All " + ls + " layers on the GPU" : "All layers on the GPU");
    }

    /** pins llama to the cores typed, e.g. "6-8" or "4,5,6" (taskset -c) */
    public static String ts(Map<String, Object> tu) {
        if (!Js.truthy(tu.get("cores"))) return "TS=\"\"\n";
        return "TS=\"\"; if command -v taskset >/dev/null 2>&1; then TS=\"taskset -c " + Js.string(tu.get("cores")) + "\"; else echo \"NOTE taskset is missing (pkg install util-linux); running on all cores\"; fi\n";
    }

    /* ---------------------------------------------------------------- memory, loading, thinking, the options line */

    public static boolean slotsOn(Map<String, Object> tu) { return !(tu != null && "off".equals(adv(tu, "slots"))); }

    @SuppressWarnings("unchecked")
    static boolean moe(Map<String, Object> m) { Object meta = m == null ? null : m.get("meta"); return Js.truthy(meta) && meta instanceof Map && Js.number(((Map<String, Object>) meta).get("experts")) > 1; }

    /** the prompt cache in RAM (--cache-ram), chats kept on disk (--slot-save-path, oldest dropped past the cap), and MoE
     *  experts left in mapped memory (--cpu-moe) when a MoE model runs on the GPU and no expert placement was set by hand */
    public static String memOpts(Map<String, Object> m, Map<String, Object> tu) {
        String cram = advOk(tu, "cram") ? Js.string(adv(tu, "cram")) : moe(m) ? "256" : "2048";
        double cap = advOk(tu, "slotcap") ? Js.number(adv(tu, "slotcap")) : 2048;
        boolean moeAuto = !"off".equals(adv(tu, "moe")) && !advOk(tu, "ncmoe");
        return "MEM=\"--cache-ram " + cram + "\"\n"
            + (slotsOn(tu) ? "S=\"$HOME/.meridian/slots\"; mkdir -p \"$S\"; MEM=\"$MEM --slot-save-path $S\"; ls -1t \"$S\" 2>/dev/null | { T=0; while IFS= read -r f; do z=$(stat -c %s \"$S/$f\" 2>/dev/null || echo 0); T=$((T+z)); [ $T -gt " + Js.string(cap * 1048576) + " ] && rm -f \"$S/$f\"; done; }\n" : "")
            + (moeAuto ? "[ \"$MOEN\" -gt 0 ] 2>/dev/null && [ \"$NGL\" != 0 ] && { MEM=\"$MEM --cpu-moe\"; echo \"MOE experts in mapped memory (--cpu-moe)\"; }\n" : "");
    }

    /** -lm/--load-mode (now) and the same choice for a build from before the rename (old). A MoE model is mapped unless
     *  the owner chose otherwise: read into RAM whole, Android ends Termux. */
    public static String[] loadMode(Map<String, Object> tu, Map<String, Object> m) {
        boolean ml = advOk(tu, "mlock"), nm = advOk(tu, "mmap");
        if (!ml && !nm) return moe(m) ? new String[] { "-lm mmap", "" } : new String[] { "", "" };
        return new String[] { "-lm " + (ml && nm ? "mlock" : ml ? "mmap+mlock" : "none"), (ml ? "--mlock" : "") + (ml && nm ? " " : "") + (nm ? "--no-mmap" : "") };
    }

    public static final int THINK_BUDGET = 1024;
    /** thinking flags, newest first; the start script steps down only when the server names the flag */
    public static List<String> thinkFlags(Map<String, Object> tu) {
        return Js.truthy(tu.get("think")) ? List.of("--reasoning-budget " + THINK_BUDGET) : List.of("-rea off", "--reasoning-budget 0", "--chat-template-kwargs {\"enable_thinking\":false}");
    }

    /** llama-server's options line for a model */
    public static String opts(Map<String, Object> tu, Map<String, Object> m) {
        List<String> o = new ArrayList<>(List.of("-np 1"));
        for (String k : ADV_KEYS) if (advOk(tu, k) && !SPEC_KEYS.contains(k) && !MEM_KEYS.contains(k)) { String f = ADV.get(k).f.apply(Js.string(adv(tu, k))); if (!f.isEmpty()) o.add(f); }
        String lm = loadMode(tu, m)[0]; if (!lm.isEmpty()) o.add(lm);
        if (Js.string(tu.get("b")).matches("\\d+")) o.add("-b " + Js.string(tu.get("b")));
        if (Js.string(tu.get("ub")).matches("\\d+")) o.add("-ub " + Js.string(tu.get("ub")));
        Object ctk = tu.get("ctk"); boolean qkv = Js.truthy(ctk) && !"f16".equals(ctk);
        if (qkv) o.add("-fa on");   // a quantized V cache needs flash attention
        else if ("on".equals(tu.get("fa")) || "off".equals(tu.get("fa"))) o.add("-fa " + tu.get("fa"));
        if (qkv) o.add("-ctk " + Js.string(ctk) + " -ctv " + Js.string(ctk));
        if (Js.string(tu.get("n")).matches("\\d+")) o.add("-n " + Js.string(tu.get("n")));
        Object ex = tu.get("extra"); boolean extra = !Js.trim(Js.truthy(ex) ? Js.string(ex) : "").isEmpty();
        if (extra) o.add(Js.trim(Js.string(ex).replaceAll("[;&|`$<>\\\\\n\r]", " ")));   // no shell, no line breaks
        if ("gpu-ffn".equals(tu.get("backend"))) o.add(o.size() - (extra ? 1 : 0), "-ot ffn_=CPU");
        else if ("gpu-attn".equals(tu.get("backend"))) o.add(o.size() - (extra ? 1 : 0), "-ot attn_=CPU");
        return String.join(" ", o);
    }

    static List<String> list(String... s) { return Arrays.asList(s); }
}
