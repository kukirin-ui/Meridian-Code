// found: clean-meridian@5cc46d7 tests/auralis/AuralisLearnTest.kt, whole file (lines 1-64)
/* Auralis: learning a word from a recording, off the phone. Ways prints the candidates (AuralisG2P) for words; Score
   ranks rendered candidates against a recording (AuralisMatch: trim, log-mel, DTW), as AuralisVoice.learn does.
   tests/auralis/learn_desk.py renders with Kokoro (sherpa-onnx) and checks the right way wins. */
import com.meridian.core.auralis.AuralisG2P
import com.meridian.core.auralis.AuralisMatch
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

fun readWav(path: String): Pair<FloatArray, Int> {
    val b = File(path).readBytes(); val rate = ByteBuffer.wrap(b, 24, 4).order(ByteOrder.LITTLE_ENDIAN).int
    var i = 12; var data = 0; var len = 0
    while (i < b.size - 8) { val id = String(b, i, 4); val sz = ByteBuffer.wrap(b, i + 4, 4).order(ByteOrder.LITTLE_ENDIAN).int; if (id == "data") { data = i + 8; len = sz; break }; i += 8 + sz }
    val bb = ByteBuffer.wrap(b, data, len).order(ByteOrder.LITTLE_ENDIAN)
    return FloatArray(len / 2) { bb.short / 32768f } to rate
}

object Ways { @JvmStatic fun main(a: Array<String>) {
    for (w in a) { AuralisG2P.ways(w).forEach { println("$w\t${it.how}\t${it.text}") } }
} }

/* args: recording.wav then candidate wavs; prints the candidates closest first */
object Score { @JvmStatic fun main(a: Array<String>) {
    val (r, rr) = readWav(a[0]); val rec = AuralisMatch.logmel(AuralisMatch.trim(AuralisMatch.to16k(r, rr)))
    a.drop(1).map { f -> val (x, xr) = readWav(f); f to AuralisMatch.dtw(rec, AuralisMatch.logmel(AuralisMatch.trim(AuralisMatch.to16k(x, xr)))) }
        .sortedBy { it.second }.forEach { println("%.3f\t%s".format(it.second, File(it.first).name)) }
} }

/* the checks (sh tests/auralis/run.sh): the rules, the recording gate, and the comparison on known sounds */
object LearnChecks { @JvmStatic fun main(a: Array<String>) {
    var fails = 0
    fun ok(c: Boolean, n: String, x: Any? = null) { println((if (c) "ok   " else "FAIL ") + n + (if (!c && x != null) "  | $x" else "")); if (!c) fails++ }
    fun way(w: String, how: String) = AuralisG2P.ways(w).firstOrNull { it.how == how }?.text
    ok(way("Požun", "hr") == "p ˈ o ʒ u n", "Croatian: Požun", way("Požun", "hr"))
    ok(way("Ljubljana", "hr") == "ʎ ˈ u b ʎ a n a", "Croatian: lj, one sound", way("Ljubljana", "hr"))
    ok(way("Giuseppe", "it") == "ʤ u s ˈ e p e", "Italian: gi before a vowel, double letters, stress on the last but one", way("Giuseppe", "it"))
    ok(way("Jorge", "es") == "x ˈ o ɾ x e", "Spanish: j and g before e", way("Jorge", "es"))
    ok(way("Schmidt", "de") == "ʃ m ˈ i d t", "German: sch", way("Schmidt", "de"))
    val vocab = java.io.File(a.getOrNull(0) ?: "").takeIf { it.exists() }?.readLines()?.map { it.substringBeforeLast(' ') }?.toSet()
    if (vocab != null) {
        val bad = listOf("Alen", "Požun", "Giuseppe", "Jorge", "Schmidt", "Ljubljana", "Aurora", "Meridian", "Zagreb", "Čakovec", "Đurđevac", "Müller", "Jeanne", "Rijeka")
            .flatMap { w -> AuralisG2P.ways(w).flatMap { it.tokens } }.filter { it !in vocab }.toSet()
        ok(bad.isEmpty(), "every sound of every way is one Kokoro has", bad)
    }
    ok(AuralisG2P.stresses("ˈ a l e n".split(" ")).map { it.joinToString("") } == listOf("ˈalen", "alˈen"), "the stress on each syllable", AuralisG2P.stresses("ˈ a l e n".split(" ")).map { it.joinToString("") })
    val r = java.util.Random(1); val sr = 16000
    fun room(n: Int) = FloatArray(n) { (r.nextGaussian() * 0.002).toFloat() }
    fun word(sec: Double, amp: Double) = FloatArray((sr * sec).toInt()) { val t = it.toDouble() / sr; (amp * Math.sin(2 * Math.PI * 180 * t) * (0.5 - 0.5 * Math.cos(2 * Math.PI * it / (sr * sec)))).toFloat() }
    fun cat(vararg p: FloatArray) = p.fold(FloatArray(0)) { acc, x -> acc + x }
    fun add(a1: FloatArray, b1: FloatArray) = FloatArray(a1.size) { a1[it] + b1[it] }
    ok(AuralisMatch.quality(cat(room(8000), add(word(0.6, 0.3), room(9600)), room(8000))) == null, "a clear word passes the gate")
    ok(AuralisMatch.quality(cat(room(8000), word(0.6, 3.0).map { it.coerceIn(-1f, 1f) }.toFloatArray(), room(8000)))?.contains("distorted") == true, "distorted: refused")
    ok(AuralisMatch.quality(cat(room(8000), add(word(0.6, 0.004), room(9600)), room(8000)))?.contains("too quiet") == true, "too quiet against the room: refused")
    ok(AuralisMatch.quality(cat(room(8000), word(0.12, 0.3), room(8000)))?.contains("too short") == true, "too short: refused")
    ok(AuralisMatch.quality(cat(room(4000), *Array(9) { word(0.5, 0.3) }, room(4000)))?.contains("too long") == true, "too long (a sentence, not a word): refused")
    ok(AuralisMatch.quality(FloatArray(100))?.contains("nothing") == true, "nothing recorded: said so")
    val x1 = cat(room(4000), word(0.5, 0.3), room(4000)); val x2 = cat(room(4000), FloatArray(8000) { (0.3 * Math.sin(2 * Math.PI * 420 * it / sr)).toFloat() }, room(4000))
    val f1 = AuralisMatch.logmel(AuralisMatch.trim(x1)); val f2 = AuralisMatch.logmel(AuralisMatch.trim(x2))
    ok(AuralisMatch.dtw(f1, f1) < 1e-3f && AuralisMatch.dtw(f1, f2) > AuralisMatch.dtw(f1, f1), "the same sound is closest to itself")
    val up = AuralisMatch.to16k(FloatArray(24000) { (0.3 * Math.sin(2 * Math.PI * 440 * it / 24000)).toFloat() }, 24000)
    ok(up.size == 16000, "24 kHz to 16 kHz keeps the length in time", up.size)
    println(if (fails == 0) "all passed" else "$fails failed"); if (fails > 0) kotlin.system.exitProcess(1)
} }
