package com.meridian.core.mem;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import java.util.List;
import java.util.Map;
import meridian.hardware.memoryguard.Governor;
import meridian.hardware.memoryguard.Heat;

/**
 * The Governor in Core. The phone's state is read when a decision is made, from what Android gives at once without a
 * helper (memory, battery, network), so it is never stale and costs nothing between decisions:
 *   RAM: ActivityManager's total and available; what Meridian's own holding jobs use is taken off, the rest is other apps.
 *   heat: the battery's temperature (the phone's body); battery: level and charging, from the sticky battery broadcast.
 *   network: Wi-Fi (or ethernet) versus mobile data, from the active network.
 * A heavy job asks with ask() and releases with release(); a granted job that must pause is told through its pause list.
 */
public final class CoreGovernor {
    private CoreGovernor() { }

    private static final Governor G = new Governor();

    public static Governor governor() { return G; }

    /** read the phone into the Governor now */
    public static void readPhone(Context c) {
        Governor.Phone p = new Governor.Phone();
        try {
            ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo(); am.getMemoryInfo(mi);
            p.ramTotalMb = mi.totalMem >> 20;
            p.ramUsedByOthersMb = Math.max(0, ((mi.totalMem - mi.availMem) >> 20) - MemoryGovernor.gpuPool() - G.holdingRamMb());
            p.swapFreeMb = MemoryGovernor.swapFree();
        } catch (Throwable e) { android.util.Log.w("core.governor", "memory was not read", e); }
        try {
            Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (b != null) {
                int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                if (level >= 0 && scale > 0) p.batteryPct = Math.round(level * 100f / scale);
                int st = b.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                p.charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL;
                p.tempC = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0;
            }
        } catch (Throwable e) { android.util.Log.w("core.governor", "the battery was not read", e); }
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            p.wifi = nc != null && (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
            p.mobileData = nc != null && nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
        } catch (Throwable e) { android.util.Log.w("core.governor", "the network was not read", e); }
        p.bigCores = com.meridian.core.work.PhoneCores.big();
        p.memState = MemoryGovernor.phoneState();   // the phone's, not Core's own size: that is for Core to slim down
        trend(c, p);
        p.heatShift = HEAT.active();
        G.phone(p);
    }

    /* a lasting shift, not a spike (kernel/detector: EWMA baseline and two-sided CUSUM, one signal per shift): the phone's
       heat and what other apps take, written to the Journal so a slow change is seen before it becomes a problem */
    private static final Governor.HeatTracker HEAT = new Governor.HeatTracker();
    private static final meridian.kernel.detector.Detector OTHERS = new meridian.kernel.detector.Detector();
    private static volatile String trend = "";
    private static long lastOthersAt;
    /** acts on leases the Governor decided to pause (e.g. CoreApp stops an idle model port via stop-port); return false if busy so nothing is killed half-way */
    public interface PauseHandler {
        boolean pause(Context c, Governor.Lease lease);
        /** the lease has its share again: let the job go on where it was */
        void resume(Context c, Governor.Lease lease);
    }
    /* Core's own jobs that look at goOn() between two pieces of work: a pause is theirs to keep */
    private static final java.util.Set<Long> OWN = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static final ThreadLocal<Long> MINE = new ThreadLocal<>();
    /** this thread does the work of the lease and asks goOn() between two pieces of it (until release()) */
    public static void works(long lease) { if (lease > 0) { MINE.set(lease); OWN.add(lease); } }
    /** true when this thread's job is paused now */
    public static boolean paused() { Long id = MINE.get(); return id != null && G.isPaused(id); }
    /** waits while this thread's job is paused; true when it did wait (an open connection may be gone by then) */
    public static boolean goOn() throws InterruptedException {
        if (!paused()) return false;
        synchronized (OWN) { while (paused()) OWN.wait(2000); }
        return true;
    }
    /** Heat Guard, the one for the whole family; its rule is the owner's (core/settings, given by CoreApp) */
    private static final Heat GUARD = new Heat();
    static { G.heat(GUARD); }
    /** hears what stands still or goes on because of heat (front/core HeatNotice) */
    public interface HeatListener { void heat(Context c, List<Heat.Change> changes, Heat guard); }
    private static volatile HeatListener heatListener;
    public static void onHeat(HeatListener l) { heatListener = l; }
    public static Heat heat() { return GUARD; }
    /** the owner changed his limits */
    public static void heatRule(Context c, boolean on, double limitC, double coolC, long waitMs, java.util.Map<String, Integer> own) {
        told(c, GUARD.rule(on, limitC, coolC, waitMs, own));
    }
    private static void told(Context c, List<Heat.Change> l) {
        if (l.isEmpty()) return;
        StringBuilder b = new StringBuilder();
        for (Heat.Change x : l) b.append(b.length() == 0 ? "" : ", ").append(x.work.label);
        note(c, "heat-guard", (l.get(0).held ? "Heat Guard paused: " : "Heat Guard let go on: ") + b + String.format(java.util.Locale.ROOT, " (%.0f °C)", l.get(0).at));
        HeatListener h = heatListener;
        if (h != null) try { h.heat(c, l, GUARD); } catch (Throwable t) { android.util.Log.w("core.governor", "the heat listener failed", t); }
    }
    private static volatile PauseHandler pauseHandler;
    public static void setPauseHandler(PauseHandler h) { pauseHandler = h; }
    public static String trend() { return trend; }
    private static synchronized void trend(Context c, Governor.Phone p) {
        long now = System.currentTimeMillis();
        told(c, GUARD.sample(p.tempC, now));
        HEAT.hot(G.hotC());
        int h = HEAT.sample(p.tempC, now);
        if (h != 0) note(c, "heat", (h > 0 ? "The phone has been getting warmer and stays warmer: " : "The phone has cooled down and stays cooler: ") + String.format(java.util.Locale.ROOT, "%.0f °C (it was about %.0f °C)", p.tempC, HEAT.mean()));
        if (now - lastOthersAt < Governor.HeatTracker.SAMPLE_INTERVAL_MS) return;   /* one sample per 15 s at most, however often the Governor is asked */
        lastOthersAt = now;
        int o = p.ramTotalMb > 0 ? OTHERS.add(p.ramUsedByOthersMb) : 0;
        if (o != 0) note(c, "other-apps", (o > 0 ? "Other apps take more memory and keep it: " : "Other apps take less memory now: ") + (p.ramUsedByOthersMb / 1024) + " GB (it was about " + Math.round(OTHERS.mean() / 1024) + " GB)");
    }
    private static void note(Context c, String what, String words) {
        trend = words;
        com.meridian.core.ledger.CoreJournal.write(c, meridian.core.ledger.Journal.NOTE, "governor " + what, null, "shift", words, null);
    }

    /** a heavy job asks for its share; the phone is read first */
    public static Governor.Answer ask(Context c, String job, Governor.Rank rank, Governor.Need need, boolean pausable, long maxMs) {
        return answered(c, job, rank, need, pausable, maxMs, false);
    }

    /** a model start whose script stops the jobs in leaving first (Governor.askReplacing): granted or refused, never queued */
    public static Governor.Answer askReplacing(Context c, String job, Governor.Rank rank, Governor.Need need, boolean pausable, java.util.Collection<String> leaving) {
        readPhone(c);
        long now = System.currentTimeMillis();
        Governor.Answer a = G.askReplacing(job, rank, need, pausable, leaving, 0, now);
        applyPauses(c, a.pause, now);
        applyResumes(c);
        com.meridian.core.pulse.CoreBoard.poke(c, "hardware/memory-guard");
        return a;
    }

    /** reads the phone, asks (or tries, with Governor.tryAcquire, which never leaves a queued lease), applies pauses */
    private static Governor.Answer answered(Context c, String job, Governor.Rank rank, Governor.Need need, boolean pausable, long maxMs, boolean tryOnly) {
        readPhone(c);
        long now = System.currentTimeMillis();
        Governor.Answer a = tryOnly ? G.tryAcquire(job, rank, need, pausable, maxMs, now) : G.ask(job, rank, need, pausable, maxMs, now);
        applyPauses(c, a.pause, now);
        applyResumes(c);
        com.meridian.core.pulse.CoreBoard.poke(c, "hardware/memory-guard");
        return a;
    }

    /**
     * Immediate admission for a heavy job that does not wait in line: asks the Governor, releases an ungranted
     * QUEUED lease immediately so nothing leaks in the queue, and returns the granted lease id (> 0) or records the
     * holdback/refusal reason in whyOut[0] and returns 0.
     */
    public static long acquire(Context c, String job, Governor.Rank rank, Governor.Need need, boolean pausable, long maxMs, String[] whyOut) {
        Governor.Answer a = answered(c, job, rank, need, pausable, maxMs, true);
        if (a.kind == Governor.Kind.GRANTED) return a.lease.id;
        if (whyOut != null && whyOut.length > 0) whyOut[0] = a.why;
        return 0L;
    }

    /** the job is done; returns the waiting jobs that now run */
    public static List<Governor.Lease> release(Context c, long id) {
        readPhone(c);
        OWN.remove(id); if (Long.valueOf(id).equals(MINE.get())) MINE.remove();
        List<Governor.Lease> l = G.release(id, System.currentTimeMillis());
        applyResumes(c);
        com.meridian.core.pulse.CoreBoard.poke(c, "hardware/memory-guard");
        return l;
    }

    /** the page's gov.state */
    public static Map<String, Object> state(Context c) {
        readPhone(c);
        G.tick(System.currentTimeMillis());
        applyResumes(c);
        return G.toMap();
    }

    /** called by MemoryGovernor when memory state changes or on periodic checks: feeds MemoryGovernor + HEAT into Governor and sheds pausable leases if needed */
    public static List<Governor.Lease> reconcile(Context c) {
        if (c == null) return java.util.Collections.emptyList();
        readPhone(c);
        long now = System.currentTimeMillis();
        List<Governor.Lease> shed = G.shed(now);
        if (!shed.isEmpty()) {
            applyPauses(c, shed, now);
            com.meridian.core.pulse.CoreBoard.poke(c, "hardware/memory-guard");
        } else if (!G.tick(now).isEmpty()) {
            com.meridian.core.pulse.CoreBoard.poke(c, "hardware/memory-guard");
        }
        applyResumes(c);
        return shed;
    }

    /** what was paused and has its share again goes on */
    private static void applyResumes(Context c) {
        PauseHandler h = pauseHandler;
        for (Governor.Lease l : G.takeResumed()) {
            if (OWN.contains(l.id)) synchronized (OWN) { OWN.notifyAll(); }
            else if (h != null) try { h.resume(c, l); } catch (Throwable t) { android.util.Log.w("core.governor", "resume handler failed for " + l.job, t); }
        }
    }

    private static void applyPauses(Context c, List<Governor.Lease> paused, long now) {
        PauseHandler h = pauseHandler;
        if (h == null || paused == null || paused.isEmpty()) return;
        for (Governor.Lease l : paused) {
            boolean stopped = OWN.contains(l.id);
            if (!stopped) try { stopped = h.pause(c, l); }
            catch (Throwable t) { android.util.Log.w("core.governor", "pause handler failed for " + l.job, t); }
            if (!stopped) G.keepRunning(l.id, now);
        }
    }
}
