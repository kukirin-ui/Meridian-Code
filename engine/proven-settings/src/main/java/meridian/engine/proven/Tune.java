package meridian.engine.proven;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.engine.gguf.Gguf;
import meridian.engine.portpreset.Preset;
import meridian.kernel.json.Json;
import meridian.kernel.trust.Trust;
import meridian.library.mind.BuildCard;
import meridian.library.mind.Mind;

/**
 * Auto-tweak for one port, the simple way (the owner's Simple Auto-Tweak, 2026-12-08):
 *   1. recognize the model on the port (family, size, quantisation, MoE) from its file name and header;
 *   2. start from what is known: the best card in Mind for this model on this phone (it ran here), else the known table
 *      (conf/baselines.json), else the port's own preset; the start always says where it came from;
 *   3. measure that start and a small ring around it, at most 7, one at a time, each only when the Fit says FIT;
 *   4. every result goes to Mind; the best three that ran are shown; the owner applies one to that port only.
 * Each port tunes and keeps its own: a port's presets, cards (build-PORT-...) and applied changes never touch another's.
 * The Fit is a guard here, not the start.
 */
public final class Tune {
    private Tune() { }

    public static final int MAX_RING = 7;

    /** what the model is */
    public static final class Model {
        public final String id, family, size, quant; public final boolean moe;
        Model(String family, String size, String quant, boolean moe) {
            this.family = family; this.size = size; this.quant = quant; this.moe = moe;
            this.id = (family + "-" + size + "-" + quant + (moe ? "-moe" : "")).toLowerCase(Locale.ROOT);
        }
    }
    static final Pattern QUANT = Pattern.compile("(?i)(IQ[1-4]_[A-Z]{1,3}|Q[2-8]_K(_[SML])?|Q[4-8]_[01]|BF16|F16|F32)");
    static final Pattern SIZE = Pattern.compile("(?i)(?:^|[^a-z0-9])(\\d+(?:\\.\\d+)?)b(?:-a\\d+(?:\\.\\d+)?b)?(?![a-z0-9])");
    static final Pattern FAMILY = Pattern.compile("(?i)^([a-z]+[0-9]*(?:\\.[0-9]+)?)");

    /** the model from its file name and header (meta may be null: the name alone) */
    public static Model recognize(String file, Gguf.Meta meta, long bytes) {
        String name = file.substring(file.lastIndexOf('/') + 1).replaceAll("(?i)\\.gguf$", "");
        Matcher q = QUANT.matcher(name), s = SIZE.matcher(name), f = FAMILY.matcher(name);
        String quant = q.find() ? q.group(1) : "unknown";
        String size = s.find() ? s.group(1) + "b" : String.format(Locale.ROOT, "%.1fb", Gguf.paramsOf(null, meta, bytes, name, file));
        String family = f.find() ? f.group(1) : meta != null && meta.arch != null ? meta.arch : "model";
        boolean moe = meta != null ? meta.experts > 1 : name.toLowerCase(Locale.ROOT).matches(".*(moe|-a\\d+(\\.\\d+)?b|mixtral).*");
        return new Model(family, size, quant, moe);
    }

    /** where a tune starts */
    public static final class Start {
        public final Preset preset; public final String source;
        Start(Preset preset, String source) { this.preset = preset; this.source = source; }
    }

    /**
     * The start for a port's model: Mind's best card for this model on this phone, else the table's row, else the
     * port's own preset. The model, role, port, build and cores of the port's preset are always kept.
     */
    public static Start start(Mind mind, Preset port, Model m, String device, String baselinesJson) {
        if (mind != null) {
            BuildCard best = null;
            for (Map<String, Object> row : mind.cards("build-" + port.get("PORT") + "-")) {
                BuildCard c = BuildCard.of((String) row.get("body"));
                if (c == null || !c.ok || !BuildCard.SERVER.equals(c.method) || Trust.of((String) row.get("trust")).ordinal() < Trust.OBSERVED.ordinal()) continue;
                if (!c.device.equals(device) || !port.get("MODEL").endsWith(c.model)) continue;
                if (best == null || c.tgTps > best.tgTps) best = c;
            }
            if (best != null) return new Start(port.with("CTX", best.ctx).with("THREADS", best.threads).with("CORES", best.cores).with("NGL", best.ngl).with("ARGS", best.args),
                String.format(Locale.ROOT, "Mind: measured on this phone, %.1f t/s writing", best.tgTps));
        }
        Row r = row(baselinesJson, m);
        if (r != null) {
            Preset p = port.with("THREADS", String.valueOf(r.threads)).with("CTX", String.valueOf(r.ctx)).with("ARGS", kv(port.get("ARGS"), r.kv));
            if (!"cpu".equals(port.get("BUILD"))) p = p.with("NGL", String.valueOf(r.ngl)); else p = p.with("NGL", "0");
            return new Start(p, "table (" + r.match + "): " + r.source);
        }
        return new Start(port, "the port's own preset (no card in Mind and no row in the table for " + m.id + ")");
    }

    static final class Row { String match, kv, source; int threads, ngl, ctx; }
    @SuppressWarnings("unchecked")
    static Row row(String json, Model m) {
        if (json == null) return null;
        for (Object o : (List<Object>) ((Map<String, Object>) Json.parse(json)).get("rows")) {
            Map<String, Object> x = (Map<String, Object>) o; String match = String.valueOf(x.get("match")).toLowerCase(Locale.ROOT);
            if (!m.id.contains(match)) continue;
            Row r = new Row(); r.match = match; r.kv = String.valueOf(x.get("KV")); r.source = String.valueOf(x.get("source"));
            r.threads = ((Number) x.get("THREADS")).intValue(); r.ngl = ((Number) x.get("NGL")).intValue(); r.ctx = ((Number) x.get("CTX")).intValue();
            return r;
        }
        return null;
    }

    /** ARGS with the KV cache type set (f16 is llama.cpp's own: no flag); a quantised V cache needs flash attention */
    static String kv(String args, String type) {
        String a = (" " + args + " ").replaceAll(" -ctk \\S+", "").replaceAll(" -ctv \\S+", "").replaceAll(" -fa \\S+", "").trim().replaceAll("\\s+", " ");
        if (type == null || "f16".equals(type)) return a;
        return (a + " -fa on -ctk " + type + " -ctv " + type).trim();
    }
    static String kvOf(String args) { Matcher m = Pattern.compile("-ctk (\\S+)").matcher(args); return m.find() ? m.group(1) : "f16"; }

    /** the start and a small ring around it, at most 7, none twice; cores: how many the port's CORES give it */
    public static List<Proven.Candidate> ring(Start s, int cores) {
        List<Proven.Candidate> out = new ArrayList<>(); List<String> seen = new ArrayList<>();
        Preset b = s.preset; int t = Integer.parseInt(b.get("THREADS")), g = Integer.parseInt(b.get("NGL")), c = Integer.parseInt(b.get("CTX"));
        add(out, seen, b, "start: " + s.source);
        int max = Math.max(1, cores > 0 ? cores : t + 2);
        if (t - 1 >= 1) add(out, seen, b.with("THREADS", String.valueOf(t - 1)), "one thread fewer");
        if (t + 1 <= max) add(out, seen, b.with("THREADS", String.valueOf(t + 1)), "one thread more");
        if (!"cpu".equals(b.get("BUILD"))) {
            if (g > 0) add(out, seen, b.with("NGL", String.valueOf(g >= 99 ? 0 : Math.max(0, g - 8))), g >= 99 ? "no layers on the GPU (what the GPU gives)" : "8 layers fewer on the GPU");
            if (g < 99) add(out, seen, b.with("NGL", String.valueOf(Math.min(99, g + 8))), "8 layers more on the GPU");
        }
        if (!"q4_0".equals(kvOf(b.get("ARGS")))) add(out, seen, b.with("ARGS", kv(b.get("ARGS"), "q4_0")), "KV cache q4_0 (less RAM)");
        if (c / 2 >= 1024) add(out, seen, b.with("CTX", String.valueOf(c / 2)), "half the context");
        while (out.size() > MAX_RING) out.remove(out.size() - 1);
        return out;
    }
    private static void add(List<Proven.Candidate> out, List<String> seen, Preset p, String why) {
        if (p.problem() == null && !seen.contains(p.text())) { seen.add(p.text()); out.add(new Proven.Candidate(p, why)); }
    }

    /** cores in a CORES value like 6-8 or 0,2,4 (0: not set) */
    public static int cores(String spec) {
        int n = 0; if (spec == null || spec.isBlank()) return 0;
        for (String part : spec.split(",")) { String[] ab = part.trim().split("-"); n += ab.length == 2 ? Integer.parseInt(ab[1]) - Integer.parseInt(ab[0]) + 1 : 1; }
        return n;
    }
}
