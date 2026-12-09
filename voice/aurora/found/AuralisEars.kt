// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisEars.kt, whole file (lines 1-136)
package com.meridian.core.auralis

import android.content.Context
import android.util.Log
import com.k2fsa.sherpa.onnx.EndpointConfig
import com.k2fsa.sherpa.onnx.EndpointRule
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineRecognizer
import com.k2fsa.sherpa.onnx.OnlineRecognizerConfig
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import org.json.JSONObject
import java.util.concurrent.Executors

/*
 * Auralis B: what you say, as text, on the phone (sherpa-onnx; nothing leaves it). Auralis's speech gate decides where a
 * turn starts and ends (with the pause it learned from you, once you approved it); while you speak, the turn's sound goes to
 * the streaming recognizer; when the turn ends, Silero VAD checks it held speech at all. Only a sentence said to her (her
 * name, the sentence after her name, push to talk: AuralisAddress) is handed on: Core keeps it in auralis/heard (shown live
 * while you say it), and the app in front runs it as Aurora's command. Anything else is dropped, text and all.
 * While Aurora speaks (step C) nothing is recognised: what the microphone hears then is mostly her.
 * All of it runs on one thread of its own, so the capture lane never waits for it.
 */
class AuralisEars(private val ctx: Context) {
    private val lane = Executors.newSingleThreadExecutor { Thread(it, "auralis-ears").apply { priority = Thread.NORM_PRIORITY + 1 } }
    @Volatile private var rec: OnlineRecognizer? = null
    @Volatile private var vad: Vad? = null
    private var stream: OnlineStream? = null
    private val ring = ArrayDeque<FloatArray>()     // the last frames before speech started: its first sound
    private var lastPartial = ""
    private var lastPub = 0L
    private var seq = 0L
    private var pttTurn = false                     // push to talk was held during this sentence
    private var turnStart = -1L                     // capture-lane time this sentence began
    private var aloneEnd = -1L                      // when her name was last said alone (the next sentence is for her)
    /* 3.0.10: a conversation. After a sentence said to her, and again after she has answered, the next sentence within
       8 s is for her too, without her name; 30 s with nothing said to her and it closes. */
    @Volatile private var lastAt = 0L               // capture-lane time of the newest frame
    @Volatile private var lastForHer = 0L           // wall time of the last sentence said to her
    @Volatile var status = "off"; private set        // off · missing · loading · ready · failed
    @Volatile var why: String? = null; private set

    private val onFrame: (FloatArray, Frame, Boolean) -> Unit = { x, f, speaking -> lastAt = f.atMs; val c = x.copyOf(); val p = AuralisService.self?.ptt == true; val at = f.atMs; lane.execute { frame(c, speaking, p, at) } }

    /** she has finished speaking: if she was in a conversation, the next 8 s are for her again */
    fun reopen() = lane.execute { if (System.currentTimeMillis() - lastForHer < 30_000) aloneEnd = lastAt }
    private val onTurn: (SpeechGate.Turn, FloatArray) -> Unit = { t, pcm -> val echo = AuralisService.speaking; lane.execute { end(t, pcm, echo) } }

    fun attach() { AuralisService.frameListeners.add(onFrame); AuralisService.turnListeners.add(onTurn); load() }
    fun detach() { AuralisService.frameListeners.remove(onFrame); AuralisService.turnListeners.remove(onTurn); unload(); lane.shutdown() }

    fun load() = lane.execute {
        if (rec != null) return@execute
        val p = AuralisModels.EARS
        if (!AuralisModels.ready(ctx, p)) { status = "missing"; return@execute }
        status = "loading"
        try {
            System.loadLibrary("sherpa-onnx-jni")
            val f = { n: String -> AuralisModels.file(ctx, p, n).absolutePath }
            val sfx = "-epoch-99-avg-1-chunk-16-left-128.int8.onnx"
            rec = OnlineRecognizer(null, OnlineRecognizerConfig(
                featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
                modelConfig = OnlineModelConfig(transducer = OnlineTransducerModelConfig(encoder = f("encoder$sfx"), decoder = f("decoder$sfx"), joiner = f("joiner$sfx")),
                    tokens = f("tokens.txt"), numThreads = 2),
                /* the turn's end is Auralis's (the learned pause), not the recognizer's own */
                endpointConfig = EndpointConfig(EndpointRule(false, 30f, 0f), EndpointRule(true, 30f, 0f), EndpointRule(false, 0f, 60f)),
                enableEndpoint = false, decodingMethod = "greedy_search"))
            vad = Vad(null, VadModelConfig(SileroVadModelConfig(model = f("silero_vad.onnx"), threshold = 0.5f, minSilenceDuration = 0.25f, minSpeechDuration = 0.2f, windowSize = 512, maxSpeechDuration = 30f), sampleRate = 16000, numThreads = 1))
            status = "ready"; why = null
        } catch (t: Throwable) { status = "failed"; why = t.message ?: t.javaClass.simpleName; Log.w("Auralis", "ears: $t"); unloadNow() }
    }

    fun unload() = lane.execute { unloadNow(); status = "off" }
    private fun unloadNow() { try { stream?.release() } catch (t: Throwable) { }; stream = null; try { rec?.release() } catch (t: Throwable) { }; rec = null; try { vad?.release() } catch (t: Throwable) { }; vad = null }

    private fun frame(x: FloatArray, speaking: Boolean, ptt: Boolean, at: Long) {
        val r = rec ?: return
        if (!speaking || AuralisService.speaking) {
            if (stream == null) { ring.addLast(x); while (ring.size > 10) ring.removeFirst() }
            return
        }
        if (ptt) pttTurn = true
        val s = stream ?: r.createStream().also { st -> stream = st; turnStart = at - ring.size * 20L; ring.forEach { st.acceptWaveform(it, 16000) }; ring.clear(); lastPartial = "" }
        s.acceptWaveform(x, 16000)
        while (r.isReady(s)) r.decode(s)
        val now = System.currentTimeMillis()
        if (now - lastPub > 300) {
            val t = r.getResult(s).text.trim()
            /* shown live only when it looks said to her: everyone else's words in the room are not put on the screen */
            val wakeAt = AuralisService.self?.wake?.lastAt ?: -1L
            val forHer = pttTurn || AuralisAddress.begins(t) || (wakeAt >= 0 && at - wakeAt in 0..8000) || (aloneEnd >= 0 && turnStart - aloneEnd in 0..8000)
            if (forHer && t.isNotEmpty() && t != lastPartial) { lastPartial = t; lastPub = now; heard(t, false, seq + 1, 0, true) }
        }
    }

    private fun end(t: SpeechGate.Turn, pcm: FloatArray, echo: Boolean) {
        val r = rec; val s = stream; stream = null; ring.clear()
        val ptt = pttTurn; pttTurn = false
        if (r == null || s == null) return
        try {
            s.inputFinished(); while (r.isReady(s)) r.decode(s)
            val text = r.getResult(s).text.trim()
            /* every final has its own id (the one its partials had), so a page never mistakes the next one for it */
            if (echo || text.isEmpty()) { if (lastPartial.isNotEmpty()) heard("", true, ++seq, t.ms, false); return }
            if (pcm.isNotEmpty() && speechSeconds(pcm) < 0.2f) { heard("", true, ++seq, t.ms, false); return }   /* not speech after all: noise that sounded like it */
            val wakeAt = AuralisService.self?.wake?.lastAt ?: -1L
            val forHer = AuralisAddress.addressed(wakeAt, t.startMs, t.endMs, aloneEnd, text, ptt)
            if (forHer) { aloneEnd = t.endMs; lastForHer = System.currentTimeMillis() }   /* the conversation stays open */
            /* a sentence not said to her is not kept as text at all: only that something was said */
            heard(if (forHer) text else "", true, ++seq, t.ms, forHer)
        } finally { try { s.release() } catch (e: Throwable) { } }
    }

    /** how much speech Silero finds in the turn (fed in its own 512-sample windows) */
    private fun speechSeconds(pcm: FloatArray): Float {
        val v = vad ?: return 1f
        var n = 0L; var i = 0
        while (i + 512 <= pcm.size) { v.acceptWaveform(pcm.copyOfRange(i, i + 512)); while (!v.empty()) { n += v.front().samples.size; v.pop() }; i += 512 }
        v.flush(); while (!v.empty()) { n += v.front().samples.size; v.pop() }
        v.reset()
        return n / 16000f
    }

    /** auralis/heard: what you said (final) or what it has so far; final with no text means "that was nothing" */
    private fun heard(text: String, final: Boolean, id: Long, ms: Int, addressed: Boolean) {
        val o = JSONObject().put("id", id).put("text", text.lowercase()).put("final", final).put("at", System.currentTimeMillis()).put("ms", ms).put("addressed", addressed)
        Auralis.put(ctx, "heard", o.toString())
    }

    fun stateJson(): JSONObject = JSONObject().put("status", status).put("why", why ?: JSONObject.NULL)
}
