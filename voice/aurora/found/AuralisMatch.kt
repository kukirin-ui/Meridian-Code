// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisMatch.kt, whole file (lines 1-112)
package com.meridian.core.auralis

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/*
 * Auralis: how close one recording sounds to another (your word against Aurora saying a candidate): log-mel frames
 * (25 ms, every 10 ms, 40 bands), each recording normalised on its own (so loudness and the microphone do not count),
 * compared along the best time alignment (DTW), per step. Plus the gate a recording of a word must pass first.
 * Pure logic (tests/auralis): no Android.
 */
object AuralisMatch {
    /** 24 kHz (Kokoro) to 16 kHz: a short windowed-sinc low-pass, then every 3rd of 2 */
    fun to16k(x: FloatArray, rate: Int): FloatArray {
        if (rate == 16000) return x
        val ratio = 16000.0 / rate; val n = (x.size * ratio).toInt(); val out = FloatArray(n); val half = 8; val fc = min(1.0, ratio) * 0.9
        for (i in 0 until n) {
            val t = i / ratio; val c = t.toInt(); var s = 0.0; var ws = 0.0
            for (k in c - half..c + half) {
                if (k < 0 || k >= x.size) continue
                val d = t - k; val sinc = if (d == 0.0) fc else kotlin.math.sin(PI * fc * d) / (PI * d)
                val w = 0.5 + 0.5 * cos(PI * d / (half + 1)); s += x[k] * sinc * w; ws += sinc * w
            }
            out[i] = if (ws != 0.0) (s / ws).toFloat() else 0f
        }
        return out
    }

    private fun frameRms(x: FloatArray, f: Int) = FloatArray(max(0, (x.size - f) / f)) { i -> var s = 0.0; for (j in i * f until i * f + f) s += x[j] * x[j]; sqrt(s / f).toFloat() }

    /** the word alone: the frames above a fifth of the loudest, with a little air around (as the Termux engine did) */
    fun trim(x: FloatArray, rate: Int = 16000): FloatArray {
        val f = rate / 50; if (x.size < f * 3) return x
        val e = frameRms(x, f); val top = e.maxOrNull() ?: return x
        val on = e.indices.filter { e[it] > max(top * 0.2f, 1e-4f) }; if (on.isEmpty()) return x
        return x.copyOfRange(max(0, on.first() - 2) * f, min(x.size, (on.last() + 3) * f))
    }

    /** null when the recording of a word is good enough to learn from, else why not (plain words) */
    fun quality(x: FloatArray, rate: Int = 16000): String? {
        val f = rate / 50
        if (x.size < f * 5) return "nothing was recorded: say the word"
        if (x.count { kotlin.math.abs(it) > 0.985f } > x.size * 0.005) return "too loud, it distorted: hold the phone a little further away and say it again"
        val e = frameRms(x, f).sorted(); val floor = max(e[e.size / 10], 1e-5f); val top = e.last()
        if (top < floor * 4) return "too quiet against the room: say it closer to the phone, or a little louder"
        val speech = e.count { it > max(floor * 4, top * 0.2f) } * 0.02
        if (speech < 0.2) return "too short: say the word once, clearly"
        if (speech > 3.0) return "too long: say only the word"
        return null
    }

    private const val N = 512
    private val window = FloatArray(400) { (0.54 - 0.46 * cos(2 * PI * it / 399)).toFloat() }
    private val bank: Array<FloatArray> by lazy {
        fun mel(h: Double) = 2595 * log10(1 + h / 700)
        fun hz(m: Double) = 700 * (Math.pow(10.0, m / 2595) - 1)
        val pts = DoubleArray(42) { hz(mel(60.0) + it * (mel(7600.0) - mel(60.0)) / 41) }.map { minOf(N / 2 - 1, (it / 8000 * (N / 2)).toInt()) }
        Array(40) { b -> FloatArray(N / 2) { k -> val l = pts[b]; val c = pts[b + 1]; val r = pts[b + 2]
            when { k in l until c && c > l -> (k - l).toFloat() / (c - l); k in c..r && r > c -> (r - k).toFloat() / (r - c); else -> 0f } } }
    }

    /** log-mel frames of 16 kHz audio, each band normalised over the recording */
    fun logmel(x: FloatArray): Array<FloatArray> {
        val frames = max(0, (x.size - 400) / 160 + 1); val sp = Spectrum(N); val buf = FloatArray(N)
        val out = Array(frames) { FloatArray(40) }
        for (t in 0 until frames) {
            java.util.Arrays.fill(buf, 0f); for (j in 0 until 400) buf[j] = x[t * 160 + j] * window[j]
            val p = sp.analyze(buf, 0, windowed = false).mags
            for (b in 0 until 40) { var s = 0.0; val w = bank[b]; for (k in w.indices) if (w[k] > 0f) s += w[k] * p[k] * p[k]; out[t][b] = ln(s + 1e-10).toFloat() }
        }
        val mode = System.getProperty("auralis.norm") ?: NORM
        for (b in 0 until 40) {
            var m = 0.0; for (t in 0 until frames) m += out[t][b]; m /= max(1, frames)
            var v = 0.0; for (t in 0 until frames) v += (out[t][b] - m) * (out[t][b] - m); val sd = if (mode == "cmvn") sqrt(v / max(1, frames)) + 1e-5 else 1.0
            for (t in 0 until frames) out[t][b] = ((out[t][b] - m) / sd).toFloat()
        }
        return if ((System.getProperty("auralis.delta") ?: DELTA) == "1") withDeltas(out) else out
    }
    var NORM = "cmvn"; var DELTA = "0"; var DIST = "euc"
    /** each frame with how it changes (sounds are moves, not only states) */
    private fun withDeltas(x: Array<FloatArray>): Array<FloatArray> = Array(x.size) { t ->
        val a = x[max(0, t - 1)]; val c = x[min(x.size - 1, t + 1)]; FloatArray(80) { k -> if (k < 40) x[t][k] else (c[k - 40] - a[k - 40]) / 2f }
    }

    /** the cost of the best alignment, per step (lower is closer) */
    fun dtw(a: Array<FloatArray>, b: Array<FloatArray>): Float {
        if (a.isEmpty() || b.isEmpty()) return Float.MAX_VALUE
        val cosine = (System.getProperty("auralis.dist") ?: DIST) == "cos"
        val inf = Float.MAX_VALUE / 4; var prev = FloatArray(b.size + 1) { inf }; prev[0] = 0f
        val steps = Array(2) { IntArray(b.size + 1) }; var ps = steps[0]; var cs = steps[1]
        for (i in 1..a.size) {
            val cur = FloatArray(b.size + 1) { inf }
            for (j in 1..b.size) {
                var d = 0f; val x = a[i - 1]; val y = b[j - 1]
                if (cosine) { var xy = 0f; var xx = 0f; var yy = 0f; for (k in x.indices) { xy += x[k] * y[k]; xx += x[k] * x[k]; yy += y[k] * y[k] }; d = 1f - xy / (sqrt(xx * yy) + 1e-6f) }
                else { for (k in x.indices) { val e = x[k] - y[k]; d += e * e }; d = sqrt(d) }
                var best = prev[j - 1]; var s = ps[j - 1]
                if (prev[j] < best) { best = prev[j]; s = ps[j] }
                if (cur[j - 1] < best) { best = cur[j - 1]; s = cs[j - 1] }
                cur[j] = best + d; cs[j] = s + 1
            }
            prev = cur; val t = ps; ps = cs; cs = t
        }
        return prev[b.size] / max(1, ps[b.size])
    }
}
