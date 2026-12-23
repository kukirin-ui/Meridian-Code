package meridian.engine.residency;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import meridian.engine.gguf.Gguf;
import meridian.engine.memory.Fit;
import meridian.engine.memory.Memory;
import meridian.engine.portpreset.Preset;

/**
 * What a port's model needs, for the wake (Residency.wakeScript): the port's preset, its model file's size and header
 * are read in Termux at that moment ({@link #factsScript}), and the one Fit (engine/fit) answers from them with the run
 * engine/start-port will really make: the context, the KV cache type in ARGS, the speculative decoding of SPEC, the part
 * of the layers on the GPU (NGL), --no-mmap and --mlock, and --cpu-moe, which start.sh adds by itself to a MoE chat model
 * on the GPU unless ARGS says how to load it, and the prompt cache (--cache-ram) of ARGS or of start.sh.
 */
public final class PortFit {
    private PortFit() { }

    /** The Termux lines that print what fit() reads: PRESET, the preset's lines, END, SIZE n, B64 the header. */
    public static String factsScript(int port) {
        String p = "$HOME/.meridian/ports/" + port + "/preset.env";
        return "P=\"" + p + "\"; [ -f \"$P\" ] || { echo NOPRESET; exit 0; }\n"
            + "echo PRESET; cat \"$P\"; echo; echo END\n"
            + "M=$(sed -n \"s/^MODEL='\\(.*\\)'$/\\1/p\" \"$P\" | head -n 1)\n"
            + "[ -f \"$M\" ] || { echo NOMODEL; exit 0; }\n"
            + "echo \"SIZE $(stat -c %s \"$M\")\"; printf 'B64 '; head -c " + Gguf.HEAD_BYTES + " \"$M\" | base64 | tr -d '\\n'; echo\n"
            /* the adapters the port loads (LORA, comma separated) are read whole into memory beside the model */
            + "L=$(sed -n \"s/^LORA='\\(.*\\)'$/\\1/p\" \"$P\" | head -n 1); T=0; for A in $(echo \"$L\" | tr ',' ' '); do [ -f \"$A\" ] && T=$((T + $(stat -c %s \"$A\"))); done; echo \"LORA_BYTES $T\"\n"
            /* a draft model named in ARGS (-md) is loaded beside the main one, with its own context */
            + "A=$(sed -n \"s/^ARGS='.*-md \\([^ ']*\\).*'$/\\1/p\" \"$P\" | head -n 1); [ -n \"$A\" ] && [ -f \"$A\" ] && echo \"DRAFT_BYTES $(stat -c %s \"$A\")\"; true";
    }

    private static final Pattern DRAFT_BYTES = Pattern.compile("^DRAFT_BYTES (\\d+)$", Pattern.MULTILINE);
    private static final Pattern LORA_BYTES = Pattern.compile("^LORA_BYTES (\\d+)$", Pattern.MULTILINE);
    private static final Pattern SIZE = Pattern.compile("^SIZE (\\d+)$", Pattern.MULTILINE), B64 = Pattern.compile("^B64 ([A-Za-z0-9+/=]*)$", Pattern.MULTILINE);

    /** The preset in factsScript's output, or null when the port has none. */
    public static Preset preset(String out) {
        if (out == null) return null;
        int a = out.indexOf("PRESET\n"), b = out.indexOf("\nEND\n");
        if (a < 0 || b < a) return null;
        return Preset.read(out.substring(a + 7, b));
    }

    /** The model file the port's preset names; empty when the port has no preset. */
    public static String model(String out) { Preset p = preset(out); return p == null ? "" : p.get("MODEL"); }

    /** The request for the one Fit. availMb: MemAvailable now (Core's reading), -1 when not read. null: no preset. */
    public static Fit.Request request(String out, long availMb, Fit.Policy policy) {
        Preset p = preset(out);
        if (p == null) return null;
        Fit.Request q = new Fit.Request();
        q.policy = policy == null ? new Fit.Policy() : policy;
        q.availMb = availMb;
        q.model = new Memory.Model();
        Matcher s = SIZE.matcher(out), h = B64.matcher(out);
        double bytes = s.find() ? Double.parseDouble(s.group(1)) : 0;
        Gguf.Meta meta = h.find() ? Gguf.readBase64(h.group(1)) : null;
        String file = p.get("MODEL");
        q.model.bytes = bytes; q.model.meta = meta;
        Matcher lb = LORA_BYTES.matcher(out); q.loraBytes = lb.find() ? Double.parseDouble(lb.group(1)) : 0;
        q.model.params = Gguf.paramsOf(null, meta, bytes, "", file);
        q.model.mtp = meta == null ? Double.NaN : meta.nextn;
        String args = " " + p.get("ARGS") + " ";
        q.run = new Memory.Run();
        try { q.run.ctx = Double.parseDouble(p.get("CTX")); } catch (NumberFormatException e) { q.run.ctx = 4096; }
        q.run.ctk = flag(args, "-ctk", "--cache-type-k", "f16");
        String spec = p.get("SPEC").toLowerCase(Locale.ROOT);
        q.run.spec = spec.equals("auto") || spec.equals("mtp") || spec.equals("ngram") ? spec : "off";
        Matcher db = DRAFT_BYTES.matcher(out);
        if (db.find()) { q.run.spec = "draft"; q.run.draft = new Memory.Model(); q.run.draft.bytes = Double.parseDouble(db.group(1)); }
        /* how the file is loaded: one flag now, -lm none | mmap | mlock | mmap+mlock (llama.cpp common/arg.cpp; --no-mmap and
           --mlock are gone there). none and mlock read the whole file into memory, both mlock kinds keep it there */
        String lm = flag(args, "-lm", "--load-mode", "");
        q.run.mmapOff = args.contains(" --no-mmap ") || lm.equals("none") || lm.equals("mlock");
        q.run.mlockOn = args.contains(" --mlock ") || lm.contains("mlock");
        double ngl; try { ngl = Double.parseDouble(p.get("NGL")); } catch (NumberFormatException e) { ngl = 0; }
        double layers = meta == null ? 0 : meta.layers;
        q.gpuShare = ngl <= 0 ? 0 : layers <= 0 || ngl >= layers ? 1 : ngl / layers;
        boolean says = has(args, "-lm", "--load-mode", "--cpu-moe", "--n-cpu-moe", "-cmoe", "-ncmoe", "--no-mmap", "--mlock");
        boolean moe = meta != null && meta.experts > 1;
        q.cpuMoe = has(args, "--cpu-moe", "-cmoe") || ("chat".equals(p.role()) && ngl != 0 && moe && !says);
        q.cacheMb = "litert".equals(p.get("BUILD")) ? 0 : cacheMb(p.role(), moe, args);   // LiteRT-LM has no such cache
        return q;
    }

    /** what start.sh gives a chat port that names no prompt cache of its own, MiB (PortFitTest reads both out of start.sh) */
    static final long CACHE_MB = 2048, CACHE_MOE_MB = 256;

    /** The prompt cache llama-server will really have, MiB: the size in ARGS, else start.sh's own for the role; -1 no limit. */
    static long cacheMb(String role, boolean moe, String args) {
        String v = flag(args, "-cram", "--cache-ram", "");
        if (v.isEmpty()) return !"chat".equals(role) ? 0 : moe ? CACHE_MOE_MB : CACHE_MB;
        try { return Math.max(-1, Long.parseLong(v)); } catch (NumberFormatException e) { return !"chat".equals(role) ? 0 : CACHE_MB; }
    }

    /** The one Fit for the port, from factsScript's output; null when the port has no preset. */
    public static Fit.Result fit(String out, long availMb, Fit.Policy policy) {
        Fit.Request q = request(out, availMb, policy);
        return q == null ? null : Fit.evaluate(q);
    }

    private static boolean has(String args, String... flags) { for (String f : flags) if (args.contains(" " + f + " ")) return true; return false; }

    private static String flag(String args, String a, String b, String def) {
        Matcher m = Pattern.compile("\\s(?:" + Pattern.quote(a) + "|" + Pattern.quote(b) + ")\\s+(\\S+)").matcher(args);
        return m.find() ? m.group(1) : def;
    }
}
