package meridian.engine.gguf;

import meridian.kernel.jscompat.Js;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads a model file's header (GGUF): the numbers that size a run. The old Chat ggufMeta, bpwOf and paramsFromMeta,
 * answer for answer, including how JavaScript read them: every number is a double, a missing or unreadable one is 0, a
 * header cut short (head -c of a big file) keeps what came before the cut.
 */
public final class Gguf {
    private Gguf() { }

    /** How many bytes of the file's start the phone reads: enough for the numbers, which come before the tokenizer. */
    public static final int HEAD_BYTES = 49152;

    /** What the header says. Counts are whole numbers in practice; kDim and vDim may not be (embedding / heads). */
    public static final class Meta {
        public String arch, sizeLabel, fname;
        public double layers, nEmb, nHead, nKv, kDim, vDim, trainCtx, ffn, experts, expertsUsed, expFfn, vocab;
        /** v 2: hybrid models keep a KV cache only on every Nth layer (fullAttn) and a recurrent state on the rest; nextn: the MTP head */
        public final int v = 2;
        public double fullAttn, nextn, ssmConv, ssmState, ssmGroups, ssmInner, ssmRank;

        public Map<String, Object> map() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("arch", arch); m.put("layers", layers); m.put("nEmb", nEmb); m.put("nHead", nHead); m.put("nKv", nKv); m.put("kDim", kDim); m.put("vDim", vDim);
            m.put("trainCtx", trainCtx); m.put("sizeLabel", sizeLabel); m.put("ffn", ffn); m.put("experts", experts); m.put("expertsUsed", expertsUsed); m.put("expFfn", expFfn);
            m.put("vocab", vocab); m.put("fname", fname); m.put("v", (double) v); m.put("fullAttn", fullAttn); m.put("nextn", nextn); m.put("ssmConv", ssmConv);
            m.put("ssmState", ssmState); m.put("ssmGroups", ssmGroups); m.put("ssmInner", ssmInner); m.put("ssmRank", ssmRank);
            return m;
        }
    }

    /** The Termux answer's base64 (anything not base64 is dropped first, as before); null when it is not base64 or no model header. */
    public static Meta readBase64(String b64) {
        byte[] b = Base64Forgiving.decode(b64 == null ? "" : b64.replaceAll("[^A-Za-z0-9+/=]", ""));
        return b == null ? null : read(b);
    }

    /** The header from the file's first bytes; null when it is not GGUF or names no architecture. */
    public static Meta read(byte[] u) {
        Map<String, Object> meta = new LinkedHashMap<>();
        Reader r = new Reader(u, meta);
        try {
            if (r.u32(0) != 0x46554747L) return null;
            r.o = 8; r.r64(); double kv = r.r64();
            for (double k = 0; k < kv; k++) { String key = r.rstr(); r.curKey = key; long t = r.u32(r.o); r.o += 4; Object v = r.rval(t); if (v != null) meta.put(key, v); }
        } catch (RangeError e) { /* the read stopped inside the tokenizer: the numbers we need come before it */ }
        Object archV = meta.get("general.architecture");
        if (!Js.truthy(archV)) return null;
        String arch = Js.string(archV);
        Meta m = new Meta();
        double nHead = num(meta, arch, "attention.head_count"), nEmb = num(meta, arch, "embedding_length");
        m.arch = arch; m.layers = num(meta, arch, "block_count"); m.nEmb = nEmb; m.nHead = nHead;
        m.nKv = or(Js.number(meta.get(arch + ".attention.head_count_kv")), nHead);
        m.kDim = or(Js.number(meta.get(arch + ".attention.key_length")), nHead != 0 ? nEmb / nHead + 0.0 : 0);   // + 0.0: 0 / -128 is -0, which JSON and every sum read as 0
        m.vDim = or(Js.number(meta.get(arch + ".attention.value_length")), nHead != 0 ? nEmb / nHead + 0.0 : 0);
        m.trainCtx = num(meta, arch, "context_length");
        m.sizeLabel = Js.truthy(meta.get("general.size_label")) ? Js.string(meta.get("general.size_label")) : "";
        m.ffn = num(meta, arch, "feed_forward_length"); m.experts = num(meta, arch, "expert_count"); m.expertsUsed = num(meta, arch, "expert_used_count");
        m.expFfn = num(meta, arch, "expert_feed_forward_length");
        m.vocab = or(Js.number(meta.get("tokenizer.ggml.tokens#n")), 0);
        m.fname = Js.truthy(meta.get("general.name")) ? Js.string(meta.get("general.name")) : "";
        m.fullAttn = num(meta, arch, "full_attention_interval"); m.nextn = num(meta, arch, "nextn_predict_layers");
        m.ssmConv = num(meta, arch, "ssm.conv_kernel"); m.ssmState = num(meta, arch, "ssm.state_size"); m.ssmGroups = num(meta, arch, "ssm.group_count");
        m.ssmInner = num(meta, arch, "ssm.inner_size"); m.ssmRank = num(meta, arch, "ssm.time_step_rank");
        return m;
    }
    private static double num(Map<String, Object> meta, String arch, String k) { return or(Js.number(meta.get(arch + "." + k)), 0); }
    /** JavaScript's a || b for numbers: NaN and 0 give b */
    private static double or(double a, double b) { return a == 0 || Double.isNaN(a) ? b : a; }

    /* ---------------------------------------------------------------- size */

    private static final Object[][] BPW = {
        { "IQ1_S", 1.6 }, { "IQ1_M", 1.8 }, { "IQ2_XXS", 2.1 }, { "IQ2_XS", 2.3 }, { "IQ2_S|IQ2_M", 2.6 }, { "Q2_K", 3.0 }, { "IQ3_XXS", 3.1 }, { "IQ3_XS|IQ3_S|IQ3_M", 3.5 },
        { "Q3_K_S", 3.5 }, { "Q3_K_M", 3.9 }, { "Q3_K_L", 4.3 }, { "IQ4_XS", 4.3 }, { "IQ4_NL|Q4_0", 4.55 }, { "Q4_K_S|Q4_1", 4.6 }, { "Q4_K_M", 4.9 },
        { "Q5_0|Q5_K_S", 5.55 }, { "Q5_K_M|Q5_1", 5.7 }, { "Q6_K", 6.6 }, { "Q8_0", 8.5 }, { "BF16|F16|FP16", 16.0 }, { "F32", 32.0 } };
    private static final Pattern[] BPW_P = new Pattern[BPW.length];
    static { for (int i = 0; i < BPW.length; i++) BPW_P[i] = Pattern.compile((String) BPW[i][0], Pattern.CASE_INSENSITIVE); }

    /** bits per weight of a quantisation named in a file name; 4.9 (Q4_K_M) when none is named. The first match wins. */
    public static double bpwOf(String name) { for (int i = 0; i < BPW.length; i++) if (BPW_P[i].matcher(name).find()) return (Double) BPW[i][1]; return 4.9; }

    /** Parameters in billions and where the number came from. */
    public static final class Params {
        public final double p; public final String src;
        Params(double p, String src) { this.p = p; this.src = src; }
    }

    private static final Pattern LABEL = Pattern.compile("^(?:(\\d+)x)?(\\d+(?:\\.\\d+)?)" + Js.SPACE + "*([BMK])", Pattern.CASE_INSENSITIVE);

    /** The size label inside the file, else counted from its shapes, else from the file size and quant; null when none. bytes 0 = unknown. */
    public static Params params(Meta meta, double bytes, String file) {
        if (meta != null) {
            Matcher sl = LABEL.matcher(meta.sizeLabel == null ? "" : meta.sizeLabel);
            if (sl.find()) {
                char u = Character.toUpperCase(sl.group(3).charAt(0));
                double v = Double.parseDouble(sl.group(2)) * (u == 'B' ? 1 : u == 'M' ? .001 : .000001) * (sl.group(1) != null ? Double.parseDouble(sl.group(1)) : 1);
                if (v > 0) return new Params(v, "from the file");
            }
            if (meta.layers != 0 && meta.nEmb != 0) {
                double d = meta.nEmb, hd = meta.kDim != 0 ? meta.kDim : d / Math.max(1, meta.nHead), q = meta.nHead * hd, kv = meta.nKv * hd, ffn = meta.ffn != 0 ? meta.ffn : d * 4;
                double per = d * q * 2 + d * kv * 2 + 3 * d * ffn * Math.max(1, meta.experts != 0 ? meta.experts : 1);
                double tot = (meta.layers * per + (meta.vocab != 0 ? meta.vocab : 32000) * d * 1.5) / 1e9;
                if (tot > .05) return new Params(Js.round(tot * 10) / 10, "counted from the file");
            }
        }
        if (bytes != 0 && !Double.isNaN(bytes)) return new Params(Js.round(bytes * 8 / bpwOf(file == null ? "" : file) / 1e8) / 10, "from the file size");
        return null;
    }

    private static final Pattern NAME_SIZE = Pattern.compile("(?:^|[^a-z0-9])e?(\\d+(?:[._]\\d+)?)" + Js.SPACE + "*b(?![a-z0-9])", Pattern.CASE_INSENSITIVE);

    /**
     * A model's size in billions of parameters (the old Chat paramsOf): the number the owner set, else the header's (see
     * params), else from the name ("1.7B", "1_7b", "E4B", "70B"), else from the file size (Q4 is about 0.62 GB per 1B), else 4.
     * given: what the owner set (a number or text, null for none); name and file as the catalogue keeps them.
     */
    public static double paramsOf(Object given, Meta meta, double bytes, String name, String file) {
        if (Js.truthy(given)) return Js.number(given);
        if (meta != null) { Params e = params(meta, bytes, file); if (e != null) return e.p; }
        Matcher g = NAME_SIZE.matcher((name == null ? "" : name) + " " + (file == null ? "" : file).replaceAll("^.*/", ""));
        if (g.find()) return Double.parseDouble(g.group(1).replaceFirst("_", "."));
        if (bytes != 0 && !Double.isNaN(bytes)) return Math.max(0.1, Js.round(bytes / 0.62e9 * 10) / 10);
        return 4;
    }

    /* ---------------------------------------------------------------- reading */

    static final class RangeError extends RuntimeException { private static final long serialVersionUID = 1L; RangeError() { super(null, null, false, false); } }

    private static final int[] SZ = { 1, 1, 2, 2, 4, 4, 4, 1, 0, 0, 8, 8, 8 };

    private static final class Reader {
        final byte[] u; final Map<String, Object> meta; double o; String curKey = "";
        Reader(byte[] u, Map<String, Object> meta) { this.u = u; this.meta = meta; }
        long at(double off, int n) { if (!(off >= 0) || off + n > u.length) throw new RangeError(); return (long) off; }
        long u32(double off) { int i = (int) at(off, 4); return (u[i] & 0xffL) | (u[i + 1] & 0xffL) << 8 | (u[i + 2] & 0xffL) << 16 | (u[i + 3] & 0xffL) << 24; }
        long u64bits(double off) { int i = (int) at(off, 8); long x = 0; for (int k = 7; k >= 0; k--) x = x << 8 | (u[i + k] & 0xffL); return x; }
        double r64() { double lo = u32(o), hi = u32(o + 4); o += 8; return hi * 4294967296.0 + lo; }
        String rstr() {
            double n = r64();
            int from = (int) Math.min(o, u.length), to = (int) Math.min(o + n, u.length);   // a length past the end: what is there, as subarray did
            String s = Utf8.decode(u, from, to); o += n; return s;
        }
        Object rval(long t) {
            if (t == 0) { int i = (int) at(o++, 1); return (double) (u[i] & 0xff); }
            if (t == 1) { int i = (int) at(o++, 1); return (double) u[i]; }
            if (t == 2) { o += 2; int i = (int) at(o - 2, 2); return (double) ((u[i] & 0xff) | (u[i + 1] & 0xff) << 8); }
            if (t == 3) { o += 2; int i = (int) at(o - 2, 2); return (double) (short) ((u[i] & 0xff) | (u[i + 1] & 0xff) << 8); }
            if (t == 4) { o += 4; return (double) u32(o - 4); }
            if (t == 5) { o += 4; return (double) (int) u32(o - 4); }
            if (t == 6) { o += 4; return (double) Float.intBitsToFloat((int) u32(o - 4)); }
            if (t == 7) { int i = (int) at(o++, 1); return u[i] != 0; }
            if (t == 8) return rstr();
            if (t == 9) {
                long et = u32(o); o += 4; double n = r64(); meta.put(curKey + "#n", n);
                if (et == 8) { for (double k = 0; k < n; k++) rstr(); } else o += n * (et >= 0 && et < SZ.length ? SZ[(int) et] : 0);
                return null;
            }
            if (t == 10 || t == 11) return r64();
            if (t == 12) { o += 8; return Double.longBitsToDouble(u64bits(o - 8)); }
            throw new RangeError();   // a type the reader does not know: stop here, as before
        }
    }
}
