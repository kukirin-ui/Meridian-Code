package meridian.hardware.memoryguard;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import meridian.checks.pulse.Fact;

/**
 * Who gets the phone. Every heavy job asks first (a model start, a build, a download, indexing, upkeep, Aurora's
 * microphone) and gets one of three answers: granted, queued (with why and what it waits for) or refused (it can never
 * fit on this phone).
 *
 * Built like a cluster scheduler (Kubernetes' priority and preemption), sized to one phone:
 * - each job has a rank; waiting jobs are served by rank, then by how long they waited;
 * - a job that does not fit may pause lower-ranked jobs that can pause (a download, indexing, upkeep), the lowest and
 *   newest first, never a job that cannot pause (a build is never stopped half-way) and never one ranked as high;
 * - RAM is shared up to {@link #RAM_SHARE} of the phone (the rest is Android's), what other apps use is taken off;
 * - the big cores are counted; the GPU and the microphone are one holder at a time;
 * - a hot phone or a low battery holds back the heavy, deferrable work; a job that needs the network waits for Wi-Fi
 *   unless it may use mobile data.
 * Pure: the phone's readings come in through {@link #phone}; time comes in with every call.
 */
public final class Governor {

    public static final double RAM_SHARE = 0.85;
    /** up to this a job is small: {@link #small} */
    public static final long SMALL_MB = 256;
    public static final double HOT_C = 45.0, COOL_C = HOT_C - 3.0, CRITICAL_C = 52.0;
    public static final int LOW_BATTERY = 15;
    /** cooldown before retrying to shed a pausable lease that could not stop yet (e.g. actively streaming) */
    public static final long SHED_COOLDOWN_MS = 60_000L;
    /** who pauses first when room is needed: the lowest rank, then the newest grant; one order for preemption in place() and for shed() */
    private static final Comparator<Lease> PAUSE_ORDER = Comparator.comparingInt((Lease x) -> -x.rank.ordinal()).thenComparingLong(x -> -x.granted);

    static final String MEASURING = "a model is being measured and has the phone to itself; this can start when the test ends";
    /** a job's rank: lower is more important. The owner's own action first, upkeep last */
    public enum Rank {
        OWNER_NOW("what you are doing right now"), AURORA("Aurora listening or speaking"), MODEL("a model answering"),
        GAME("a game in front"), BUILD("a build or a test"), DOWNLOAD("a download"), INDEX("indexing"), UPKEEP("upkeep");
        public final String words;
        Rank(String w) { words = w; }
        boolean heavyDeferrable() { return this == BUILD || this == INDEX || this == UPKEEP; }
    }

    /** what a job needs while it runs */
    public static final class Need {
        public long ramMb; public int bigCores; public boolean gpu, mic, net, mobileDataOk, alone;
        public static Need of(long ramMb, int bigCores) { Need n = new Need(); n.ramMb = Math.max(0, ramMb); n.bigCores = Math.max(0, bigCores); return n; }
        public Need gpu() { gpu = true; return this; }
        public Need mic() { mic = true; return this; }
        /** a measurement: anything heavy beside it would change its numbers, so nothing heavy starts until it ends; what the
         *  owner does and Aurora's voice still go on. The models that run are stopped by the test's own script */
        public Need alone() { alone = true; return this; }
        public Need net(boolean mobileDataOk) { net = true; this.mobileDataOk = mobileDataOk; return this; }
        String words() {
            List<String> w = new ArrayList<>();
            if (alone) w.add("the phone to itself");
            if (ramMb > 0) w.add(gb(ramMb) + " RAM");
            if (bigCores > 0) w.add(bigCores + " big core" + (bigCores == 1 ? "" : "s"));
            if (gpu) w.add("the GPU");
            if (mic) w.add("the microphone");
            if (net) w.add(mobileDataOk ? "the network" : "Wi-Fi");
            return w.isEmpty() ? "nothing" : String.join(", ", w);
        }
    }

    private volatile double hotC = HOT_C, criticalC = CRITICAL_C;
    /**
     * The owner's Heat Guard ({@link Heat}), null: none. While it is on it is the only rule about heat; while it is off, or
     * there is none, HOT_C and CRITICAL_C hold as they always did.
     */
    private volatile Heat heat;
    public void heat(Heat h) { heat = h; }
    private boolean guarded() { Heat h = heat; return h != null && h.on(); }
    /** Heat Guard's sentence when it holds this rank, else null */
    private String heatHolds(Rank r, Need need) {
        Heat h = heat; if (h == null || r.ordinal() < Rank.MODEL.ordinal() || r == Rank.GAME) return null;
        String w = h.why(r == Rank.MODEL ? Heat.Work.MODELS : need != null && need.alone ? Heat.Work.TESTS : Heat.Work.JOBS);
        return w.isEmpty() ? null : w;
    }
    public double hotC() { return hotC; }
    public double criticalC() { return criticalC; }

    /** the phone now, as Core reads it */
    public static final class Phone {
        public long ramTotalMb, ramUsedByOthersMb;
        /** virtual RAM that is free, MiB; -1 not read */ public long swapFreeMb = -1;
        public int bigCores = 4; public double tempC; public int batteryPct = 100;
        public boolean charging, wifi = true, mobileData;
        /** MemoryGovernor's current pressure state (NORMAL, LOW, CRITICAL) */
        public MemRules.State memState = MemRules.State.NORMAL;
        /** true while kernel/detector HEAT sees a lasting upward thermal shift */
        public boolean heatShift;
    }

    /**
     * Tracks sustained thermal shifts (kernel/detector HEAT) for the Governor without Android dependencies.
     * Enforces one detector sample per {@link #SAMPLE_INTERVAL_MS}, latches only above {@link #COOL_C},
     * and resets when temperature cools to or below {@link #COOL_C}, when the detector signals a downward
     * cooling shift, when temperature readings are missing for {@link #MAX_MISSING_SAMPLES} intervals, or
     * when no hot reading (>= {@link #HOT_C}) has been seen for {@link #STALE_MS}.
     */
    public static final class HeatTracker {
        public static final long SAMPLE_INTERVAL_MS = 15_000L;
        public static final int MAX_MISSING_SAMPLES = 3;
        public static final long STALE_MS = 5 * 60_000L;

        private final meridian.kernel.detector.Detector detector;
        private static final double COOL_GAP = HOT_C - COOL_C;
        private double hot = HOT_C;
        private boolean active;
        private long lastSampleAt = Long.MIN_VALUE;
        private long lastHotAt = Long.MIN_VALUE;
        private int missing;

        public HeatTracker() { this(new meridian.kernel.detector.Detector()); }
        public HeatTracker(meridian.kernel.detector.Detector detector) {
            this.detector = detector == null ? new meridian.kernel.detector.Detector() : detector;
        }

        /** the temperature that counts as hot (Governor.hotC) */
        public synchronized void hot(double c) { hot = c; }
        /** Feeds a temperature reading at {@code now} (ms). Returns the detector's shift signal (+1 up, -1 down, 0 none). */
        public synchronized int sample(double tempC, long now) {
            if (tempC > 0 && tempC <= hot - COOL_GAP) {
                active = false;
                missing = 0;
            } else if (active && lastHotAt != Long.MIN_VALUE && now - lastHotAt >= STALE_MS) {
                active = false;
            }
            if (tempC >= hot) {
                lastHotAt = now;
                missing = 0;
            }
            if (lastSampleAt != Long.MIN_VALUE && now - lastSampleAt < SAMPLE_INTERVAL_MS) return 0;
            lastSampleAt = now;
            if (tempC <= 0) {
                missing++;
                if (missing >= MAX_MISSING_SAMPLES) active = false;
                return 0;
            }
            missing = 0;
            int h = detector.add(tempC);
            if (h > 0 && tempC > hot - COOL_GAP) {
                active = true;
                lastHotAt = now;
            } else if (h < 0 || tempC <= hot - COOL_GAP) {
                active = false;
            }
            return h;
        }

        public synchronized boolean active() { return active; }
        public synchronized double mean() { return detector.mean(); }
    }

    /** one job holding (or waiting for) its share */
    public static final class Lease {
        public final long id; public final String job; public final Rank rank; public final Need need; public final boolean pausable;
        public final long asked, maxMs; long granted; boolean paused; String waitWhy = ""; long shedRetryAfter;
        Lease(long id, String job, Rank rank, Need need, boolean pausable, long asked, long maxMs) {
            this.id = id; this.job = job; this.rank = rank; this.need = need; this.pausable = pausable; this.asked = asked; this.maxMs = maxMs;
        }
        public boolean holding() { return granted > 0 && !paused; }
        public boolean paused() { return paused; }
        public String waitWhy() { return waitWhy; }
    }

    public enum Kind { GRANTED, QUEUED, REFUSED }

    /** the answer to an ask: what happened, why, and which held jobs must pause now for it */
    public static final class Answer {
        public final Kind kind; public final String why; public final Lease lease; public final List<Lease> pause;
        Answer(Kind kind, String why, Lease lease, List<Lease> pause) { this.kind = kind; this.why = why; this.lease = lease; this.pause = pause; }
    }

    private final List<Lease> leases = new ArrayList<>();
    private Phone phone = new Phone();
    private long seq;

    public synchronized void phone(Phone p) { if (p != null) phone = p; }

    /**
     * ask for a share. pausable: the job can stop and go on later without losing its work (a download, indexing);
     * maxMs: the share ends by itself after this long (0: until released).
     */
    public synchronized Answer ask(String job, Rank rank, Need need, boolean pausable, long maxMs, long now) {
        expire(now);
        Lease l = new Lease(++seq, job, rank, need, pausable, now, maxMs);
        String never = never(need);
        if (never != null) return new Answer(Kind.REFUSED, never, l, List.of());
        leases.add(l);
        return place(l, now);
    }

    /**
     * Immediate admission for a heavy job that does not wait in line: calls {@link #ask} and immediately releases an
     * ungranted {@link Kind#QUEUED} lease so nothing leaks in the waiting queue.
     */
    public synchronized Answer tryAcquire(String job, Rank rank, Need need, boolean pausable, long maxMs, long now) {
        Answer a = ask(job, rank, need, pausable, maxMs, now);
        if (a.kind == Kind.QUEUED) release(a.lease.id, now);
        return a;
    }

    /**
     * A model start that makes its own room: its script stops the models in leaving (their job names), one after another,
     * and measures the free memory after each, so whether it fits is measured there and not reckoned here. ask() with the
     * whole need while those models still hold their share would refuse a start that is fine; ask() with only the difference
     * would book too little for the new model. So the shares of the leaving ones are left out, the whole need is booked, and
     * only what stopping a model cannot change refuses it: a need over what this phone can give, a phone that is too hot,
     * and critical memory when nothing leaves. Lower-ranked work that can pause makes room as in {@link #ask}. The shares of
     * the leaving models stay until their ports are seen down (release). Never queued: a start does not wait in line.
     */
    public synchronized Answer askReplacing(String job, Rank rank, Need need, boolean pausable, java.util.Collection<String> leaving, long maxMs, long now) {
        expire(now);
        Lease l = new Lease(++seq, job, rank, need, pausable, now, maxMs);
        String never = never(need);
        if (never != null) return new Answer(Kind.REFUSED, never, l, List.of());
        List<Lease> without = new ArrayList<>(), victims = new ArrayList<>(), candidates = new ArrayList<>();
        for (Lease x : leases) if (x.holding() && leaving.contains(x.job)) without.add(x);
        boolean freesItself = phone.memState == MemRules.State.CRITICAL && !leaving.isEmpty() && (guarded() ? heatHolds(rank, need) == null : phone.tempC < criticalC);
        String hold = freesItself ? null : holdBack(l);
        if (hold != null) return new Answer(Kind.REFUSED, hold, l, List.of());
        for (Lease x : leases) if (x.holding() && x.need.alone) return new Answer(Kind.REFUSED, MEASURING, l, List.of());
        for (Lease x : leases) if (x.holding() && x.pausable && !without.contains(x) && x.rank.ordinal() > rank.ordinal()) candidates.add(x);
        candidates.sort(PAUSE_ORDER);
        for (Lease x : candidates) {
            if (gap(l, without) == null) break;
            victims.add(x); without.add(x);
        }
        for (Lease v : victims) { v.paused = true; v.waitWhy = "paused for " + job + " (" + rank.words + ")"; }
        leases.add(l); grant(l, now);
        return new Answer(Kind.GRANTED, victims.isEmpty() ? "granted" : "granted; paused " + names(victims), l, victims);
    }

    /** the job is done: its share is free, and waiting jobs that now fit are granted (returned, in the order granted) */
    public synchronized List<Lease> release(long id, long now) {
        leases.removeIf(x -> x.id == id);
        return retry(now);
    }

    /** shares that ran past their time end; waiting jobs that now fit are granted */
    public synchronized List<Lease> tick(long now) { expire(now); return retry(now); }

    /**
     * Sheds holding pausable leases when MemoryGovernor's level or thermal HEAT demands it, lowest rank first then
     * newest first (the same preemption order as {@link #place}). Already-paused leases are not returned again
     * (idempotent). Returns the leases paused now so the caller can stop them through the existing port/job chain.
     */
    public synchronized List<Lease> shed(long now) {
        expire(now);
        Phone p = phone;
        MemRules.State ms = p.memState == null ? MemRules.State.NORMAL : p.memState;
        boolean memCritical = ms == MemRules.State.CRITICAL;
        boolean memLow = ms == MemRules.State.LOW;
        boolean guarded = guarded();   /* the owner's Heat Guard decides about heat, work by work, below */
        boolean tempCritical = !guarded && p.tempC >= criticalC;
        boolean sustainedHeat = !guarded && p.tempC >= hotC && p.heatShift;
        boolean hot = !guarded && p.tempC >= hotC;
        if (!guarded && !memCritical && !memLow && !tempCritical && !hot) return List.of();

        boolean shedModels = memCritical || memLow || tempCritical || sustainedHeat;
        String why = memCritical ? "paused: memory is critical"
            : tempCritical ? String.format(Locale.ROOT, "paused: phone is too hot (%.0f °C)", p.tempC)
            : sustainedHeat ? String.format(Locale.ROOT, "paused: sustained heat (%.0f °C)", p.tempC)
            : memLow ? "paused: memory is low"
            : String.format(Locale.ROOT, "paused: phone is hot (%.0f °C)", p.tempC);

        List<Lease> candidates = new ArrayList<>();
        for (Lease x : leases) {
            /* a build stands still for heat although it never makes room for others; a measurement ends first, its number would be wrong */
            if (!x.holding() || !x.pausable && !(x.rank == Rank.BUILD && !x.need.alone && heatHolds(x.rank, x.need) != null)) continue;
            if (x.shedRetryAfter > now) continue;
            boolean eligible = (shedModels && x.rank.ordinal() >= Rank.MODEL.ordinal())
                || (!shedModels && hot && x.rank.heavyDeferrable()) || heatHolds(x.rank, x.need) != null;
            if (eligible) candidates.add(x);
        }
        if (candidates.isEmpty()) return List.of();
        candidates.sort(PAUSE_ORDER);
        for (Lease v : candidates) { String h = heatHolds(v.rank, v.need); v.paused = true; v.waitWhy = h != null ? h : why; }
        return candidates;
    }

    /**
     * Called when a paused lease cannot be stopped right now (for example a model port actively streaming a reply):
     * nothing is killed half-way, the lease keeps holding, and {@link #shed} waits {@link #SHED_COOLDOWN_MS} before
     * asking again.
     */
    public synchronized void keepRunning(long id, long now) {
        for (Lease x : leases) {
            if (x.id == id) {
                x.paused = false;
                x.waitWhy = "";
                x.shedRetryAfter = now + SHED_COOLDOWN_MS;
                return;
            }
        }
    }

    /** RAM the holding jobs use now (Core takes it off what the phone says is in use, to know what other apps use) */
    public synchronized long holdingRamMb() { long r = 0; for (Lease x : leases) if (x.holding()) r += x.need.ramMb; return r; }

    /** every job, holding, paused or waiting */
    public synchronized List<Lease> leases() { return new ArrayList<>(leases); }

    /* ---------------------------------------------------------------- deciding */

    private Answer place(Lease l, long now) {
        String hold = holdBack(l);
        if (hold != null) { l.waitWhy = hold; return new Answer(Kind.QUEUED, hold, l, List.of()); }
        String gap = gap(l, List.of());
        if (gap == null) { grant(l, now); return new Answer(Kind.GRANTED, "granted", l, List.of()); }
        /* preemption: pause lower-ranked jobs that can pause, lowest rank first, newest first, until it fits */
        List<Lease> victims = new ArrayList<>();
        List<Lease> candidates = new ArrayList<>();
        for (Lease x : leases) if (x != l && x.holding() && x.pausable && x.rank.ordinal() > l.rank.ordinal()) candidates.add(x);
        candidates.sort(PAUSE_ORDER);
        for (Lease x : candidates) {
            victims.add(x);
            if (gap(l, victims) == null) {
                for (Lease v : victims) { v.paused = true; v.waitWhy = "paused for " + l.job + " (" + l.rank.words + ")"; }
                grant(l, now);
                return new Answer(Kind.GRANTED, "granted; paused " + names(victims), l, victims);
            }
        }
        l.waitWhy = gap;
        return new Answer(Kind.QUEUED, gap, l, List.of());
    }

    private void grant(Lease l, long now) { if (l.paused) resumed.add(l); l.granted = now; l.paused = false; l.waitWhy = ""; }

    /* paused jobs that have their share again, until the caller has let them go on; whatever call gave it to them */
    private final List<Lease> resumed = new ArrayList<>();
    /** the paused jobs that may go on now, each once: the caller lets them run again */
    public synchronized List<Lease> takeResumed() {
        List<Lease> out = new ArrayList<>();
        for (Lease l : resumed) if (l.holding() && leases.contains(l)) out.add(l);
        resumed.clear();
        return out;
    }
    /** true while this job's share is taken from it: it should not work now */
    public synchronized boolean isPaused(long id) { for (Lease x : leases) if (x.id == id) return x.paused; return false; }

    /** waiting and paused jobs, by rank then age; each that fits now is granted */
    private List<Lease> retry(long now) {
        List<Lease> waiting = new ArrayList<>();
        for (Lease x : leases) if (!x.holding()) waiting.add(x);
        waiting.sort(Comparator.comparingInt((Lease x) -> x.rank.ordinal()).thenComparingLong(x -> x.asked));
        List<Lease> granted = new ArrayList<>();
        for (Lease x : waiting) {
            String hold = holdBack(x);
            if (hold != null) { x.waitWhy = hold; continue; }
            String gap = gap(x, List.of());
            if (gap == null) { grant(x, now); granted.add(x); } else x.waitWhy = gap;
        }
        return granted;
    }

    private void expire(long now) {
        leases.removeIf(x -> x.maxMs > 0 && x.granted > 0 && now - x.granted > x.maxMs);
    }

    /** what holds a job back whatever is free: heat, a low battery, no Wi-Fi */
    private String holdBack(Lease l) {
        Phone p = phone;
        MemRules.State ms = p.memState == null ? MemRules.State.NORMAL : p.memState;
        if (ms == MemRules.State.CRITICAL && l.rank.ordinal() >= Rank.MODEL.ordinal())
            return "memory is critical; it waits until memory frees up";
        if (ms == MemRules.State.LOW && l.rank.heavyDeferrable())
            return "memory is low; heavy work waits until memory frees up";
        String heatWhy = heatHolds(l.rank, l.need);
        if (heatWhy != null) return heatWhy;
        if (!guarded() && p.tempC >= criticalC && l.rank.ordinal() >= Rank.MODEL.ordinal())
            return String.format(Locale.ROOT, "the phone is too hot (%.0f °C); it waits until it cools below %.0f °C", p.tempC, criticalC);
        if (!guarded() && p.tempC >= hotC && l.rank.heavyDeferrable())
            return String.format(Locale.ROOT, "the phone is hot (%.0f °C); heavy work waits until it cools below %.0f °C", p.tempC, hotC);
        if (!p.charging && p.batteryPct < LOW_BATTERY && (l.rank.heavyDeferrable() || l.rank == Rank.DOWNLOAD))
            return "the battery is low (" + p.batteryPct + " %); it waits for the charger";
        if (l.need.net && !p.wifi && !(p.mobileData && l.need.mobileDataOk))
            return p.mobileData ? "it waits for Wi-Fi (mobile data is not allowed for it)" : "it waits for the network";
        return null;
    }

    /** what is missing for l to run beside every holding job except those in without; null: it fits */
    private String gap(Lease l, List<Lease> without) {
        long ram = 0; int cores = 0; Lease gpu = null, mic = null;
        for (Lease x : leases) {
            if (x == l || !x.holding() || without.contains(x)) continue;
            ram += x.need.ramMb; cores += x.need.bigCores;
            if (x.need.alone && l.rank.ordinal() >= Rank.MODEL.ordinal()) return MEASURING;
            if (l.need.alone && (x.need.alone || x.rank.ordinal() >= Rank.BUILD.ordinal())) return "a test needs the phone to itself, and " + x.rank.words + " is running";
            if (x.need.gpu) gpu = x;
            if (x.need.mic) mic = x;
        }
        if (l.need.gpu && gpu != null) return "the GPU is used by " + gpu.job;
        if (l.need.mic && mic != null) return "the microphone is used by " + mic.job;
        long free = budget() - ram;
        if (l.need.ramMb > free && !small(l, ram)) return "it needs " + gb(l.need.ramMb) + " RAM and " + gb(Math.max(0, free)) + " is free" + (ram > 0 ? " (" + holders() + ")" : " (other apps use the rest)");
        if (cores + l.need.bigCores > phone.bigCores) return "the big cores are busy (" + holders() + ")";
        return null;
    }

    /** A small job (a download, an index, a Termux script) may use half of the share kept for Android while Android itself says
     *  memory is fine: with 2.6 GB free on the S26 the budget said 18 MB, and setup's 128 MB download was refused each time. */
    private boolean small(Lease l, long ram) {
        if (l.need.ramMb > SMALL_MB || (phone.memState != null && phone.memState != MemRules.State.NORMAL)) return false;
        long kept = (long) (phone.ramTotalMb * (1 - RAM_SHARE)), left = phone.ramTotalMb - kept / 2 - Math.max(0, phone.ramUsedByOthersMb) - ram;
        return l.need.ramMb <= left;
    }

    /** a need this phone can never meet */
    private String never(Need n) {
        long cap = (long) (phone.ramTotalMb * RAM_SHARE);
        if (phone.ramTotalMb > 0 && n.ramMb > cap) return "it needs " + gb(n.ramMb) + " RAM; this phone can give at most " + gb(cap);
        if (n.bigCores > phone.bigCores) return "it needs " + n.bigCores + " big cores; this phone has " + phone.bigCores;
        return null;
    }

    /* what is left to Android: its share, or 256 MB when the other apps can move into virtual RAM (the same measure as engine/fit
       Fit.margin). Until 4.2.3 1.7 GB of the S26 stood aside always, and a 4B in Q8 could never be started from the app */
    private long kept() { long share = (long) (phone.ramTotalMb * (1 - RAM_SHARE)); return phone.swapFreeMb >= 4096 && phone.memState != MemRules.State.CRITICAL ? Math.min(share, 256) : share; }

    private long budget() {
        if (phone.ramTotalMb <= 0) return Long.MAX_VALUE / 4;
        return Math.max(0, phone.ramTotalMb - kept() - Math.max(0, phone.ramUsedByOthersMb));
    }

    private String holders() {
        List<String> h = new ArrayList<>();
        for (Lease x : leases) if (x.holding()) h.add(x.job + " " + gb(x.need.ramMb));
        return h.isEmpty() ? "nothing of Meridian's" : String.join(", ", h);
    }

    static String names(List<Lease> ls) { List<String> n = new ArrayList<>(); for (Lease x : ls) n.add(x.job); return String.join(", ", n); }
    static String gb(long mb) { return mb >= 1024 ? String.format(Locale.ROOT, "%.1f GB", mb / 1024.0) : mb + " MB"; }

    /* ---------------------------------------------------------------- for the Board and the page */

    /** the Governor's facts: the share in use, and each job holding, paused or waiting (with why) */
    public synchronized List<Fact.Draft> facts() {
        List<Fact.Draft> out = new ArrayList<>();
        long ram = 0; int holding = 0, waiting = 0;
        for (Lease x : leases) if (x.holding()) { ram += x.need.ramMb; holding++; } else waiting++;
        long budget = budget();
        out.add(Fact.ok("share", holding == 0 ? "No heavy job is running." : holding + " heavy job" + (holding == 1 ? " runs" : "s run") + (waiting > 0 ? ", " + waiting + " wait." : "."))
            .have(gb(ram) + " of " + (budget >= Long.MAX_VALUE / 8 ? "?" : gb(budget)) + " RAM, " + String.format(Locale.ROOT, "%.0f °C", phone.tempC) + ", battery " + phone.batteryPct + " %")
            .evidence("leases and the phone's readings"));
        for (Lease x : leases) {
            String part = "job-" + x.id;
            if (x.holding()) out.add(Fact.draft(part, Fact.State.WORKING, x.job + " runs (" + x.rank.words + "), with " + x.need.words() + ".").have(x.need.words()));
            else out.add(Fact.draft(part, Fact.State.WORKING, x.job + (x.paused ? " is paused: " : " waits: ") + x.waitWhy + ".").want(x.need.words()));
        }
        return out;
    }

    public synchronized Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        List<Object> ls = new ArrayList<>();
        for (Lease x : leases) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("id", x.id); o.put("job", x.job); o.put("rank", x.rank.name().toLowerCase(Locale.ROOT)); o.put("needs", x.need.words());
            o.put("state", x.holding() ? "running" : x.paused ? "paused" : "waiting"); if (!x.waitWhy.isEmpty()) o.put("why", x.waitWhy);
            ls.add(o);
        }
        m.put("leases", ls);
        m.put("ramBudgetMb", budget() >= Long.MAX_VALUE / 8 ? null : budget());
        m.put("memState", (phone.memState == null ? MemRules.State.NORMAL : phone.memState).name()); m.put("heatShift", phone.heatShift);
        m.put("tempC", phone.tempC); m.put("hotC", hotC); m.put("criticalC", criticalC); m.put("batteryPct", phone.batteryPct); m.put("charging", phone.charging); m.put("wifi", phone.wifi);
        return m;
    }
}
