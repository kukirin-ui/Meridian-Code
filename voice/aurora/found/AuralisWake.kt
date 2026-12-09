// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisWake.kt, whole file (lines 1-94)
package com.meridian.core.auralis

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.util.Log
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.io.File
import java.util.concurrent.Executors

/*
 * Auralis D: the wake word, "Aurora" (sherpa-onnx's keyword spotter, on the phone). It only marks which of your sentences
 * are said to her: Auralis's ears hear every sentence while listening is on, but only these become commands:
 *   - a sentence with "Aurora" in it ("Aurora, open gaming", "open gaming, Aurora");
 *   - the first sentence within 8 s after you said "Aurora" alone (she answers the wake with a short tone);
 *   - a sentence said with push to talk; and one the recognizer heard begin with "Aurora" (should the spotter miss it).
 * Everything else (people talking, the TV) is never run. Off: only push to talk and "Aurora ..." sentences.
 * Measured off the phone on Kokoro speech (not yet on a real voice): the spotter found 6 of 8 wake words and none of 8
 * look-alikes (aura, Europe, or a, rower ...); in 4.3 minutes of other speech it woke once by mistake ("Laura and Dora"),
 * twice at "high". That mistake is not acted on: the recognizer's text must hold a word close to "aurora" too (below).
 */
class AuralisWake(private val ctx: Context) {
    private val lane = Executors.newSingleThreadExecutor { Thread(it, "auralis-wake") }
    @Volatile private var kws: KeywordSpotter? = null
    private var stream: OnlineStream? = null
    @Volatile var status = "off"; private set
    /** capture-lane time (ms) of the last wake word heard; -1 none */
    @Volatile var lastAt = -1L; private set
    private var tone: ToneGenerator? = null
    private val onFrame: (FloatArray, Frame, Boolean) -> Unit = { x, f, _ -> if (kws != null && on(ctx)) { val c = x.copyOf(); val at = f.atMs; lane.execute { frame(c, at) } } }

    companion object {
        private fun prefs(c: Context) = c.getSharedPreferences("auralis", Context.MODE_PRIVATE)
        fun on(c: Context) = prefs(c).getBoolean("wake", true)
        fun high(c: Context) = prefs(c).getBoolean("wakeHigh", false)
        fun set(c: Context, on: Boolean?, high: Boolean?) {
            prefs(c).edit().apply { if (on != null) putBoolean("wake", on); if (high != null) putBoolean("wakeHigh", high) }.apply()
            AuralisService.self?.wake?.let { it.unload(); it.load() }
        }
        fun addressed(wakeAt: Long, startMs: Long, endMs: Long, aloneEnd: Long, text: String, ptt: Boolean) = AuralisAddress.addressed(wakeAt, startMs, endMs, aloneEnd, text, ptt)
        fun alone(text: String) = AuralisAddress.alone(text)
    }

    fun attach() { AuralisService.frameListeners.add(onFrame); load() }
    fun detach() { AuralisService.frameListeners.remove(onFrame); unload(); lane.shutdown(); try { tone?.release() } catch (e: Throwable) { } }

    fun load() = lane.execute {
        if (kws != null) return@execute
        val p = AuralisModels.WAKE
        if (!AuralisModels.ready(ctx, p)) { status = "missing"; return@execute }
        try {
            System.loadLibrary("sherpa-onnx-jni")
            val f = { n: String -> AuralisModels.file(ctx, p, n).absolutePath }
            val sfx = "-epoch-12-avg-2-chunk-16-left-64.int8.onnx"
            val kw = File(File(ctx.filesDir, "auralis"), "keywords.txt"); kw.writeText("▁A UR OR A @aurora\n", Charsets.UTF_8)
            val high = high(ctx)
            kws = KeywordSpotter(null, KeywordSpotterConfig(
                featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
                modelConfig = OnlineModelConfig(transducer = OnlineTransducerModelConfig(encoder = f("encoder$sfx"), decoder = f("decoder$sfx"), joiner = f("joiner$sfx")), tokens = f("tokens.txt"), numThreads = 1),
                keywordsFile = kw.path, keywordsScore = if (high) 4.0f else 3.0f, keywordsThreshold = if (high) 0.05f else 0.08f, numTrailingBlanks = 1))
            stream = kws!!.createStream()
            status = "ready"
        } catch (t: Throwable) { status = "failed"; Log.w("Auralis", "wake: $t"); unloadNow() }
    }

    fun unload() = lane.execute { unloadNow(); status = "off" }
    private fun unloadNow() { try { stream?.release() } catch (t: Throwable) { }; stream = null; try { kws?.release() } catch (t: Throwable) { }; kws = null }

    private fun frame(x: FloatArray, at: Long) {
        val k = kws ?: return; val s = stream ?: return
        if (AuralisService.speaking) return          // her own voice saying her name is not a wake
        s.acceptWaveform(x, 16000)
        while (k.isReady(s)) {
            k.decode(s)
            if (k.getResult(s).keyword.isNotEmpty()) {
                k.reset(s); lastAt = at
                Auralis.put(ctx, "wake", System.currentTimeMillis().toString())
                try { (tone ?: ToneGenerator(AudioManager.STREAM_NOTIFICATION, 35).also { tone = it }).startTone(ToneGenerator.TONE_PROP_ACK, 120) } catch (e: Throwable) { }
                /* 3.0.10: a short buzz too: on a muted phone the tone is silent, and her name must always be answered */
                try {
                    val v = if (android.os.Build.VERSION.SDK_INT >= 31) (ctx.getSystemService(android.os.VibratorManager::class.java))?.defaultVibrator
                            else (ctx.getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator)
                    v?.vibrate(android.os.VibrationEffect.createOneShot(60, 180))
                } catch (e: Throwable) { }
            }
        }
    }
}
