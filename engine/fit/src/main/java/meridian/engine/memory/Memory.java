package meridian.engine.memory;

import meridian.engine.gguf.Gguf;

/**
 * The RAM a run needs (the old Chat fitEstimate, 3.0.00): the weights, the chat memory (KV cache), the fixed state of a
 * hybrid model's recurrent layers, the work buffers and what speculative decoding adds. For a mixture-of-experts model that
 * llama.cpp maps from storage (mmap on, mlock off) also what stays resident: the shared weights plus a working set of experts.
 */
public final class Memory {
    private Memory() { }

    /** bytes a KV cache entry takes per value, by cache type; any other type counts as f16 */
    public static double kvBytes(String ctk) {
        if ("f16".equals(ctk)) return 2; if ("q8_0".equals(ctk)) return 34.0 / 32; if ("q4_0".equals(ctk)) return 18.0 / 32;
        return 2;
    }

    /** layers that keep a KV cache: a hybrid model (full attention on every Nth layer) only those */
    public static double kvLayers(Gguf.Meta m) { return m.fullAttn > 1 ? Math.ceil(m.layers / m.fullAttn) : m.layers; }

    /** the fixed recurrent state of a hybrid model's other layers (f32): the delta-rule state plus the short convolution's */
    public static double recurrentBytes(Gguf.Meta m) {
        if (m == null || !(m.fullAttn > 1 && m.ssmInner != 0 && m.ssmState != 0)) return 0;
        double n = m.layers - kvLayers(m), conv = Math.max(0, (m.ssmConv != 0 ? m.ssmConv : 4) - 1) * (m.ssmInner + 2 * (m.ssmGroups != 0 ? m.ssmGroups : 1) * m.ssmState);
        return n * (m.ssmInner * m.ssmState + conv) * 4;
    }

    /** What is known about a model for the estimate. */
    public static final class Model {
        /** file size in bytes, 0 unknown */ public double bytes;
        /** the header, null when not read */ public Gguf.Meta meta;
        /** billions of parameters (Gguf.paramsOf) */ public double params;
        /** the model carries an MTP head (> 0); NaN unknown */ public double mtp = Double.NaN;
    }

    /** The run's settings that change the estimate (already checked: spec is auto, mtp, ngram, draft or off). */
    public static final class Run {
        public double ctx; public String ctk = "f16", spec = "auto";
        public boolean mmapOff, mlockOn;
        /** the draft model for spec "draft", null for none */ public Model draft;
        /** bytes one written token reads (the speed predictor's), null when there is none: then no streaming estimate */
        public Double bytesPerToken;
    }

    public static final class Estimate {
        public final double need, stream, kv, rec, spec, work; public final boolean exact;
        Estimate(double need, double stream, double kv, double rec, double spec, double work, boolean exact) { this.need = need; this.stream = stream; this.kv = kv; this.rec = rec; this.spec = spec; this.work = work; this.exact = exact; }
    }

    public static Estimate estimate(Model m, Run r) {
        Gguf.Meta meta = m.meta; double pb = m.params, w = m.bytes != 0 && !Double.isNaN(m.bytes) ? m.bytes : pb * 0.62e9, kb = kvBytes(r.ctk), ctx = r.ctx;
        double perTok;
        if (meta != null && meta.layers != 0 && meta.nKv != 0 && meta.kDim != 0) perTok = kvLayers(meta) * meta.nKv * (meta.kDim + meta.vDim);
        else { double l = pb <= 1 ? 28 : pb <= 2.5 ? 28 : pb <= 5 ? 36 : pb <= 10 ? 40 : pb <= 35 ? 64 : 80; perTok = l * 8 * 128 * 2; }
        double kv = perTok * ctx * kb, rec = recurrentBytes(meta);
        double work = 300e6 + ctx * (meta != null && meta.nEmb != 0 ? meta.nEmb : 3072) * 4 * 2;
        /* speculative decoding: the MTP head's own KV layer and buffer, or a draft model (its file and its KV) */
        String sp = r.spec; double extra = 0;
        if (!"off".equals(sp) && !"ngram".equals(sp)) {
            if ((m.mtp > 0 || (meta != null && meta.nextn > 0)) && !"draft".equals(sp)) extra = (meta != null && meta.nKv != 0 ? meta.nKv * (meta.kDim + meta.vDim) : 2048) * ctx * kb + 64e6;
            else {
                Model d = "draft".equals(sp) ? r.draft : null;
                if (d != null) { Gguf.Meta dm = d.meta; extra = (d.bytes != 0 ? d.bytes : 0.53e9) + (dm != null && dm.layers != 0 && dm.nKv != 0 ? kvLayers(dm) * dm.nKv * (dm.kDim + dm.vDim) : 6 * 2 * 512) * ctx * kb + 64e6; }
            }
        }
        /* a mixture-of-experts model bigger than free RAM can still run: llama.cpp maps the file, so only what a token touches
           has to be in RAM. Resident then: the shared weights plus a working set of experts (4x the active ones). Not with mmap
           off or mlock on (the whole file is read into RAM then). */
        double stream = 0;
        if (meta != null && meta.experts > 1 && meta.expertsUsed > 0 && !r.mmapOff && !r.mlockOn && r.bytesPerToken != null) {
            double per = r.bytesPerToken, sh = 1 - meta.expertsUsed / meta.experts;   // per = shared + active experts
            double expertsAll = sh > 0 ? (w - per) / sh : 0, shared = Math.max(0, w - expertsAll);
            stream = shared + Math.min(expertsAll, expertsAll * 4 * meta.expertsUsed / meta.experts) + kv + rec + work + extra;
        }
        return new Estimate(w + kv + rec + work + extra, stream, kv, rec, extra, work, meta != null && meta.layers != 0);
    }

    /**
     * What must sit in real RAM to start (the anonymous memory Android counts and ends Termux for), as opposed to weights
     * llama.cpp maps from the file: those stay in the page cache, which Android can drop and read again. Mapped (mmap on,
     * mlock off): weights on the GPU are copied into its buffers (real RAM on a phone), weights on the CPU stay mapped; a
     * MoE with --cpu-moe keeps every expert mapped, so only its shared weights go to the GPU. Not mapped: the whole file.
     * Then the KV cache, recurrent state, work buffers and speculative decoding, which are always real.
     * gpuShare: the part of the layers on the GPU (0 on the CPU, 1 all on the GPU); cpuMoe: --cpu-moe is on.
     * For Qwen3-30B-A3B Q4_K_M (18.6 GB) on the GPU with --cpu-moe at 8K this gives about 3.1 GB, where 1.2 x the file
     * (the old wake rule) said 22 GB and refused a model that runs.
     */
    public static double resident(Model m, Run r, double gpuShare, boolean cpuMoe) {
        Estimate e = estimate(m, r); Gguf.Meta meta = m.meta;
        double w = m.bytes != 0 && !Double.isNaN(m.bytes) ? m.bytes : m.params * 0.62e9;
        if (r.mmapOff || r.mlockOn) return e.need;
        double g = Math.max(0, Math.min(1, gpuShare)), weights;
        if (g == 0) weights = 0;
        else if (cpuMoe && meta != null && meta.experts > 1 && meta.expertsUsed > 0) weights = shared(w, meta, m.params, r.bytesPerToken) * g;
        else weights = w * g;
        return weights + e.kv + e.rec + e.work + e.spec;
    }

    /**
     * A MoE's weights outside its experts (attention, embeddings, norms, shared experts), in bytes. From the header's shape
     * first, as Chat's MoE card counted it (moe.js info): the experts are layers x experts x 3 matrices x width x expert
     * width parameters, their part of all parameters is their part of the file (at most 0.97). Else from the bytes a token
     * reads (shared + the k active experts). Else NaN: not known, and the Fit says so rather than guess.
     * The file's part is a part of parameters, not of bytes: a file that stores its attention in more bits than its
     * experts (Q4_K_M) has somewhat more shared bytes than this. Measured on the phone, the error gets its number.
     */
    public static double shared(double w, Gguf.Meta meta, double params, Double bytesPerToken) {
        double s = expertShare(meta, params);
        if (!Double.isNaN(s)) return w * (1 - s);
        if (bytesPerToken == null) return Double.NaN;
        double sh = 1 - meta.expertsUsed / meta.experts, experts = sh > 0 ? (w - bytesPerToken) / sh : 0;
        return Math.max(0, w - experts);
    }

    /** the experts' part of a MoE's parameters from the header's shape; NaN when the shape or the size is not known */
    public static double expertShare(Gguf.Meta meta, double params) {
        if (meta == null || !(meta.experts > 1)) return Double.NaN;
        double ef = meta.expFfn != 0 ? meta.expFfn : meta.ffn, all = meta.layers * meta.experts * 3 * meta.nEmb * ef / 1e9;
        if (!(all > 0) || !(params > 0) || all > params) return Double.NaN;
        return Math.min(0.97, all / params);
    }
}
