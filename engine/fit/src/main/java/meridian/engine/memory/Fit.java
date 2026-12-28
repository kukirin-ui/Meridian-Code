package meridian.engine.memory;

import java.util.Locale;

/**
 * The one Fit: does this model, with these settings, fit this phone now? The screen (Chat's MoE card, the model list) and
 * the wake ask the same question here and get the same answer; neither keeps a formula of its own.
 *
 * What counts is real RAM: what llama.cpp allocates (anonymous memory, which Android counts and ends Termux for). Weights
 * mapped from the file stay in the page cache, which Android can drop and read again: they are reported, not counted.
 * The budget is what is free now (MemAvailable and what the graphics driver keeps ready, see PhoneTlm), or less when the owner sets a cap. RAM Plus (swap) is never counted: memory that can
 * only be had by pushing other apps out is not memory a model can rely on.
 *
 * The prompt cache (llama-server --cache-ram) is not part of the need: it starts empty and fills only with use, and a need
 * with the whole of it would refuse models that run well today. It is a number of its own (cacheMb), and the reason says it
 * when a full cache would not fit beside the model.
 *
 * FIT: the need plus the margin is inside the budget. TIGHT: the need is inside, the margin is not; it starts only when
 * the policy allows it. NO_FIT: the need is over the budget. UNKNOWN: something the answer rests on is not known (no
 * header, a MoE whose shared part cannot be told, no size, no memory reading); never read as FIT.
 * llama.cpp's own --fit keeps 1,024 MiB free on each device by default; the margin here starts at the same.
 * Same input, same answer: no clock, no probe in here; the caller passes what it read.
 */
public final class Fit {
    private Fit() { }

    public static final String VERSION = "fit-v1";
    static final double MIB = 1048576;

    public enum Status { FIT, TIGHT, NO_FIT, UNKNOWN }

    /** The owner's rules for the answer. */
    public static final class Policy {
        /** MiB kept free beyond the need */ public long marginMb = 1024;
        /** the owner's cap on what a model may take, MiB; 0 none */ public long capMb;
        /** a TIGHT fit may start */ public boolean allowTight;
        /** the margin with this much virtual RAM free (MiB, -1 not read) */ public Policy virtual(long swapFreeMb) { moves = swapFreeMb >= VIRTUAL_MB; marginMb = margin(marginMb, swapFreeMb); return this; }
        /** Android has virtual RAM to move other apps into: the margin becomes {@link #overshoot} */ public boolean moves;
    }

    /* The model itself always has to fit into real RAM. The margin is room for the other apps, and Android moves those into the
       virtual RAM when there is some: measured on the S26 on 27 December 2026, Qwen3.5-4B Q8 with its 14 adapters needs 5,484
       MB, was started with 5,530 free and answered at 11 tokens a second, while 600 MB of other apps went to virtual RAM. */
    static final long VIRTUAL_MB = 4096, MARGIN_VIRTUAL_MB = 256;
    public static long margin(long marginMb, long swapFreeMb) { return swapFreeMb >= VIRTUAL_MB ? Math.min(marginMb, MARGIN_VIRTUAL_MB) : marginMb; }

    /* Measured on the S26 on 28 December 2026: the same model is reckoned at 5,484 MB and took 4,726 (five starts, 3,290 to 3,805
       MB available, all of them answered), because llama.cpp needs less for its work buffers than the estimate, and what other
       apps hold moves on by itself. So with virtual RAM free a need may pass the free memory by 14 %, 768 MB at most; a small
       model gets little of it, and without virtual RAM nothing changes. */
    static final double OVER = 0.14; static final long OVER_MB = 768;
    static long overshoot(long needMb) { return -Math.min(OVER_MB, Math.round(Math.max(0, needMb) * OVER)); }

    /** What the question is about. */
    public static final class Request {
        public Memory.Model model; public Memory.Run run;
        /** the part of the layers on the GPU (0 to 1); on a phone the GPU's buffers are real RAM */ public double gpuShare;
        /** --cpu-moe: a MoE's experts stay on the CPU, mapped */ public boolean cpuMoe;
        /** the LoRA adapters the port loads, bytes: read whole into memory beside the model (Qwen3.5-4B and its 14) */ public double loraBytes;
        /** what llama-server may keep of earlier prompts in RAM, MiB (--cache-ram): 0 off or not a chat port, -1 no limit */ public long cacheMb;
        /** MemAvailable now, MiB; -1 not read */ public long availMb = -1;
        public Policy policy = new Policy();
    }

    /** The answer, part by part (bytes; NaN not known). */
    public static final class Result {
        public final Status status; public final boolean canStart; public final String reason, why;
        public final double weightsInRam, weightsMapped, kv, rec, work, spec, need;
        /** the need in MiB, rounded up; -1 not known */ public final long needMb;
        public final long availMb, budgetMb, marginMb, capMb; public final boolean allowTight;
        /** the prompt cache when it is full, MiB: 0 none, -1 no limit. Not in the need */ public final long cacheMb;
        public final String version = VERSION;

        Result(Status status, String reason, String why, double weightsInRam, double weightsMapped, double kv, double rec, double work, double spec,
               long availMb, long budgetMb, Policy p, long cacheMb) {
            this.status = status; this.reason = reason; this.why = why;
            this.weightsInRam = weightsInRam; this.weightsMapped = weightsMapped; this.kv = kv; this.rec = rec; this.work = work; this.spec = spec;
            this.need = weightsInRam + kv + rec + work + spec;
            this.needMb = Double.isNaN(need) ? -1 : (long) Math.ceil(need / MIB);
            this.availMb = availMb; this.budgetMb = budgetMb; this.marginMb = p.marginMb; this.capMb = p.capMb; this.allowTight = p.allowTight; this.cacheMb = cacheMb;
            this.canStart = status == Status.FIT || (status == Status.TIGHT && p.allowTight);
        }

        /** true when the model still fits once its prompt cache is full; false also when nobody can tell (no limit, no reading) */
        public boolean cacheFits() { return cacheMb == 0 || (cacheMb > 0 && needMb >= 0 && budgetMb >= 0 && needMb + cacheMb <= budgetMb); }

        /** the answer as the screen reads it */
        public String json() {
            return String.format(Locale.ROOT, "{\"status\":\"%s\",\"canStart\":%b,\"reason\":\"%s\",\"why\":\"%s\",\"needMb\":%d,\"availMb\":%d,\"budgetMb\":%d,\"marginMb\":%d,"
                + "\"capMb\":%d,\"allowTight\":%b,\"parts\":{\"weightsInRam\":%s,\"weightsMapped\":%s,\"kv\":%s,\"rec\":%s,\"work\":%s,\"spec\":%s},\"cacheMb\":%d,\"cacheFits\":%b,\"version\":\"%s\"}",
                status, canStart, reason, why.replace("\\", "\\\\").replace("\"", "\\\""), needMb, availMb, budgetMb, marginMb, capMb, allowTight,
                n(weightsInRam), n(weightsMapped), n(kv), n(rec), n(work), n(spec), cacheMb, cacheFits(), version);
        }
        private static String n(double b) { return Double.isNaN(b) ? "null" : String.valueOf(Math.round(b)); }
    }

    /**
     * The decision itself, in MiB: the budget is what is free now, or the owner's cap when that is lower. The wake makes
     * it again on the phone at the moment it starts (script/decide.sh, the same rule; FitTest proves they agree).
     */
    public static Status status(long needMb, long marginMb, long capMb, long availMb) {
        if (needMb < 0 || availMb < 0) return Status.UNKNOWN;
        long budget = capMb > 0 ? Math.min(capMb, availMb) : availMb;
        if (needMb + marginMb <= budget) return Status.FIT;
        if (needMb <= budget) return Status.TIGHT;
        return Status.NO_FIT;
    }

    public static Result evaluate(Request q) {
        Policy p = q.policy != null ? q.policy : new Policy();
        Memory.Model m = q.model; Memory.Run r = q.run;
        long budget = q.availMb < 0 ? -1 : p.capMb > 0 ? Math.min(p.capMb, q.availMb) : q.availMb;
        double nan = Double.NaN;
        if (m == null || r == null) return new Result(Status.UNKNOWN, "NO_MODEL", "no model or settings to judge", nan, nan, nan, nan, nan, nan, q.availMb, budget, p, q.cacheMb);
        double w = m.bytes > 0 ? m.bytes : m.params > 0 ? m.params * 0.62e9 : nan;
        if (Double.isNaN(w)) return new Result(Status.UNKNOWN, "NO_SIZE", "the model's size is not known", nan, nan, nan, nan, nan, nan, q.availMb, budget, p, q.cacheMb);
        if (m.meta == null || m.meta.layers == 0) return new Result(Status.UNKNOWN, "NO_HEADER", "the model's header was not read", nan, nan, nan, nan, nan, nan, q.availMb, budget, p, q.cacheMb);

        Memory.Estimate e = Memory.estimate(m, r);
        double inRam = Memory.resident(m, r, q.gpuShare, q.cpuMoe) - e.kv - e.rec - e.work - e.spec;
        boolean whole = r.mmapOff || r.mlockOn;
        if (whole) inRam = e.need - e.kv - e.rec - e.work - e.spec;   // the file read or locked into RAM, and a draft model's file with it
        if (q.loraBytes > 0) inRam += q.loraBytes;   // adapters are never mapped: llama.cpp reads them into its buffers
        double mapped = whole ? 0 : Math.max(0, w - (Double.isNaN(inRam) ? 0 : inRam));
        if (Double.isNaN(inRam))
            return new Result(Status.UNKNOWN, "MOE_SHARED_UNKNOWN", "a MoE on the GPU whose shared weights the header cannot tell", nan, mapped, e.kv, e.rec, e.work, e.spec, q.availMb, budget, p, q.cacheMb);

        double need = inRam + e.kv + e.rec + e.work + e.spec;
        long needMb = (long) Math.ceil(need / MIB);
        if (p.moves) { Policy o = p; p = new Policy(); p.capMb = o.capMb; p.allowTight = o.allowTight; p.moves = true; p.marginMb = Math.min(o.marginMb, overshoot(needMb)); }
        if (q.availMb < 0)
            return new Result(Status.UNKNOWN, "NO_MEMORY_READING", String.format(Locale.ROOT, "needs about %d MB of real RAM; what is free was not read", needMb),
                inRam, mapped, e.kv, e.rec, e.work, e.spec, q.availMb, budget, p, q.cacheMb);
        Status s = status(needMb, p.marginMb, p.capMb, q.availMb);
        String of = p.capMb > 0 && p.capMb < q.availMb ? "the " + p.capMb + " MB cap" : q.availMb + " MB free";
        String why, reason;
        if (s == Status.FIT) { reason = "FIT_WITH_MARGIN"; why = String.format(Locale.ROOT, "fits: about %d MB of real RAM of %s, %d MB to spare", needMb, of, Math.max(0, budget - needMb)); }
        else if (s == Status.TIGHT) { reason = "INSIDE_MARGIN"; why = String.format(Locale.ROOT, "tight: about %d MB of real RAM of %s leaves less than the %d MB margin", needMb, of, p.marginMb); }
        else { reason = "OVER_BUDGET"; why = String.format(Locale.ROOT, "does not fit: about %d MB of real RAM, %s", needMb, of); }
        if (mapped > 0) why += String.format(Locale.ROOT, " (%.1f GB more stays mapped from the file)", mapped / 1e9);
        if (s != Status.NO_FIT && q.cacheMb < 0) why += "; earlier prompts are kept in RAM without a limit (--cache-ram -1), so it can grow until Android ends it";
        else if (s != Status.NO_FIT && q.cacheMb > 0 && needMb + q.cacheMb > budget)
            why += String.format(Locale.ROOT, "; earlier prompts may grow to %d MB in RAM and only %d MB is left for them", q.cacheMb, Math.max(0, budget - needMb));
        return new Result(s, reason, why, inRam, mapped, e.kv, e.rec, e.work, e.spec, q.availMb, budget, p, q.cacheMb);
    }
}
