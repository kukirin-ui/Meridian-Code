package com.meridian.core.mem;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Debug;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.WebView;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.pulse.Beats;
import com.meridian.core.work.WorkService;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import meridian.hardware.memoryguard.MemRules;
import meridian.hardware.memoryguard.MemRules.State;
import meridian.hardware.memoryguard.MemTop;
import meridian.kernel.json.Json;
import org.json.JSONObject;

/**
 * Core's Memory Governor (from the owner's Meridian Core Runtime v3.2.2, fitted to Core):
 *  - one per Core process, started by Core's Application; it consumes Core's authoritative tlm.phone memory reading
 *    and Core's own PSS every 30 s, every 5 s while the state is LOW or CRITICAL, and takes Android's trim signals (they count
 *    for 60 s, or until two healthy samples in a row);
 *  - the state (MemRules: hysteresis, so it does not flap) goes to the family on tlm.mem, only when it changes;
 *  - Core's page gets it as window.MeridianMem(state, meta), and the page's activity sets its renderer priority from it;
 *  - the 0..100 percent check, PSS from Debug.MemoryInfo first, three failed samples in a row = readings not valid
 *    (published with -1 values); when the state leaves normal, who held the memory (MemTop, through Core's helper).
 * The old Core MemoryGovernor.kt, in Java.
 */
public final class MemoryGovernor {
    private MemoryGovernor() { }

    private static final String TAG = "MemoryGovernor";
    private static final long NORMAL_INTERVAL_SEC = 30, ELEVATED_INTERVAL_SEC = 5, TRIM_TTL_MS = 60_000, TOP_EVERY_MS = 120_000;
    private static final int MAX_FAILED_SAMPLES = 3, HEALTHY_SAMPLES_FOR_TRIM_RESET = 2;

    public interface Listener { void onMemoryState(State state, State previous, String reason); }

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static volatile Context ctx;
    private static volatile ScheduledExecutorService exec;
    private static volatile ScheduledFuture<?> task, phoneLeaseTask;
    private static volatile long intervalSec = NORMAL_INTERVAL_SEC;
    private static volatile Listener listener;
    private static volatile WeakReference<WebView> webRef;
    private static volatile State effective = State.NORMAL, systemState = State.NORMAL, processState = State.NORMAL, trimState = State.NORMAL;
    private static volatile long trimUntil, availMb = -1, totalMb = -1, swapFreeMb = -1, swapTotalMb = -1, pssMb = -1, topAt, lastBeat, gpuPoolMb;
    private static volatile int healthy, failed;
    private static volatile boolean valid, published, topReading;
    private static volatile String reason = "startup", source = "unavailable";
    private static volatile double availPct = -1, physicalAvailPct = -1, waitSome = -1, waitAll = -1;   /* the last two: percent of ten seconds spent waiting for memory */
    private static volatile boolean virtualEnabled;
    private static volatile MemTop.Top top;

    public static synchronized void init(Context context) {
        ctx = context.getApplicationContext();
        if (!RUNNING.compareAndSet(false, true)) return;
        exec = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "meridian-memgov"); t.setDaemon(true); return t; });
        phoneLeaseTask = exec.scheduleWithFixedDelay(() -> {
            try { WorkService.phoneLease(ctx, "memory-governor", true); }
            catch (Throwable t) { Log.w(TAG, "phone telemetry lease could not be renewed", t); }
        }, 0, 10, TimeUnit.SECONDS);
        schedule(NORMAL_INTERVAL_SEC, 0);
    }

    public static State state() { return effective; }

    /** Core's page: it gets the state now and on every change; null detaches it (the activity is going away) */
    public static void attachWebView(WebView web) {
        webRef = web == null ? null : new WeakReference<>(web);
        if (web != null) notifyPage();
    }

    /** one listener (the page's activity), called on the main thread; it gets the current state at once */
    public static void setListener(final Listener l) {
        listener = l;
        if (l != null) { final State s = effective; final String r = reason; MAIN.post(() -> { try { l.onMemoryState(s, s, "sync:" + r); } catch (Throwable t) { Log.w(TAG, "listener sync failed", t); } }); }
    }

    /** what the graphics driver keeps ready for the next model, MiB: free, but Android's own reading leaves it out (PhoneTlm) */
    public static long gpuPool() { return Math.max(0, gpuPoolMb); }

    /** the virtual RAM that is free, MiB; -1 when it was not read */
    static long swapFree() { return swapTotalMb > 0 ? swapFreeMb : -1; }
    public static void onTrimMemory(int level) {
        State signal = MemRules.trimSignal(level);
        synchronized (MemoryGovernor.class) {
            if (signal != null && (signal.ordinal() >= trimState.ordinal() || trimExpired())) { trimState = signal; trimUntil = SystemClock.elapsedRealtime() + TRIM_TTL_MS; healthy = 0; }
        }
        evaluate("android trim " + level);
        ScheduledExecutorService e = exec;
        if (signal != null && e != null) e.execute(MemoryGovernor::safeSample);   /* a fresh reading right after Android's signal */
    }

    /** off the main thread; skipped while one reading runs or when the last one is younger than TOP_EVERY_MS */
    private static void readTop() {
        final Context c = ctx; ScheduledExecutorService e = exec;
        if (c == null || e == null) return;
        if (topReading || System.currentTimeMillis() - topAt < TOP_EVERY_MS) return;
        topReading = true;
        e.execute(() -> {
            try {
                String out = com.meridian.core.work.Elev.output(c, MemTop.CMD);
                MemTop.Top t = MemTop.parse(out, 8);
                if (!t.procs.isEmpty()) { top = t; topAt = System.currentTimeMillis(); }
                else Log.w(TAG, "who holds the memory: not read (" + (out == null ? "Core's helper is not running" : "no list") + ")");
            } catch (Throwable t) { Log.w(TAG, "who holds the memory: not read", t); }
            finally { topReading = false; }
        });
    }

    /** for the record of a page Android ended: the state, which reading decided it (phone, core, android, normal), the limits,
     *  and who held the memory */
    public static synchronized Map<String, Object> forRecord() {
        String by = effective == State.NORMAL ? "normal" : trimState == effective ? "android" : systemState == effective ? "phone" : "core";
        Map<String, Object> o = snapshot(reason);
        o.put("state", effective.name()); o.put("by", by); o.put("lowPct", MemRules.LOW_THRESHOLD); o.put("criticalPct", MemRules.CRITICAL_THRESHOLD);
        if (waitSome >= 0) { o.put("waitSomePct", waitSome); o.put("waitAllPct", waitAll); }
        o.put("coreLowMB", (double) MemRules.APP_PSS_LOW_MB); o.put("coreCriticalMB", (double) MemRules.APP_PSS_CRITICAL_MB);
        MemTop.Top t = top;
        if (t != null && !t.procs.isEmpty()) {
            List<Object> a = new ArrayList<>();
            for (MemTop.Proc p : t.procs) { Map<String, Object> x = new LinkedHashMap<>(); x.put("name", p.name); x.put("mb", (double) p.mb); a.add(x); }
            o.put("top", a); o.put("topKind", t.kind); o.put("topAt", (double) topAt);
        }
        return o;
    }

    /** What the phone's memory itself says: what a model may take is decided by this. Core being big, or Android asking Core to
     *  trim while it is in the background, is Core's own matter: with 65 % free it must not hold a model back. */
    public static synchronized State phoneState() { return valid ? systemState : MemRules.effective(false, State.NORMAL, State.NORMAL, trimState); }

    /** RAM Plus uses the active swap pool as virtual capacity; physical and combined shares remain separately visible. */
    public static String describe() {
        State phone = phoneState();
        String s = phone.name() + (effective != phone ? " (Core itself: " + effective.name() + ")" : "") + (valid ? ", RAM " + String.format(Locale.US, "%.1f", physicalAvailPct) + "% free" + (virtualEnabled ? " · with virtual RAM " + String.format(Locale.US, "%.1f", availPct) + "%" : "") + ", Core " + pssMb + " MB" : ", readings not valid");
        if (valid && swapTotalMb > 0 && swapFreeMb >= 0 && swapFreeMb <= swapTotalMb) s += ", swap " + (swapTotalMb - swapFreeMb) + " of " + swapTotalMb + " MB used";
        return s;
    }

    private static synchronized void schedule(long periodSec, long delaySec) {
        ScheduledExecutorService e = exec;
        if (e == null || !RUNNING.get()) return;
        if (task != null) task.cancel(false);
        intervalSec = periodSec;
        task = e.scheduleWithFixedDelay(MemoryGovernor::safeSample, delaySec, periodSec, TimeUnit.SECONDS);
    }

    private static boolean trimExpired() { return trimUntil > 0 && SystemClock.elapsedRealtime() >= trimUntil; }

    private static void safeSample() {
        if (!RUNNING.get()) return;
        try { sample(); } catch (Throwable t) { Log.w(TAG, "sample failed", t); sampleFailed(); }
    }

    private static void sample() {
        Context c = ctx; if (c == null) return;
        ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
        if (!readSystem(am)) { sampleFailed(); return; }
        long pss = readPss(am);
        if (pss <= 0) { sampleFailed(); return; }
        synchronized (MemoryGovernor.class) {
            pssMb = pss; failed = 0; valid = true;
            systemState = MemRules.system(availPct, systemState);
            processState = MemRules.process(pss, processState);
            healthy = systemState == State.NORMAL && processState == State.NORMAL ? healthy + 1 : 0;
        }
        evaluate("memory sample");
        try { CoreGovernor.reconcile(c); } catch (Throwable t) { Log.w(TAG, "governor reconcile failed", t); }
        if (!published) publish("first reading");
        beat(true, "free " + String.format(Locale.US, "%.0f", availPct) + "%, Core " + pss + " MB", null);
    }

    /** the pulse: at most every 10 minutes while it is fine, at once when the readings fail; queued on the governor's own
     *  thread after the reading that asked for it (no thread of its own) */
    private static void beat(boolean ok, String note, String err) {
        final Context c = ctx; ScheduledExecutorService e = exec;
        if (c == null || e == null) return;
        long now = System.currentTimeMillis();
        if (ok && now - lastBeat < 10 * 60_000L) return;
        lastBeat = now;
        try { e.execute(() -> Beats.mark(c, "core.memgov", ok, 0, note, err)); }
        catch (java.util.concurrent.RejectedExecutionException stopped) { Log.i(TAG, "no beat: the governor stopped"); }
    }

    /** Memory data comes only from Core's phone telemetry; no second /proc or Settings reader lives here. */
    private static boolean readSystem(ActivityManager am) {
        Context c = ctx;
        if (c == null) return false;
        try {
            String json = FamilyDataProvider.portData(c, "tlm.phone", null);
            if (json == null) return false;
            JSONObject r = new JSONObject(json);
            long totalKb = r.optLong("memTotal", -1), availKb = r.optLong("memAvail", -1);
            long swapTotalKb = r.optLong("swapTotal", -1), swapFreeKb = r.optLong("swapFree", -1);
            double physical = r.optDouble("physicalAvailPct", -1);
            double combined = r.optDouble("availPct", -1);
            boolean virtual = r.optBoolean("ramPlusEnabled", false) && combined >= 0;
            if (physical < 0 || combined < 0 || totalKb <= 0 || availKb < 0) return false;
            JSONObject psi = r.optJSONObject("psi");
            waitSome = psi == null ? -1 : psi.optDouble("some", -1); waitAll = psi == null ? -1 : psi.optDouble("full", -1);
            gpuPoolMb = Math.max(0, r.optLong("gpuPool", 0)) / 1024;
            reading(combined, physical, availKb / 1024, totalKb / 1024,
                swapTotalKb >= 0 && swapFreeKb >= 0 ? swapFreeKb / 1024 : -1,
                swapTotalKb >= 0 && swapFreeKb >= 0 ? swapTotalKb / 1024 : -1,
                virtual, "tlm.phone");
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Core phone memory telemetry is not readable", e);
            return false;
        }
    }

    private static void reading(double p, double physical, long a, long t, long sf, long st, boolean virtual, String s) {
        availPct = p; physicalAvailPct = physical; availMb = a; totalMb = t;
        swapFreeMb = sf; swapTotalMb = st; virtualEnabled = virtual; source = s;
    }

    private static long readPss(ActivityManager am) {
        try { Debug.MemoryInfo mi = new Debug.MemoryInfo(); Debug.getMemoryInfo(mi); long pss = mi.getTotalPss(); if (pss > 0) return pss / 1024; }
        catch (Exception e) { Log.w(TAG, "own PSS through Debug failed", e); }
        if (am == null) return -1;
        try { Debug.MemoryInfo[] infos = am.getProcessMemoryInfo(new int[] { Process.myPid() }); return infos.length > 0 && infos[0].getTotalPss() > 0 ? infos[0].getTotalPss() / 1024 : -1; }
        catch (Exception e) { return -1; }
    }

    private static void sampleFailed() {
        synchronized (MemoryGovernor.class) {
            failed++; healthy = 0;
            if (failed >= MAX_FAILED_SAMPLES) { valid = false; systemState = State.NORMAL; processState = State.NORMAL; }
        }
        evaluate("readings unavailable (" + failed + ")");
        if (!valid) beat(false, "no readings", "Core cannot read the phone's memory (" + failed + " readings in a row failed)");
    }

    /** the phone's state the family was told last */
    private static volatile State told = State.NORMAL;
    private static void evaluate(String why) {
        boolean changed = false; State prev = State.NORMAL, now;
        synchronized (MemoryGovernor.class) {
            if (trimState != State.NORMAL && (trimExpired() || healthy >= HEALTHY_SAMPLES_FOR_TRIM_RESET)) { trimState = State.NORMAL; trimUntil = 0; healthy = 0; }
            now = MemRules.effective(valid, systemState, processState, trimState);
            reason = now == State.NORMAL ? why : trimState == now ? "Android asked to trim (" + why + ")"
                : systemState == now ? "phone memory low (" + String.format(Locale.US, "%.1f", availPct) + "% free)" : "Core uses " + pssMb + " MB";
            if (now != effective) { prev = effective; effective = now; changed = true; }
        }
        State phone = phoneState(); boolean tell = phone != told; told = phone;
        if (!changed) { if (tell) publish(reason); return; }   /* the phone's own state changed under Core's: the family hears that too */
        Log.i(TAG, "memory " + prev + " -> " + now + ": " + reason);
        if (now != State.NORMAL) readTop();
        publish(reason);
        notifyPage();
        final Listener l = listener; final State to = now, from = prev; final String r = reason;
        if (l != null) MAIN.post(() -> { if (listener == l) try { l.onMemoryState(to, from, r); } catch (Throwable t) { Log.w(TAG, "listener failed", t); } });
        final Context c = ctx; ScheduledExecutorService e = exec;
        if (c != null) { Runnable r2 = () -> { try { CoreGovernor.reconcile(c); } catch (Throwable t) { Log.w(TAG, "governor reconcile failed", t); } }; if (e != null && Looper.myLooper() == Looper.getMainLooper()) e.execute(r2); else r2.run(); }
        long every = to == State.NORMAL ? NORMAL_INTERVAL_SEC : ELEVATED_INTERVAL_SEC;
        if (every != intervalSec) schedule(every, every);
    }

    private static Map<String, Object> snapshot(String why) {
        Map<String, Object> o = new LinkedHashMap<>();
        /* what the family sees and drops its caches for is the phone's memory; Core being big is Core's own matter (pssMB says it) */
        o.put("state", phoneState().name()); o.put("at", (double) System.currentTimeMillis());
        o.put("availPct", valid ? Math.round(availPct * 10.0) / 10.0 : -1.0);
        o.put("physicalAvailPct", valid ? Math.round(physicalAvailPct * 10.0) / 10.0 : -1.0);
        o.put("virtualEnabled", valid && virtualEnabled);
        o.put("availMB", (double) (valid ? availMb : -1)); o.put("totalMB", (double) (valid ? totalMb : -1));
        o.put("swapFreeMB", (double) (valid ? swapFreeMb : -1));
        o.put("swapTotalMB", (double) (valid ? swapTotalMb : -1));
        o.put("swapUsedPct", (double) (valid && swapTotalMb > 0 && swapFreeMb >= 0 && swapFreeMb <= swapTotalMb ? Math.round((swapTotalMb - swapFreeMb) * 1000.0 / swapTotalMb) / 10.0 : -1));
        o.put("pssMB", (double) (valid ? pssMb : -1)); o.put("valid", valid);
        o.put("source", valid ? source : "unavailable"); o.put("reason", why.length() > 120 ? why.substring(0, 120) : why);
        return o;
    }

    /** off the main thread: the port write is a SQLite write */
    private static void publish(String why) {
        final Context c = ctx; if (c == null) return;
        final String json = Json.json(snapshot(why));
        Runnable run = () -> {
            try {
                android.os.Bundle r = FamilyDataProvider.publish(c, "tlm.mem", json);
                if (r != null && r.getString("err") != null) Log.w(TAG, "tlm.mem refused: " + r.getString("err")); else published = true;
            } catch (Throwable t) { Log.w(TAG, "tlm.mem not published", t); }
        };
        ScheduledExecutorService e = exec;
        if (e != null && Looper.myLooper() == Looper.getMainLooper()) e.execute(run); else run.run();
    }

    private static void notifyPage() {
        final String js = "window.MeridianMem&&window.MeridianMem(" + Json.json(effective.name()) + "," + Json.json(snapshot(reason)) + ")";
        MAIN.post(() -> {
            WeakReference<WebView> ref = webRef; WebView w = ref == null ? null : ref.get();
            if (w == null) return;
            try { w.evaluateJavascript(js, null); } catch (Exception e) { Log.w(TAG, "page not told", e); }
        });
    }
}
