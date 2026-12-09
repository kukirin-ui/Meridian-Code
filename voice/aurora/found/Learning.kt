// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/Learning.kt, whole file (lines 1-222)
package com.meridian.core.auralis

import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min

/*
 * Auralis: learning how you speak, in layers, never from one sample.
 *   turn      one stretch of speech: measured, then accepted, held or rejected by the quality gate (with reasons)
 *   session   the accepted turns of one sitting, summarised robustly (medians, not averages)
 *   adaptive  what the last sessions agree on, with a confidence per feature
 *   identity  promoted from adaptive only after several sessions that agree; changed only by promotion, with a revision
 *             you can go back to
 * Learning is used for one thing: taking turns well with you (how long your pauses inside a sentence are, so she does not
 * cut you off; how loud you speak above the room, so she hears you start). Those are proposals: they apply when you
 * approve them. Every change is written in the ledger. Measurements only: no claims about who you are or how you feel.
 */

enum class Decision { ACCEPT, HOLD, REJECT }

/** the measurements of one turn */
data class TurnSummary(
    val atMs: Long, val ms: Int, val voicedRatio: Float, val pitchSt: Float?, val pitchRangeSt: Float?, val levelDb: Float,
    val snrDb: Float, val clipped: Float, val syllablesPerS: Float?, val centroidHz: Float?, val pausesMs: List<Int>,
    val decision: Decision, val reasons: List<String>
)

fun quantile(xs: List<Float>, q: Float): Float? {
    if (xs.isEmpty()) return null
    val s = xs.sorted(); val p = q * (s.size - 1); val lo = p.toInt(); val hi = min(lo + 1, s.size - 1)
    return s[lo] + (s[hi] - s[lo]) * (p - lo)
}
fun median(xs: List<Float>): Float? = quantile(xs, 0.5f)
fun mad(xs: List<Float>): Float? { val m = median(xs) ?: return null; return median(xs.map { abs(it - m) }) }
private fun db(x: Float): Float = (20 * log10(max(x, 1e-6f).toDouble())).toFloat()

object TurnMeasure {
    /** what one turn says about how you speak; the gate decides whether it counts */
    fun summarise(t: SpeechGate.Turn, floor: Float, echo: Boolean = false, routeChanged: Boolean = false): TurnSummary {
        val fr = t.frames
        val voiced = fr.filter { it.pitchHz != null && it.pitchConf > 0.5f }
        val vr = if (fr.isEmpty()) 0f else voiced.size.toFloat() / fr.size
        val st = voiced.map { semitones(it.pitchHz!!) }
        val p10 = quantile(st, 0.1f); val p90 = quantile(st, 0.9f)
        val speech = fr.filter { it.rms > floor * 2 }
        val level = median(speech.map { db(it.rms) }) ?: db(0f)
        val snr = level - db(floor)
        val clip = if (fr.isEmpty()) 0f else fr.count { it.clipped > 0.002f }.toFloat() / fr.size
        /* syllables: peaks in the loudness of voiced stretches, at least 100 ms apart */
        var peaks = 0; var last = -10_000L
        for (i in 1 until fr.size - 1) {
            val a = fr[i - 1].rms; val b = fr[i].rms; val c = fr[i + 1].rms
            if (b > a && b >= c && b > floor * 4 && fr[i].pitchHz != null && fr[i].atMs - last >= 100) { peaks++; last = fr[i].atMs }
        }
        val voicedS = voiced.size * 0.02f
        val rate = if (voicedS > 0.4f) peaks / (t.ms / 1000f) else null
        val reasons = ArrayList<String>()
        if (t.ms < 600) reasons += "TOO_SHORT"
        if (snr < 12f) reasons += "LOW_SNR"
        if (clip > 0.01f) reasons += "CLIPPED"
        if (vr < 0.15f) reasons += "LOW_VOICED_RATIO"
        if (p10 != null && p90 != null && p90 - p10 > 14f) reasons += "PITCH_UNSTABLE"
        if (echo) reasons += "ECHO_CONTAMINATED"
        if (routeChanged) reasons += "ROUTE_CHANGED"
        val decision = when {
            "CLIPPED" in reasons || "ECHO_CONTAMINATED" in reasons || "ROUTE_CHANGED" in reasons -> Decision.REJECT   /* the sound itself is wrong */
            reasons.isNotEmpty() -> Decision.HOLD
            else -> Decision.ACCEPT
        }
        return TurnSummary(t.startMs, t.ms, vr, median(st), if (p10 != null && p90 != null) p90 - p10 else null, level, snr, clip, rate,
            median(fr.mapNotNull { it.centroidHz }), t.pausesMs, decision, reasons)
    }
}

/** the features learning keeps; each has a unit and is compared in that unit */
enum class Feature(val unit: String) { PITCH_ST("semitones from 100 Hz"), PITCH_RANGE_ST("semitones"), LEVEL_DB("dBFS"), SNR_DB("dB"),
    RATE("syllables per second"), PAUSE_P85_MS("ms"), CENTROID_HZ("Hz") }

data class FeatureStat(val median: Float, val mad: Float, val n: Int, val confidence: Float)

data class SessionSummary(val atMs: Long, val turns: Int, val voicedMin: Float, val features: Map<Feature, FeatureStat>)

data class LedgerEvent(val atMs: Long, val type: String, val detail: String, val revision: Int)

data class Proposal(val key: String, val value: Int, val why: String)

/** a snapshot of what Auralis knows; a revision is one of these, kept so you can go back */
data class Profile(
    val revision: Int = 0,
    val identity: Map<Feature, FeatureStat> = emptyMap(),
    val sessions: List<SessionSummary> = emptyList(),
    val applied: Map<String, Int> = emptyMap()      // endSilenceMs, riseDb: approved by you
)

class Learner(
    private val minTurns: Int = 4,
    private val minSessions: Int = 3,
    private val minVoicedMin: Float = 1.5f,
    private val minAgreement: Float = 0.6f,
    private val keepSessions: Int = 20
) {
    private val turns = ArrayList<TurnSummary>()
    var profile = Profile(); private set
    val history = ArrayList<Profile>()          // earlier revisions, for rollback
    val ledger = ArrayList<LedgerEvent>()

    fun restore(p: Profile, h: List<Profile>, l: List<LedgerEvent>) { profile = p; history.clear(); history.addAll(h); ledger.clear(); ledger.addAll(l) }
    private fun log(at: Long, type: String, detail: String) { ledger.add(LedgerEvent(at, type, detail, profile.revision)); if (ledger.size > 500) ledger.subList(0, ledger.size - 500).clear() }

    fun observe(t: TurnSummary): Decision {
        val what = "%.1f s, voiced %d%%, %.0f dB above the room".format(t.ms / 1000f, (t.voicedRatio * 100).toInt(), t.snrDb)
        when (t.decision) {
            Decision.ACCEPT -> { turns.add(t); log(t.atMs, "SAMPLE_ACCEPTED", what) }
            Decision.HOLD -> log(t.atMs, "SAMPLE_HELD", what + "; " + t.reasons.joinToString(", "))
            Decision.REJECT -> log(t.atMs, "SAMPLE_REJECTED", what + "; " + t.reasons.joinToString(", "))
        }
        return t.decision
    }

    val pendingTurns: Int get() = turns.size

    private fun stat(xs: List<Float>, scale: Float): FeatureStat? {
        if (xs.isEmpty()) return null
        val m = median(xs)!!; val d = mad(xs)!!
        val conf = (min(1f, xs.size / 12f) * (1f / (1f + d / scale))).coerceIn(0f, 1f)
        return FeatureStat(m, d, xs.size, conf)
    }

    /** the sitting is over: summarise it; promote to identity only when enough sessions agree */
    fun finishSession(atMs: Long): SessionSummary? {
        if (turns.size < minTurns) { log(atMs, "SESSION_FINISHED", "${turns.size} usable turns: too few to learn from"); turns.clear(); return null }
        val f = HashMap<Feature, FeatureStat>()
        stat(turns.mapNotNull { it.pitchSt }, 2f)?.let { f[Feature.PITCH_ST] = it }
        stat(turns.mapNotNull { it.pitchRangeSt }, 3f)?.let { f[Feature.PITCH_RANGE_ST] = it }
        stat(turns.map { it.levelDb }, 4f)?.let { f[Feature.LEVEL_DB] = it }
        stat(turns.map { it.snrDb }, 6f)?.let { f[Feature.SNR_DB] = it }
        stat(turns.mapNotNull { it.syllablesPerS }, 1f)?.let { f[Feature.RATE] = it }
        val pauses = turns.flatMap { it.pausesMs }.map { it.toFloat() }
        quantile(pauses, 0.85f)?.let { f[Feature.PAUSE_P85_MS] = FeatureStat(it, mad(pauses) ?: 0f, pauses.size, min(1f, pauses.size / 10f)) }
        stat(turns.mapNotNull { it.centroidHz }, 300f)?.let { f[Feature.CENTROID_HZ] = it }
        val s = SessionSummary(atMs, turns.size, turns.sumOf { it.ms * it.voicedRatio.toDouble() }.toFloat() / 60000f, f)
        turns.clear()
        val sessions = (profile.sessions + s).takeLast(keepSessions)
        profile = profile.copy(sessions = sessions)
        log(atMs, "SESSION_FINISHED", "${s.turns} turns, %.1f voiced minutes".format(s.voicedMin))
        drift(s, atMs)
        promote(atMs)
        return s
    }

    /** how much the sessions agree on a feature: the share within two spreads of their median */
    private fun agreement(k: Feature, ss: List<SessionSummary>): Float {
        val xs = ss.mapNotNull { it.features[k]?.median }; if (xs.size < 2) return 0f
        val m = median(xs)!!; val spread = max(mad(xs)!!, scaleOf(k) * 0.25f)
        return xs.count { abs(it - m) <= 2 * spread }.toFloat() / xs.size
    }
    private fun scaleOf(k: Feature): Float = when (k) { Feature.PITCH_ST -> 2f; Feature.PITCH_RANGE_ST -> 3f; Feature.LEVEL_DB -> 4f; Feature.SNR_DB -> 6f
        Feature.RATE -> 1f; Feature.PAUSE_P85_MS -> 120f; Feature.CENTROID_HZ -> 300f }

    private fun promote(atMs: Long) {
        val ss = profile.sessions.takeLast(8)
        val voiced = ss.sumOf { it.voicedMin.toDouble() }.toFloat()
        val why = ArrayList<String>()
        if (ss.size < minSessions) why += "${ss.size} of $minSessions sessions"
        if (voiced < minVoicedMin) why += "%.1f of %.1f voiced minutes".format(voiced, minVoicedMin)
        val keys = Feature.values().filter { k -> ss.count { it.features.containsKey(k) } >= minSessions && agreement(k, ss) >= minAgreement }
        if (keys.isEmpty() && why.isEmpty()) why += "the sessions do not agree yet"
        if (why.isNotEmpty()) { log(atMs, "PROMOTION_CANDIDATE", "not yet: " + why.joinToString(", ")); return }
        val id = HashMap(profile.identity)
        keys.forEach { k ->
            val xs = ss.mapNotNull { it.features[k]?.median }
            id[k] = FeatureStat(median(xs)!!, mad(xs)!!, xs.size, (agreement(k, ss) * min(1f, xs.size / 6f)).coerceIn(0f, 1f))
        }
        history.add(profile); if (history.size > 30) history.removeAt(0)
        profile = profile.copy(revision = profile.revision + 1, identity = id)
        log(atMs, "IDENTITY_PROMOTED", "revision ${profile.revision}: " + keys.joinToString(", ") { it.name.lowercase() })
    }

    /** a session far from identity is noted, never written over it */
    private fun drift(s: SessionSummary, atMs: Long) {
        val off = profile.identity.filter { (k, v) -> s.features[k]?.let { abs(it.median - v.median) > 3 * max(v.mad, scaleOf(k) * 0.5f) } == true }.keys
        if (off.isNotEmpty()) log(atMs, "DRIFT_DETECTED", off.joinToString(", ") { it.name.lowercase() } + " differ from what was learned (a new room, a cold, another microphone?)")
    }

    /** what learning suggests for taking turns with you; nothing applies until you approve it */
    fun proposals(): List<Proposal> {
        val out = ArrayList<Proposal>()
        profile.identity[Feature.PAUSE_P85_MS]?.let { p ->
            if (p.confidence >= 0.5f) {
                val v = (p.median + 250).toInt().coerceIn(450, 1400) / 10 * 10
                if (profile.applied["endSilenceMs"] != v) out += Proposal("endSilenceMs", v, "Your pauses inside a sentence are up to about ${p.median.toInt()} ms: she waits ${v} ms before she answers, so she does not cut you off")
            }
        }
        profile.identity[Feature.SNR_DB]?.let { s ->
            if (s.confidence >= 0.5f) {
                val v = (s.median * 0.5f).toInt().coerceIn(6, 18)
                if (profile.applied["riseDb"] != v) out += Proposal("riseDb", v, "You speak about ${s.median.toInt()} dB above your room: she hears you start at ${v} dB")
            }
        }
        return out
    }

    fun approve(key: String, value: Int, atMs: Long) {
        history.add(profile); if (history.size > 30) history.removeAt(0)
        profile = profile.copy(revision = profile.revision + 1, applied = profile.applied + (key to value))
        log(atMs, "PARAMETER_APPLIED", "$key = $value (approved)")
    }

    fun rollback(toRevision: Int, atMs: Long): Boolean {
        val i = history.indexOfLast { it.revision == toRevision }
        if (i < 0) return false
        val from = profile.revision
        profile = history[i].copy(revision = from + 1)
        while (history.size > i) history.removeAt(history.size - 1)
        log(atMs, "ROLLBACK", "back to what revision $toRevision knew (now revision ${profile.revision})")
        return true
    }

    fun reset(atMs: Long) { history.clear(); turns.clear(); profile = Profile(revision = profile.revision + 1); log(atMs, "RESET", "everything learned was removed") }
}
