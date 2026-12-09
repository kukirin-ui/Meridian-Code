// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/Dsp.kt, whole file (lines 1-178)
package com.meridian.core.auralis

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * Auralis (3.0.00): Meridian's ears, in Core. The perception layer: what one short frame of sound measures.
 * Pure Kotlin, no Android: it runs in the capture lane on the phone and in the tests here.
 * Measurements only. Nothing here is a claim about who speaks, how they feel or what they mean.
 */

/** one frame's measurements (20 ms at 16 kHz). pitchHz is null where the frame is not voiced */
data class Frame(
    val atMs: Long,
    val rms: Float,
    val peak: Float,
    val clipped: Float,          // share of samples at the limit
    val zcr: Float,
    val pitchHz: Float?,
    val pitchConf: Float,
    val centroidHz: Float?,
    val flatness: Float?
)

/** YIN (de Cheveigné and Kawahara, 2002), for speech: 65 to 450 Hz. Allocates once per estimator, not per frame */
class Yin(private val rate: Int, private val window: Int, private val fmin: Float = 65f, private val fmax: Float = 450f, private val threshold: Float = 0.15f) {
    private val tauMin = max(2, (rate / fmax).toInt())
    private val tauMax = (rate / fmin).toInt()
    private val d = DoubleArray(tauMax + 2)
    private val cm = DoubleArray(tauMax + 2)

    /** x holds at least window + tauMax samples; returns (Hz, confidence) or (null, 0) */
    fun estimate(x: FloatArray, from: Int = 0): Pair<Float?, Float> {
        if (x.size - from < window + tauMax) return null to 0f
        for (tau in 1..tauMax) {
            var s = 0.0
            for (i in 0 until window) { val v = x[from + i] - x[from + i + tau]; s += v * v }
            d[tau] = s
        }
        cm[0] = 1.0
        var run = 0.0
        for (tau in 1..tauMax) { run += d[tau]; cm[tau] = if (run > 1e-12) d[tau] * tau / run else 1.0 }
        var tau = tauMin
        while (tau <= tauMax && cm[tau] >= threshold) tau++
        if (tau > tauMax) {
            /* no dip below the threshold: the deepest one, if it is still clearly periodic (YIN's own fallback) */
            tau = tauMin
            for (t2 in tauMin..tauMax) if (cm[t2] < cm[tau]) tau = t2
            if (cm[tau] >= 0.35) return null to 0f
        } else while (tau + 1 <= tauMax && cm[tau + 1] < cm[tau]) tau++
        var t = tau.toDouble()
        if (tau in 2 until tauMax) {
            val a = cm[tau - 1]; val b = cm[tau]; val c = cm[tau + 1]; val den = a - 2 * b + c
            if (abs(den) > 1e-9) t = tau + 0.5 * (a - c) / den
        }
        val hz = (rate / t).toFloat()
        return if (hz in fmin..fmax) hz to (1f - cm[tau].toFloat()).coerceIn(0f, 1f) else null to 0f
    }

    val needs: Int get() = window + tauMax
}

/** radix-2 FFT magnitudes with a Hann window; one instance per size, reused */
class Spectrum(private val n: Int) {
    init { require(n > 0 && n and (n - 1) == 0) { "n must be a power of two" } }
    private val re = DoubleArray(n); private val im = DoubleArray(n)
    private val hann = DoubleArray(n) { 0.5 - 0.5 * cos(2 * PI * it / (n - 1)) }
    val mags = DoubleArray(n / 2)

    /** windowed: false when the caller already windowed the samples (Auralis's log-mel) */
    fun analyze(x: FloatArray, from: Int = 0, windowed: Boolean = true): Spectrum {
        for (i in 0 until n) { re[i] = (if (from + i < x.size) x[from + i] else 0f) * (if (windowed) hann[i] else 1.0); im[i] = 0.0 }
        var j = 0
        for (i in 1 until n) { var bit = n shr 1; while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }; j = j xor bit
            if (i < j) { val t = re[i]; re[i] = re[j]; re[j] = t } }
        var len = 2
        while (len <= n) {
            val ang = -2 * PI / len; val wr = cos(ang); val wi = sin(ang)
            var i = 0
            while (i < n) {
                var cr = 1.0; var ci = 0.0
                for (k in 0 until len / 2) {
                    val ur = re[i + k]; val ui = im[i + k]
                    val vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
                    val vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
                    re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi
                    val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
                }
                i += len
            }
            len = len shl 1
        }
        for (k in 0 until n / 2) mags[k] = sqrt(re[k] * re[k] + im[k] * im[k])
        return this
    }

    fun centroid(rate: Int): Float? {
        var tot = 0.0; var w = 0.0
        for (k in 1 until n / 2) { tot += mags[k]; w += mags[k] * k * rate.toDouble() / n }
        return if (tot > 1e-9) (w / tot).toFloat() else null
    }

    /** spectral flatness (geometric over arithmetic mean): near 1 for noise, near 0 for a voice's harmonics */
    fun flatness(): Float? {
        var lg = 0.0; var ar = 0.0; var c = 0
        for (k in 1 until n / 2) { val p = mags[k] * mags[k] + 1e-12; lg += ln(p); ar += p; c++ }
        if (c == 0 || ar <= 0) return null
        return (kotlin.math.exp(lg / c) / (ar / c)).toFloat().coerceIn(0f, 1f)
    }
}

/**
 * The analyzer: cheap measurements on every frame, the pitch every second frame, the spectrum every fourth.
 * It keeps the last samples so the pitch can look back over its whole window.
 */
class Analyzer(val rate: Int = 16000, val frame: Int = 320) {
    private val yin = Yin(rate, window = 480)
    private val spec = Spectrum(512)
    private val hist = FloatArray(max(yin.needs, 512) + frame)
    private var filled = 0
    private var n = 0L
    private var lastPitch: Float? = null; private var lastConf = 0f
    private var lastCentroid: Float? = null; private var lastFlat: Float? = null

    fun analyze(x: FloatArray, atMs: Long): Frame {
        var sum = 0.0; var peak = 0f; var cross = 0; var clip = 0
        for (i in x.indices) {
            val v = x[i]; val a = abs(v)
            sum += v * v; if (a > peak) peak = a; if (a >= 0.985f) clip++
            if (i > 0 && (x[i - 1] >= 0f) != (v >= 0f)) cross++
        }
        val rms = sqrt(sum / x.size).toFloat()
        /* history, newest at the end */
        System.arraycopy(hist, x.size, hist, 0, hist.size - x.size)
        System.arraycopy(x, 0, hist, hist.size - x.size, x.size)
        filled = min(hist.size, filled + x.size)
        if (n % 2L == 0L) {
            val r = if (filled >= yin.needs && rms > 0.004f) yin.estimate(hist, hist.size - yin.needs) else null to 0f
            lastPitch = r.first; lastConf = r.second
        }
        if (n % 4L == 0L && filled >= 512) { spec.analyze(hist, hist.size - 512); lastCentroid = spec.centroid(rate); lastFlat = spec.flatness() }
        n++
        return Frame(atMs, rms, peak, clip.toFloat() / x.size, if (x.size > 1) cross.toFloat() / (x.size - 1) else 0f, lastPitch, lastConf, lastCentroid, lastFlat)
    }
}

/** semitones relative to 100 Hz: pitch compared on the scale the ear uses, not in raw Hz */
fun semitones(hz: Float): Float = (12.0 * ln(hz / 100.0) / ln(2.0)).toFloat()

/**
 * 3.0.10: the microphone brought to a speaking level. Android's call-quality capture (echo canceller and noise
 * suppressor) can hand Core speech at -50 dB and quieter on some phones, under the speech gate's floor: nothing was
 * heard, the wake word and the recognizer got almost silence. The gain follows the loudest recent sound: down at once
 * when something is loud (no clipping on a shout), back up slowly (about 1 dB a second) while it is quiet, never more
 * than maxGain (+20 dB) and never below 1 (a loud phone is not turned down). Speech then reaches about target.
 */
class InputGain(private val target: Float = 0.08f, private val maxGain: Float = 10f) {
    var gain = 1f; private set
    private var peak = 0.02f
    /** multiplies the frame in place; returns the frame's rms before the gain */
    fun apply(x: FloatArray): Float {
        var e = 0.0; for (v in x) e += (v * v).toDouble()
        val rms = Math.sqrt(e / x.size).toFloat()
        peak = if (rms > peak) rms else max(peak * 0.9985f, 0.0005f)
        val want = min(maxGain, max(1f, target / peak))
        gain = if (want < gain) want else gain + (want - gain) * 0.006f
        for (i in x.indices) x[i] = max(-1f, min(1f, x[i] * gain))
        return rms
    }
}

