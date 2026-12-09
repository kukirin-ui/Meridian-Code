// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mem/MemRules.kt, whole file (lines 1-118)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.mem

/**
 * 3.0.16 Memory Governor rules, without Android in them, so the JVM tests check them (MemRulesTest).
 *
 * From the owner's Meridian Core Runtime v3.2.2 (MemoryGovernor): the thresholds, the hysteresis between NORMAL, LOW and
 * CRITICAL, the trim-signal mapping, the /proc/meminfo parser and the percent check. Changed for Core:
 *  - the state goes to the family on the tlm.mem port (Core's port rules), not as a broadcast with a new permission;
 *  - the renderer priority of Core's page follows the state (rendererPolicy), so in NORMAL Android treats the page as
 *    important as Core itself and does not end it first when Core is in the background.
 */
object MemRules {
    enum class State { NORMAL, LOW, CRITICAL }

    /* the phone: share of memory available (MemAvailable / MemTotal) */
    const val LOW_THRESHOLD = 15.0
    const val LOW_RECOVERY = 18.0
    const val CRITICAL_THRESHOLD = 8.0
    const val CRITICAL_RECOVERY = 10.0

    /* Core's own process (PSS, the Java side; the page's renderer is its own process and not counted here) */
    const val APP_PSS_LOW_MB = 380L
    const val APP_PSS_LOW_RECOVERY_MB = 320L
    const val APP_PSS_CRITICAL_MB = 550L
    const val APP_PSS_CRITICAL_RECOVERY_MB = 480L

    /* ComponentCallbacks2 levels, as numbers (the same values Android uses) */
    const val TRIM_RUNNING_LOW = 10
    const val TRIM_RUNNING_CRITICAL = 15
    const val TRIM_MODERATE = 60
    const val TRIM_COMPLETE = 80

    /* WebView renderer priorities (WebView.RENDERER_PRIORITY_*) */
    const val RENDERER_BOUND = 1
    const val RENDERER_IMPORTANT = 2

    @JvmStatic
    fun system(percent: Double, previous: State): State = when (previous) {
        State.NORMAL -> when {
            percent < CRITICAL_THRESHOLD -> State.CRITICAL
            percent < LOW_THRESHOLD -> State.LOW
            else -> State.NORMAL
        }
        State.LOW -> when {
            percent < CRITICAL_THRESHOLD -> State.CRITICAL
            percent >= LOW_RECOVERY -> State.NORMAL
            else -> State.LOW
        }
        State.CRITICAL -> when {
            percent >= LOW_RECOVERY -> State.NORMAL
            percent >= CRITICAL_RECOVERY -> State.LOW
            else -> State.CRITICAL
        }
    }

    @JvmStatic
    fun process(pssMb: Long, previous: State): State = when (previous) {
        State.NORMAL -> when {
            pssMb >= APP_PSS_CRITICAL_MB -> State.CRITICAL
            pssMb >= APP_PSS_LOW_MB -> State.LOW
            else -> State.NORMAL
        }
        State.LOW -> when {
            pssMb >= APP_PSS_CRITICAL_MB -> State.CRITICAL
            pssMb <= APP_PSS_LOW_RECOVERY_MB -> State.NORMAL
            else -> State.LOW
        }
        State.CRITICAL -> when {
            pssMb <= APP_PSS_CRITICAL_RECOVERY_MB -> State.LOW
            else -> State.CRITICAL
        }
    }

    /** Android's trim level as a state, or null for levels that say nothing about pressure (UI hidden, background). */
    @JvmStatic
    fun trimSignal(level: Int): State? = when (level) {
        TRIM_RUNNING_CRITICAL, TRIM_COMPLETE -> State.CRITICAL
        TRIM_RUNNING_LOW, TRIM_MODERATE -> State.LOW
        else -> null
    }

    @JvmStatic
    fun worst(a: State, b: State, c: State): State = maxOf(a, b, c)

    /** The kB number of a /proc/meminfo line ("MemAvailable:   123456 kB"); -1 when the line is malformed or negative. */
    @JvmStatic
    fun parseKb(line: String): Long =
        line.substringAfter(':', "").trim().split(Regex("\\s+")).firstOrNull()?.toLongOrNull()?.takeIf { it >= 0L } ?: -1L

    /** available / total as a percent in 0..100, or -1 when the numbers cannot be right. */
    @JvmStatic
    fun percent(available: Long, total: Long): Double {
        if (total <= 0L || available < 0L || available > total) return -1.0
        val p = available.toDouble() / total.toDouble() * 100.0
        return if (p.isFinite() && p in 0.0..100.0) p else -1.0
    }

    /**
     * Core's page renderer for a state: {priority, waivedWhenNotVisible (1 or 0)}.
     * 3.0.30, the owner's rule: Meridian is protected, never offered first. At every state the page is important and not
     * waived, so it lives as long as Core does; under pressure the pages drop what they can rebuild (pictures off screen,
     * idle drawings) instead. (Before, LOW waived the hidden page and CRITICAL bound it, which let Android end Core's page
     * first even with a quarter of the phone's memory free.)
     */
    @JvmStatic
    @Suppress("UNUSED_PARAMETER")
    fun rendererPolicy(state: State): IntArray = intArrayOf(RENDERER_IMPORTANT, 0)

    /** How long to wait before a fresh page after the renderer was ended: give Android a moment under pressure. */
    @JvmStatic
    fun recreateDelayMs(state: State): Long = when (state) {
        State.CRITICAL -> 3_000L
        State.LOW -> 1_000L
        State.NORMAL -> 0L
    }
}
