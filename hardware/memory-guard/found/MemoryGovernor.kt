// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mem/MemoryGovernor.kt, whole file (lines 1-310)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.mem

import android.app.ActivityManager
import android.content.Context
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.util.Log
import android.webkit.WebView
import com.meridian.core.mem.MemRules.State
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 3.0.16 Core's Memory Governor, from the owner's Meridian Core Runtime v3.2.2 (MemoryGovernor), fitted to Core:
 *
 *  - one per Core process, started by CoreApp; it reads /proc/meminfo (ActivityManager when that cannot be read) and
 *    Core's own PSS every 30 s, every 5 s while the state is LOW or CRITICAL, and takes Android's trim signals (they count
 *    for 60 s, or until two healthy samples in a row);
 *  - the state (MemRules: hysteresis, so it does not flap) goes to the family on the tlm.mem port through Core's own port
 *    rules (FamilyDataProvider.publish), only when it changes: no new broadcast and no new permission, the apps read it
 *    with MeridianBus like every other Core reading (shared/web/meridian-mem.js);
 *  - Core's page gets it as window.MeridianMem(state, meta) (values quoted with JSONObject.quote), and HubActivity sets the
 *    page's renderer priority from it (MemRules.rendererPolicy);
 *  - kept from v3.2.2: the 0..100 percent check, PSS from Debug.MemoryInfo first (no API 29+ throttling for the own
 *    process), failed samples counted (three in a row = readings not valid, published with -1 values), the listener synced
 *    on attach. Dropped: MeridianCoreActivity and MeridianWebViewGuard (Core already has HubActivity and HubNavigation with
 *    the bounded renderer recovery and its Trust Ledger records; the guard's 127.0.0.1:8080 page was the model server's
 *    port, not Core's page), the receiver for the other apps (they read tlm.mem) and clearCache (Core's page is assets).
 */
object MemoryGovernor {
    private const val TAG = "MemoryGovernor"
    private const val NORMAL_INTERVAL_SEC = 30L
    private const val ELEVATED_INTERVAL_SEC = 5L
    private const val TRIM_TTL_MS = 60_000L
    private const val MAX_FAILED_SAMPLES = 3
    private const val HEALTHY_SAMPLES_FOR_TRIM_RESET = 2

    fun interface Listener { fun onMemoryState(state: State, previous: State, reason: String) }

    private val main = Handler(Looper.getMainLooper())
    private val running = AtomicBoolean(false)
    @Volatile private var ctx: Context? = null
    @Volatile private var exec: ScheduledExecutorService? = null
    @Volatile private var task: ScheduledFuture<*>? = null
    @Volatile private var intervalSec = NORMAL_INTERVAL_SEC
    @Volatile private var listener: Listener? = null
    @Volatile private var webRef: WeakReference<WebView>? = null
    @Volatile private var effective = State.NORMAL
    @Volatile private var systemState = State.NORMAL
    @Volatile private var processState = State.NORMAL
    @Volatile private var trimState = State.NORMAL
    @Volatile private var trimUntil = 0L
    @Volatile private var healthy = 0
    @Volatile private var failed = 0
    @Volatile private var valid = false
    @Volatile private var published = false
    @Volatile private var reason = "startup"
    @Volatile private var availPct = -1.0
    @Volatile private var availMb = -1L
    @Volatile private var totalMb = -1L
    @Volatile private var pssMb = -1L
    @Volatile private var source = "unavailable"
    /* 3.0.30 who held the memory: Android's per-process list (MemTop), read through Core's helper when the state leaves
       normal, at most once in TOP_EVERY_MS; kept for the record of a page Android ends and for the Flight recorder */
    private const val TOP_EVERY_MS = 120_000L
    @Volatile private var top: MemTop.Top? = null
    @Volatile private var topAt = 0L
    @Volatile private var topReading = false

    @JvmStatic
    @Synchronized
    fun init(context: Context) {
        ctx = context.applicationContext
        if (!running.compareAndSet(false, true)) return
        exec = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "meridian-memgov").apply { isDaemon = true } }
        schedule(NORMAL_INTERVAL_SEC, 0L)
    }

    @JvmStatic fun state(): State = effective

    /** Core's page: it gets the state now and on every change; null detaches it (the Activity is going away). */
    @JvmStatic
    fun attachWebView(web: WebView?) {
        webRef = web?.let { WeakReference(it) }
        if (web != null) notifyPage()
    }

    /** One listener (HubActivity), called on the main thread; it gets the current state at once. */
    @JvmStatic
    fun setListener(l: Listener?) {
        listener = l
        if (l != null) { val s = effective; val r = reason; main.post { try { l.onMemoryState(s, s, "sync:$r") } catch (t: Throwable) { Log.w(TAG, "listener sync failed", t) } } }
    }

    @JvmStatic
    fun onTrimMemory(level: Int) {
        val signal = MemRules.trimSignal(level)
        synchronized(this) {
            if (signal != null && (signal.ordinal >= trimState.ordinal || trimExpired())) {
                trimState = signal; trimUntil = SystemClock.elapsedRealtime() + TRIM_TTL_MS; healthy = 0
            }
        }
        evaluate("android trim $level")
        if (signal != null) exec?.execute { safeSample() }   /* a fresh reading right after Android's signal */
    }

    /**
     * 3.0.30 for the record of a page Android ended (Crash.pageGone): the state at that moment, which reading decided it
     * ("phone": the phone's free memory, "core": Core's own memory, "android": Android asked apps to free memory, "normal"),
     * the reason, the readings and the limits, so the Flight recorder can say why Core let its page go first.
     */
    /* off the main thread; skipped while one reading runs or when the last one is younger than TOP_EVERY_MS */
    private fun readTop() {
        val c = ctx ?: return
        val e = exec ?: return
        val now = System.currentTimeMillis()
        if (topReading || now - topAt < TOP_EVERY_MS) return
        topReading = true
        e.execute {
            try {
                val out = com.meridian.core.work.Elev.output(c, MemTop.CMD)
                val t = MemTop.parse(out, 8)
                if (t.procs.isNotEmpty()) { top = t; topAt = System.currentTimeMillis() }
                else Log.w(TAG, "who holds the memory: not read (" + (if (out == null) "Core's helper is not running" else "no list") + ")")
            } catch (t: Throwable) { Log.w(TAG, "who holds the memory: not read", t) }
            finally { topReading = false }
        }
    }

    @JvmStatic
    fun forRecord(): JSONObject = synchronized(this) {
        val by = when {
            effective == State.NORMAL -> "normal"
            trimState == effective -> "android"
            systemState == effective -> "phone"
            else -> "core"
        }
        snapshot(reason).put("by", by)
            .put("lowPct", MemRules.LOW_THRESHOLD).put("criticalPct", MemRules.CRITICAL_THRESHOLD)
            .put("coreLowMB", MemRules.APP_PSS_LOW_MB).put("coreCriticalMB", MemRules.APP_PSS_CRITICAL_MB)
            .also { o ->
                val t = top
                if (t != null && t.procs.isNotEmpty()) {
                    val a = org.json.JSONArray()
                    for (p in t.procs) a.put(JSONObject().put("name", p.name).put("mb", p.mb))
                    o.put("top", a).put("topKind", t.kind).put("topAt", topAt)
                }
            }
    }

    /** What the Flight recorder and the renderer record show: "NORMAL, 2310 of 11400 MB free (20.3%), Core 212 MB". */
    @JvmStatic
    fun describe(): String = effective.name + (if (valid) ", $availMb of $totalMb MB free (" + String.format(java.util.Locale.US, "%.1f", availPct) + "%), Core $pssMb MB" else ", readings not valid")

    @Synchronized
    private fun schedule(periodSec: Long, delaySec: Long) {
        val e = exec ?: return
        if (!running.get()) return
        task?.cancel(false)
        intervalSec = periodSec
        task = e.scheduleWithFixedDelay({ safeSample() }, delaySec, periodSec, TimeUnit.SECONDS)
    }

    private fun trimExpired() = trimUntil > 0L && SystemClock.elapsedRealtime() >= trimUntil

    private fun safeSample() {
        if (!running.get()) return
        try { sample() } catch (t: Throwable) { Log.w(TAG, "sample failed", t); sampleFailed() }
    }

    private fun sample() {
        val c = ctx ?: return
        val am = c.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (!readSystem(am)) { sampleFailed(); return }
        val pss = readPss(am)
        if (pss <= 0L) { sampleFailed(); return }
        synchronized(this) {
            pssMb = pss; failed = 0; valid = true
            systemState = MemRules.system(availPct, systemState)
            processState = MemRules.process(pss, processState)
            healthy = if (systemState == State.NORMAL && processState == State.NORMAL) healthy + 1 else 0
        }
        evaluate("memory sample")
        if (!published) publish("first reading")
        beat(true, "free " + String.format(java.util.Locale.US, "%.0f", availPct) + "%, Core $pss MB", null)
    }

    /** 3.0.32 the pulse: at most every 10 minutes while it is fine, at once when the readings fail; off the sampling thread */
    @Volatile private var lastBeat = 0L
    private fun beat(ok: Boolean, note: String, err: String?) {
        val c = ctx ?: return
        val now = System.currentTimeMillis()
        if (ok && now - lastBeat < 10 * 60_000L) return
        lastBeat = now
        Thread({ com.meridian.core.mind.Beat.mark(c, "core.memgov", ok, 0, note, err) }, "meridian-mem-beat").start()
    }

    private fun readSystem(am: ActivityManager?): Boolean {
        var total = -1L; var avail = -1L
        try {
            val f = File("/proc/meminfo")
            if (f.canRead()) f.bufferedReader().use { br ->
                while (true) {
                    val line = br.readLine() ?: break
                    if (line.startsWith("MemTotal:")) total = MemRules.parseKb(line)
                    else if (line.startsWith("MemAvailable:")) avail = MemRules.parseKb(line)
                    if (total > 0 && avail >= 0) break
                }
            }
        } catch (e: Exception) { Log.w(TAG, "/proc/meminfo not readable", e) }
        var p = MemRules.percent(avail, total)
        if (p >= 0) { reading(p, avail / 1024, total / 1024, "proc_meminfo"); return true }
        if (am != null) try {
            val mi = ActivityManager.MemoryInfo(); am.getMemoryInfo(mi)
            p = MemRules.percent(mi.availMem, mi.totalMem)
            if (p >= 0) { reading(p, mi.availMem shr 20, mi.totalMem shr 20, "activity_manager"); return true }
        } catch (e: Exception) { Log.w(TAG, "ActivityManager memory not readable", e) }
        return false
    }

    private fun reading(p: Double, a: Long, t: Long, s: String) { availPct = p; availMb = a; totalMb = t; source = s }

    private fun readPss(am: ActivityManager?): Long {
        try {
            val mi = Debug.MemoryInfo(); Debug.getMemoryInfo(mi)
            val pss = mi.totalPss.toLong()
            if (pss > 0L) return pss / 1024L
        } catch (e: Exception) { Log.w(TAG, "own PSS through Debug failed", e) }
        if (am == null) return -1L
        return try {
            @Suppress("DEPRECATION") val infos = am.getProcessMemoryInfo(intArrayOf(Process.myPid()))
            if (infos.isNotEmpty() && infos[0].totalPss > 0) infos[0].totalPss / 1024L else -1L
        } catch (e: Exception) { -1L }
    }

    private fun sampleFailed() {
        synchronized(this) {
            failed++; healthy = 0
            if (failed >= MAX_FAILED_SAMPLES) valid = false
        }
        evaluate("readings unavailable ($failed)")
        if (!valid) beat(false, "no readings", "Core cannot read the phone's memory ($failed readings in a row failed)")
    }

    private fun evaluate(why: String) {
        var changed = false; var prev = State.NORMAL; var now = State.NORMAL
        synchronized(this) {
            if (trimState != State.NORMAL && (trimExpired() || healthy >= HEALTHY_SAMPLES_FOR_TRIM_RESET)) { trimState = State.NORMAL; trimUntil = 0L; healthy = 0 }
            now = MemRules.worst(systemState, processState, trimState)
            reason = when {
                now == State.NORMAL -> why
                trimState == now -> "Android asked to trim ($why)"
                systemState == now -> "phone memory low (${String.format(java.util.Locale.US, "%.1f", availPct)}% free)"
                else -> "Core uses $pssMb MB"
            }
            if (now != effective) { prev = effective; effective = now; changed = true }
        }
        if (!changed) return
        Log.i(TAG, "memory $prev -> $now: $reason")
        if (now != State.NORMAL) readTop()
        publish(reason)
        notifyPage()
        val l = listener
        val to = now; val from = prev; val r = reason
        if (l != null) main.post { if (listener === l) try { l.onMemoryState(to, from, r) } catch (t: Throwable) { Log.w(TAG, "listener failed", t) } }
        val every = if (to == State.NORMAL) NORMAL_INTERVAL_SEC else ELEVATED_INTERVAL_SEC
        if (every != intervalSec) schedule(every, every)
    }

    private fun snapshot(why: String): JSONObject = JSONObject()
        .put("state", effective.name).put("at", System.currentTimeMillis())
        .put("availPct", if (valid) Math.round(availPct * 10.0) / 10.0 else -1.0)
        .put("availMB", if (valid) availMb else -1L).put("totalMB", if (valid) totalMb else -1L)
        .put("pssMB", if (valid) pssMb else -1L).put("valid", valid)
        .put("source", if (valid) source else "unavailable").put("reason", why.take(120))

    /* off the main thread: the port write is a SQLite write */
    private fun publish(why: String) {
        val c = ctx ?: return
        val json = snapshot(why).toString()
        val run = Runnable {
            try {
                val r = com.meridian.core.data.FamilyDataProvider.publish(c, "tlm.mem", json)
                if (r != null && r.getString("err") != null) Log.w(TAG, "tlm.mem refused: " + r.getString("err")) else published = true
            } catch (t: Throwable) { Log.w(TAG, "tlm.mem not published", t) }
        }
        val e = exec
        if (e != null && Looper.myLooper() == Looper.getMainLooper()) e.execute(run) else run.run()
    }

    private fun notifyPage() {
        val s = snapshot(reason)
        val js = "window.MeridianMem&&window.MeridianMem(" + JSONObject.quote(effective.name) + "," + s.toString() + ")"
        main.post {
            val w = webRef?.get() ?: return@post
            try { w.evaluateJavascript(js, null) } catch (e: Exception) { Log.w(TAG, "page not told", e) }
        }
    }
}
