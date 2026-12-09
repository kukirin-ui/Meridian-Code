// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisVoice.kt, whole file (lines 1-310)
package com.meridian.core.auralis

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.util.Log
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.meridian.core.data.FamilyDataProvider
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.log10
import kotlin.math.max

/*
 * Auralis C: Aurora speaks from Core itself (Kokoro v1.0 through sherpa-onnx), without Termux, once its model is on the
 * phone. The same voices as her Termux engine: her mix (the Voice studio's, or Aoede 60 % + Isabella 40 %) is made into the
 * last of Kokoro's 54 voice slots (em_santa, a Spanish voice she never uses); the words you taught her are in her own word
 * list, read after Kokoro's, so they win. Text is made sayable first (AuralisText), sentence by sentence: the next sentence
 * is made while the one before plays. Stop (hush) ends it at once. While she speaks, Auralis marks what it hears as her
 * (not learned from, not recognised); with the phone's echo canceller on, speaking over her stops her (barge-in).
 * The model (about 300 MB in memory) is let go after 3 idle minutes.
 */
object AuralisVoice {
    /** Kokoro v1.0's voices, in voices.bin's order (checked against the Termux engine's named voices file) */
    val NAMES = listOf("af_alloy", "af_aoede", "af_bella", "af_heart", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
        "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa", "bf_alice", "bf_emma", "bf_isabella", "bf_lily",
        "bm_daniel", "bm_fable", "bm_george", "bm_lewis", "ef_dora", "em_alex", "ff_siwis", "hf_alpha", "hf_beta", "hm_omega", "hm_psi", "if_sara", "im_nicola",
        "jf_alpha", "jf_gongitsune", "jf_nezumi", "jf_tebukuro", "jm_kumo", "pf_dora", "pm_alex", "pm_santa", "zf_xiaobei", "zf_xiaoni", "zf_xiaoxiao", "zf_xiaoyi",
        "zm_yunjian", "zm_yunxi", "zm_yunxia", "zm_yunyang", "em_santa")
    private const val SLOT = 53
    private const val STYLE = 510 * 256
    val AURORA = mapOf("af_aoede" to 0.6f, "bf_isabella" to 0.4f)
    /** the words her Termux engine knows by itself (tools/voice/meridian_voiced.py), the same here */
    private val BUILTIN = mapOf("alen" to "/ˈɑːlɛn/", "aurora" to "/ɔːɹˈɔːɹə/", "termux" to "/tˈɜːmʌks/", "nullcloud" to "/nˈʌlklaʊd/")

    private lateinit var app: Context
    private val lane = Executors.newSingleThreadExecutor { Thread(it, "auralis-voice") }
    private val idle = Executors.newSingleThreadScheduledExecutor { Thread(it, "auralis-voice-idle") }
    private var idleTask: java.util.concurrent.ScheduledFuture<*>? = null
    @Volatile private var tts: OfflineTts? = null
    private var lex: AuralisLexicon? = null
    private var own = HashSet<String>()
    private var vocab: Set<String> = emptySet()
    private var loadedKey = ""
    /** made-up words for a moment (learning: each candidate a word "zqc3"), added to her list until the next load */
    private var extra: List<String> = emptyList()
    /** the Voice studio's preview: a mix not saved yet, in slot 52 */
    private var previewBlend: Map<String, Float>? = null
    private const val PREVIEW = 52
    private val turn = AtomicInteger()          // each say() is a turn; hush() moves on, and older audio is dropped
    private val audio = LinkedBlockingQueue<Pair<Int, FloatArray>>()
    @Volatile private var player: Thread? = null
    @Volatile var playing = false; private set
    @Volatile var why: String? = null; private set
    private var loud = 0

    fun init(c: Context) {
        if (::app.isInitialized) return
        app = c.applicationContext
        /* barge-in: you speak over her, clearly louder than the room, for a fifth of a second: she stops */
        AuralisService.frameListeners.add { _, f, _ ->
            val s = AuralisService.self
            if (!playing || s == null || !s.aec || !interrupts()) { loud = 0; return@add }
            /* 3.0.10: measured as the microphone gives it, before Core's gain: with the gain her own voice coming back
               through the microphone was loud enough to stop her ("Hello A…") */
            val db = 20f * log10(max(f.rms, 1e-6f)) - s.gainDb
            val floor = max(s.floorDb - s.gainDb, -62f)
            loud = if (db > floor + 22f && f.pitchHz != null) loud + 1 else 0
            if (loud >= 10) { loud = 0; hush(); Auralis.put(app, "interrupted", System.currentTimeMillis().toString()) }
        }
    }

    private fun pref(k: String) = FamilyDataProvider.handle(app, "get", "auralis", android.os.Bundle().apply { putString("k", k) })?.getString("v")
    fun interrupts() = app.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("bargeIn", true)
    fun setInterrupts(c: Context, on: Boolean) { c.getSharedPreferences("auralis", Context.MODE_PRIVATE).edit().putBoolean("bargeIn", on).apply() }

    fun ready(c: Context) = AuralisModels.ready(c, AuralisModels.VOICE)

    fun state(c: Context): JSONObject = JSONObject().put("ready", ready(c)).put("loaded", tts != null).put("speaking", playing)
        .put("bargeIn", c.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("bargeIn", true)).put("why", why ?: JSONObject.NULL)

    /** speak it (stopping what she was saying); the answer is at once */
    fun say(c: Context, text: String): String? {
        init(c)
        if (!ready(c)) return "her voice is not on the phone yet (Core › Voice studio › Ears › Aurora's voice)"
        val t = turn.incrementAndGet(); audio.clear()
        lane.execute { try { speak(t, text) } catch (e: Throwable) { why = e.message ?: e.javaClass.simpleName; Log.w("Auralis", "voice: $e") } }
        return null
    }

    fun hush() { turn.incrementAndGet(); audio.clear(); player?.interrupt() }

    /** the voice or her words changed: the next sentence loads them again */
    fun changed() { if (::app.isInitialized) lane.execute { loadedKey = "" } }
    fun release() { hush(); if (::app.isInitialized) lane.execute { free() } }
    private fun free() { try { tts?.release() } catch (e: Throwable) { }; tts = null; lex = null; own = HashSet(); loadedKey = "" }

    private fun conf(): Pair<Map<String, Float>, Float> {
        val o = runCatching { JSONObject(pref("voice") ?: "{}") }.getOrDefault(JSONObject())
        val b = o.optJSONObject("blend"); val m = HashMap<String, Float>()
        b?.keys()?.forEach { k -> val w = b.optDouble(k, 0.0).toFloat(); if (k in NAMES && w > 0.02f) m[k] = w }
        return (if (m.isEmpty()) AURORA else m) to o.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 2f)
    }

    /** her words: what the Voice studio taught (auralis/words: word -> IPA), and the built-in ones */
    private fun taught(): Map<String, String> {
        val out = HashMap(BUILTIN)
        runCatching { val o = JSONObject(pref("words") ?: "{}"); o.keys().forEach { k -> out[k.lowercase()] = o.optString(k) } }
        return out
    }

    private fun dir() = File(app.filesDir, "auralis").apply { mkdirs() }

    private fun load() {
        val (blend, _) = conf(); val words = taught()
        val key = blend.toString() + "|" + words.hashCode() + "|" + File(dir(), "forms.txt").length() + "|" + extra.hashCode() + "|" + previewBlend.toString()
        if (tts != null && key == loadedKey) return
        free()
        val p = AuralisModels.VOICE; val f = { n: String -> AuralisModels.file(app, p, n) }
        vocab = f("tokens.txt").readLines(Charsets.UTF_8).mapNotNull { it.substringBeforeLast(' ', "").takeIf { s -> s.isNotEmpty() } }.toSet()
        /* her mix, in the last slot */
        val voices = File(dir(), "voices-aurora.bin")
        val bb = ByteBuffer.wrap(f("voices.bin").readBytes()).order(ByteOrder.LITTLE_ENDIAN); val fl = bb.asFloatBuffer()
        val mix = FloatArray(STYLE); val total = blend.values.sum()
        for ((k, w) in blend) { val i = NAMES.indexOf(k); for (j in 0 until STYLE) mix[j] += fl.get(i * STYLE + j) * (w / total) }
        for (j in 0 until STYLE) fl.put(SLOT * STYLE + j, mix[j])
        previewBlend?.let { pb -> val m2 = FloatArray(STYLE); val t2 = pb.values.sum()
            for ((k, w) in pb) { val i = NAMES.indexOf(k); if (i >= 0) for (j in 0 until STYLE) m2[j] += fl.get(i * STYLE + j) * (w / t2) }
            for (j in 0 until STYLE) fl.put(PREVIEW * STYLE + j, m2[j]) }
        voices.writeBytes(bb.array())
        /* her own word list: taught words (and their possessive), then the forms she met */
        val sb = StringBuilder(); own = HashSet()
        /* only sounds (IPA, written /like this/); a spelling like "Ah-len" is for her Termux engine, which reads it with espeak */
        for ((w, ipa) in words) { if (!ipa.trim().startsWith("/")) continue; val s = AuralisLexicon.ipaTokens(ipa, vocab); if (s.isEmpty() || !Regex("[\\p{L}']+").matches(w)) continue
            sb.append(w).append(' ').append(s).append('\n'); own.add(w)
            if (!w.endsWith("s")) { sb.append(w).append("'s ").append(AuralisLexicon.inflect(s, "s")).append('\n'); own.add("$w's") } }
        val forms = File(dir(), "forms.txt"); if (forms.exists()) forms.forEachLine(Charsets.UTF_8) { l -> val i = l.indexOf(' '); if (i > 0) { sb.append(l).append('\n'); own.add(l.substring(0, i)) } }
        for (l in extra) { sb.append(l).append('\n'); own.add(l.substringBefore(' ')) }
        val ownFile = File(dir(), "aurora-lexicon.txt"); ownFile.writeText(sb.toString(), Charsets.UTF_8)
        lex = AuralisLexicon.load(f("lexicon-us-en.txt"))
        System.loadLibrary("sherpa-onnx-jni")
        tts = OfflineTts(null, OfflineTtsConfig(model = OfflineTtsModelConfig(
            kokoro = OfflineTtsKokoroModelConfig(model = f("model.onnx").path, voices = voices.path, tokens = f("tokens.txt").path,
                lexicon = f("lexicon-us-en.txt").path + "," + ownFile.path, lang = "en-us"),
            numThreads = 4)))   /* the full model is about 3x the work of int8: 4 of the phone's 8 cores keep her quick */
        loadedKey = key; why = null
    }

    private fun knows(w: String) = w in own || (lex?.sayable(w) ?: false)

    /* ---- learning a word from your voice (one engine: this one) ---- */
    /** the voices each candidate is said in: Aurora, and three others (US man, UK man, UK woman), so your voice is near one */
    private val LEARN_VOICES = intArrayOf(SLOT, 16, 26, 21)
    private val heardCache = HashMap<String, FloatArray>()     // learning's sounds, to play while you choose
    @Volatile var learning: String? = null; private set
    private var learnListener: ((SpeechGate.Turn, FloatArray) -> Unit)? = null

    /** the next sentence you say (Auralis listening) is the word */
    fun learnArm(c: Context, word: String): String? {
        init(c)
        if (!ready(c)) return "her voice is not on the phone yet"
        if (AuralisService.self == null) return "listening is off: start listening first"
        val w = word.trim().lowercase(); if (!Regex("[\\p{L}'-]{1,40}").matches(w)) return "one word, please"
        learning = w; Auralis.put(app, "learned", JSONObject().put("word", w).put("state", "listening").put("at", System.currentTimeMillis()).toString())
        learnListener?.let { AuralisService.turnListeners.remove(it) }
        val l: (SpeechGate.Turn, FloatArray) -> Unit = { _, pcm -> val word0 = learning; if (word0 != null && pcm.isNotEmpty()) { learning = null; learnListener?.let { AuralisService.turnListeners.remove(it) }; lane.execute { learnNow(word0, pcm) } } }
        learnListener = l; AuralisService.turnListeners.add(l)
        return null
    }

    /** Stop on the Words page, or the page gave up waiting: no word is waited for any more */
    fun learnStop() {
        val w = learning ?: return
        learning = null; learnListener?.let { AuralisService.turnListeners.remove(it) }; learnListener = null
        learned(JSONObject().put("word", w).put("state", "stopped"))
    }

    private fun learned(o: JSONObject) { Auralis.put(app, "learned", o.put("at", System.currentTimeMillis()).toString()) }

    private fun render(text: String, sid: Int, speed: Float = 1f): FloatArray = tts?.generate(text, sid, speed)?.samples ?: FloatArray(0)
    private fun feats(x: FloatArray) = AuralisMatch.logmel(AuralisMatch.trim(AuralisMatch.to16k(x, 24000)))

    private fun learnNow(word: String, pcm: FloatArray) {
        val why = AuralisMatch.quality(pcm)
        if (why != null) { learned(JSONObject().put("word", word).put("state", "refused").put("why", why)); return }
        learned(JSONObject().put("word", word).put("state", "working"))
        try {
            val you = AuralisMatch.logmel(AuralisMatch.trim(pcm))
            val ways = ArrayList(AuralisG2P.ways(word).map { it.tokens to it.how })
            load()
            AuralisLexicon.sounds(listOf(AuralisModels.file(app, AuralisModels.VOICE, "lexicon-us-en.txt")), setOf(word))[word]?.let { ways.add(0, it.split(" ") to "en-list") }
            /* first pass: every way, in four voices; the closest voice counts */
            extra = ways.mapIndexed { i, w -> "zqc$i ${w.first.joinToString(" ")}" }; load()
            val score = ways.indices.map { i -> i to LEARN_VOICES.minOf { v -> AuralisMatch.dtw(you, feats(render("zqc$i", v))) } }.sortedBy { it.second }
            val bare = { t: List<String> -> t.filter { it != "ˈ" && it != "ˌ" }.joinToString(" ") }
            val top = score.map { ways[it.first] }.distinctBy { bare(it.first) }.take(3)
            /* second pass: each of the three with the stress on each syllable, in her voice, to choose by ear */
            val variants = top.map { AuralisG2P.stresses(it.first) }
            extra = variants.flatMapIndexed { i, vs -> vs.mapIndexed { j, t -> "zqs${i}x$j ${t.joinToString(" ")}" } }; load()
            heardCache.clear()
            val opts = org.json.JSONArray()
            top.forEachIndexed { i, (t, how) ->
                val st = org.json.JSONArray()
                variants[i].forEachIndexed { j, v -> val id = "s${i}x$j"; heardCache[id] = render("zqs${i}x$j", SLOT); st.put(JSONObject().put("id", id).put("ipa", v.joinToString(""))) }
                val mine = t.joinToString(""); val pick = variants[i].indexOfFirst { it.joinToString("") == mine }.coerceAtLeast(0)
                heardCache["o$i"] = heardCache["s${i}x$pick"] ?: FloatArray(0)
                opts.put(JSONObject().put("id", "o$i").put("ipa", mine).put("how", how).put("stress", st).put("pick", pick))
            }
            learned(JSONObject().put("word", word).put("state", "done").put("options", opts))
            heardCache["o0"]?.let { play(it) }
        } catch (e: Throwable) { learned(JSONObject().put("word", word).put("state", "failed").put("why", e.message ?: e.javaClass.simpleName)) }
        finally { extra = emptyList() }
    }

    /** play one of learning's sounds (an option, or a stress) */
    fun playHeard(id: String): Boolean { val x = heardCache[id] ?: return false; play(x); return true }

    /** keep how she says a word: sounds (Kokoro's, as the options give them) into her words, in Core */
    fun keep(c: Context, word: String, ipa: String): String? {
        init(c)
        val w = word.trim().lowercase(); if (w.isEmpty() || ipa.isBlank()) return "nothing to keep"
        val o = runCatching { JSONObject(pref("words") ?: "{}") }.getOrDefault(JSONObject())
        o.put(w, "/" + ipa.trim().trim('/') + "/")
        Auralis.put(c, "words", o.toString()); changed(); return null
    }

    /** written how it sounds ("Ah-len"): the sounds of the words it is made of, from her word list */
    fun soundsOf(c: Context, how: String): String? {
        init(c); if (!ready(c)) return null
        val p = AuralisModels.file(c, AuralisModels.VOICE, "lexicon-us-en.txt")
        val parts = how.lowercase().split(Regex("[^a-z']+")).filter { it.isNotEmpty() }
        val snd = AuralisLexicon.sounds(listOf(p), parts.toSet())
        val out = parts.map { w -> snd[w] ?: AuralisText.split(w) { x -> snd.containsKey(x) }.joinToString(" ") { snd[it] ?: it } }
        return out.joinToString(" ").filter { it != ' ' }.ifEmpty { null }
    }

    /** the Voice studio: say this with a mix that is not saved yet (or her own when blend is null) */
    fun preview(c: Context, text: String, blend: Map<String, Float>?, speed: Float): String? {
        init(c); if (!ready(c)) return "her voice is not on the phone yet"
        val t = turn.incrementAndGet(); audio.clear()
        lane.execute { try {
            previewBlend = blend?.filterKeys { it in NAMES }?.takeIf { it.isNotEmpty() }
            load(); val engine = tts ?: return@execute
            val sayable = AuralisText.sayable(text) { knows(it) }
            startPlayer()
            for (s in sayable.split(Regex("(?<=[.!?;:])\\s+")).filter { it.any(Char::isLetter) }) { if (turn.get() != t) return@execute; audio.put(t to engine.generate(s, if (previewBlend != null) PREVIEW else SLOT, speed).samples) }
        } catch (e: Throwable) { why = e.message } }
        return null
    }

    private fun play(x: FloatArray) { val t = turn.incrementAndGet(); audio.clear(); startPlayer(); audio.put(t to x) }

    private fun speak(t: Int, text: String) {
        idleTask?.cancel(false)
        load()
        val L = lex ?: return
        val sayable = AuralisText.sayable(text) { knows(it) }
        /* forms she has not met (devices, degrees): made from their base word, kept, and the voice loaded with them */
        val forms = L.missingForms(sayable).filterKeys { it !in own }
        if (forms.isNotEmpty()) {
            val snd = AuralisLexicon.sounds(listOf(AuralisModels.file(app, AuralisModels.VOICE, "lexicon-us-en.txt"), File(dir(), "aurora-lexicon.txt")), forms.values.map { it.first }.toSet())
            val add = forms.mapNotNull { (w, b) -> snd[b.first]?.let { "$w ${AuralisLexicon.inflect(it, b.second)}" } }
            if (add.isNotEmpty()) { File(dir(), "forms.txt").appendText(add.joinToString("\n", postfix = "\n"), Charsets.UTF_8); load() }
        }
        val engine = tts ?: return
        val speed = conf().second
        val sentences = sayable.split(Regex("(?<=[.!?;:])\\s+")).map { it.trim() }.filter { it.any(Char::isLetter) }
        startPlayer()
        for (s in sentences) {
            if (turn.get() != t) return
            val a = engine.generate(s, SLOT, speed)
            if (turn.get() != t) return
            audio.put(t to a.samples)
        }
        idleTask = idle.schedule({ lane.execute { if (!playing) free() } }, 3, java.util.concurrent.TimeUnit.MINUTES)
    }

    private fun startPlayer() {
        if (player?.isAlive == true) return
        player = Thread({
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(24000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(24000 * 4 / 2).build()
            try {
                track.play()
                while (true) {
                    val (t, x) = try { audio.poll(20, java.util.concurrent.TimeUnit.SECONDS) ?: break } catch (e: InterruptedException) { track.pause(); track.flush(); playing = false; AuralisService.speaking = false; Thread.interrupted(); continue }
                    if (t != turn.get()) continue
                    playing = true; AuralisService.speaking = true
                    var i = 0
                    while (i < x.size && t == turn.get()) { val n = track.write(x, i, minOf(2400, x.size - i), AudioTrack.WRITE_BLOCKING); if (n <= 0) break; i += n }
                    if (t != turn.get()) { track.pause(); track.flush(); track.play() }
                    if (audio.isEmpty()) { Thread.sleep(250); if (audio.isEmpty()) { playing = false; AuralisService.speaking = false; AuralisService.self?.ears?.reopen() } }
                }
            } catch (e: InterruptedException) {
            } finally { playing = false; AuralisService.speaking = false; try { track.stop() } catch (e: Throwable) { }; track.release() }
        }, "auralis-voice-play").apply { start() }
    }
}
