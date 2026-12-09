// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisModels.kt, whole file (lines 1-180)
package com.meridian.core.auralis

import android.content.Context
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/*
 * The models Aurora's ears use, downloaded once when you ask (never by themselves), only while Core's internet is on, and
 * kept in Core's files (auralis/models). Every file is pinned: size and SHA-256 (measured on the published release); a file
 * that does not match is thrown away, never used.
 *   ears   sherpa-onnx streaming Zipformer, English (2023-06-26, int8, Apache-2.0) + Silero VAD (MIT)      about 72 MB on disk
 *   voice  Kokoro v1.0 full (Apache-2.0) with its voices, tokens and English word list                     about 360 MB on disk
 *   wake   sherpa-onnx keyword spotter, English (GigaSpeech 3.3M, int8, Apache-2.0)                         about 5 MB on disk
 * Where from: the files one by one from Hugging Face; if that fails, the same files out of k2-fsa's GitHub release archive
 * (ears: 310 MB to download, voice: 132 MB; only the pinned files are kept).
 */
object AuralisModels {
    class F(val name: String, val size: Long, val sha: String)
    class Pack(val id: String, val title: String, val dir: String, val files: List<F>, val hf: String, val archive: String, val archiveDir: String, val direct: Map<String, String>)

    private const val ASR = "sherpa-onnx-streaming-zipformer-en-2023-06-26"
    private const val SFX = "-epoch-99-avg-1-chunk-16-left-128.int8.onnx"
    val EARS = Pack(
        "ears", "Aurora's ears (speech to text, English)", "ears",
        listOf(
            F("tokens.txt", 5048, "49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb"),
            F("encoder$SFX", 70108816, "5022b2eca5b19d1bc104fcf33e26bc32604b7df553cd2e1f62e31dc7b05e9c87"),
            F("decoder$SFX", 540688, "780c63ee94c7cfa314211172e5d09b406c0da2beab5c40ea2f54cc95670b76a5"),
            F("joiner$SFX", 259416, "abd5e30f3f16fc510605c6029dba33f10e4386bd75c5bdc30cf94076864db10d"),
            F("silero_vad.onnx", 643854, "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6"),
        ),
        hf = "https://huggingface.co/csukuangfj/$ASR/resolve/main/",
        archive = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ASR.tar.bz2",
        archiveDir = "$ASR/",
        direct = mapOf("silero_vad.onnx" to "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx"),
    )
    private const val KOKORO = "kokoro-multi-lang-v1_0"
    /** step C: Aurora's voice in Core: Kokoro v1.0, the full model (fp32, Apache-2.0; 3.0.10: not the int8 one, which sounds
     *  metallic), the same voices as her Termux engine. voices.bin, tokens and the word list are the int8 pack's, byte for byte. */
    val VOICE = Pack(
        "voice", "Aurora's voice (Kokoro, in Core)", "voice",
        listOf(
            F("model.onnx", 325560556, "b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11"),
            F("voices.bin", 28200960, "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29"),
            F("tokens.txt", 687, "6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425"),
            F("lexicon-us-en.txt", 5956885, "7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14"),
        ),
        hf = "https://huggingface.co/csukuangfj/$KOKORO/resolve/main/",
        archive = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$KOKORO.tar.bz2",
        archiveDir = "$KOKORO/",
        direct = emptyMap(),
    )
    private const val KWS = "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
    private const val KSFX = "-epoch-12-avg-2-chunk-16-left-64.int8.onnx"
    /** step D: the wake word ("Aurora"): sherpa-onnx's small English keyword spotter (GigaSpeech, 3.3M, Apache-2.0) */
    val WAKE = Pack(
        "wake", "The wake word (Aurora)", "wake",
        listOf(
            F("tokens.txt", 5006, "fd2ded4050a55d2b1578870ba8697d02371980217806b7558bd0a5cc60f3ba53"),
            F("encoder$KSFX", 4807159, "1e721676515bcd42a186979733981213c66c80db680e1cc582dfedf3be76e678"),
            F("decoder$KSFX", 277985, "e40ff43297abe815e8898494c17e71bba2152d9d40fa3eb803f75d0f7533329a"),
            F("joiner$KSFX", 163380, "eae9da0c7e1e6c6a3f4cc42d167899c388f6c6701b94cb96320e4f55df79624c"),
        ),
        hf = "https://huggingface.co/csukuangfj/$KWS/resolve/main/",
        archive = "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/$KWS.tar.bz2",
        archiveDir = "$KWS/",
        direct = emptyMap(),
    )
    val PACKS = listOf(EARS, VOICE, WAKE)

    fun dir(c: Context, p: Pack) = File(File(c.filesDir, "auralis/models"), p.dir)
    fun file(c: Context, p: Pack, name: String) = File(dir(c, p), name)
    /** all there, at the right size (the checksum was checked when they came) */
    fun ready(c: Context, p: Pack) = p.files.all { file(c, p, it.name).length() == it.size }

    @Volatile private var busy: String? = null
    @Volatile private var progress = 0f
    @Volatile private var last: String? = null

    fun state(c: Context): JSONObject {
        val o = JSONObject()
        for (p in PACKS) o.put(p.id, JSONObject().put("title", p.title).put("ready", ready(c, p)).put("mb", p.files.sumOf { it.size } / 1_000_000)
            .put("busy", busy == p.id).put("progress", if (busy == p.id) progress.toDouble() else JSONObject.NULL))
        return o.put("last", last ?: JSONObject.NULL)
    }

    private fun publish(c: Context) { Auralis.put(c, "models", state(c).toString()) }

    /** starts the download on its own thread; the answer is at once (follow it in auralis/models) */
    fun download(c: Context, id: String): String? {
        val p = PACKS.firstOrNull { it.id == id } ?: return "no such model"
        if (busy != null) return "a download is already running"
        if (!com.meridian.core.mind.Mind.netAllowed(c, p.hf)) return "the internet is off for Core (Core › Settings › Internet)"
        busy = p.id; progress = 0f; last = null; publish(c)
        Thread({
            try { fetch(c, p); last = "${p.title}: ready" }
            catch (t: Throwable) { last = "${p.title}: not downloaded (${t.message ?: t.javaClass.simpleName})" }
            finally { busy = null; publish(c); AuralisService.self?.ears?.load(); AuralisService.self?.wake?.load(); AuralisVoice.changed() }
        }, "auralis-models").start()
        return null
    }

    fun delete(c: Context, id: String): Boolean {
        val p = PACKS.firstOrNull { it.id == id } ?: return false
        if (busy == id) return false
        when (p) { EARS -> AuralisService.self?.ears?.unload(); WAKE -> AuralisService.self?.wake?.unload(); else -> AuralisVoice.release() }
        dir(c, p).deleteRecursively(); publish(c); return true
    }

    private fun fetch(c: Context, p: Pack) {
        val d = dir(c, p).apply { mkdirs() }
        val need = p.files.filter { file(c, p, it.name).length() != it.size }
        val total = need.sumOf { it.size }.toFloat(); var done = 0L
        val left = ArrayList<F>()
        for (f in need) {
            val url = p.direct[f.name] ?: (p.hf + f.name)
            try { get(c, url) { input -> save(input, f, d) { n -> progress = (done + n) / total; tick(c) } }; done += f.size }
            catch (t: Throwable) { if (p.direct.containsKey(f.name)) throw t; left.add(f) }
        }
        if (left.isEmpty()) return
        /* the second way: the release archive, read as it comes, keeping only the files still missing */
        get(c, p.archive) { input ->
            TarArchiveInputStream(BZip2CompressorInputStream(BufferedInputStream(input, 1 shl 16))).use { tar ->
                while (true) {
                    val e = tar.nextEntry ?: break
                    val f = left.firstOrNull { e.name == p.archiveDir + it.name } ?: continue
                    save(tar, f, d) { n -> progress = (done + n) / total; tick(c) }
                    done += f.size; left.remove(f)
                    if (left.isEmpty()) break
                }
            }
        }
        if (left.isNotEmpty()) throw Exception("the archive did not have ${left.joinToString { it.name }}")
    }

    private var lastTick = 0L
    private fun tick(c: Context) { val now = System.currentTimeMillis(); if (now - lastTick > 700) { lastTick = now; publish(c) } }

    private fun get(c: Context, url: String, body: (InputStream) -> Unit) {
        var u = url
        repeat(6) {
            if (!com.meridian.core.mind.Mind.netAllowed(c, u)) throw Exception("the internet is off for Core")
            val k = URL(u).openConnection() as HttpURLConnection
            k.instanceFollowRedirects = false; k.connectTimeout = 20000; k.readTimeout = 60000
            k.setRequestProperty("User-Agent", "MeridianCore")
            val code = k.responseCode
            if (code in 300..399) { val to = k.getHeaderField("Location"); k.disconnect(); if (to == null || !to.startsWith("https://")) throw Exception("bad redirect"); u = URL(URL(u), to).toString(); return@repeat }
            if (code != 200) { k.disconnect(); throw Exception("HTTP $code") }
            try { k.inputStream.use(body) } finally { k.disconnect() }
            return
        }
        throw Exception("too many redirects")
    }

    /** writes one file next to its place, checks size and SHA-256, and only then puts it there */
    private fun save(input: InputStream, f: F, d: File, at: (Long) -> Unit) {
        val tmp = File(d, f.name + ".part"); val md = MessageDigest.getInstance("SHA-256"); var n = 0L
        try {
            FileOutputStream(tmp).use { out ->
                val buf = ByteArray(1 shl 16)
                while (n < f.size) {
                    val r = input.read(buf, 0, minOf(buf.size.toLong(), f.size - n).toInt()); if (r <= 0) break
                    md.update(buf, 0, r); out.write(buf, 0, r); n += r; at(n)
                }
            }
            val hex = md.digest().joinToString("") { "%02x".format(it) }
            if (n != f.size || hex != f.sha) throw Exception("${f.name} did not match its checksum, so it was not used")
            if (!tmp.renameTo(File(d, f.name))) throw Exception("could not keep ${f.name}")
        } finally { tmp.delete() }
    }
}
