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
        public final double need, stream, kv, rec, spec; public final boolean exact;
        Estimate(double need, double stream, double kv, double rec, double spec, boolean exact) { this.need = need; this.stream = stream; this.kv = kv; this.rec = rec; this.spec = spec; this.exact = exact; }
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
        return new Estimate(w + kv + rec + work + extra, stream, kv, rec, extra, meta != null && meta.layers != 0);
    }
}
