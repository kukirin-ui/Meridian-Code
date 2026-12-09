// found: clean-meridian@5cc46d7 tests/auralis/AuralisTextTest.kt, whole file (lines 1-54)
/* Auralis C: text made sayable for Kokoro in Core (AuralisText.kt), against sherpa's real English word list.
   Every word of the result must be one the voice has (else sherpa drops it without a sound).
   Run: sh tests/auralis/run.sh (it passes the word list when it is there: $AURALIS_LEXICON) */
import com.meridian.core.auralis.AuralisLexicon
import com.meridian.core.auralis.AuralisText
import java.io.File

fun main(args: Array<String>) {
    var fails = 0
    fun ok(c: Boolean, n: String, x: Any? = null) { println((if (c) "ok   " else "FAIL ") + n + (if (!c && x != null) "  | $x" else "")); if (!c) fails++ }
    ok(AuralisText.number(25) == "twenty five", "25", AuralisText.number(25))
    ok(AuralisText.number(1250) == "one thousand two hundred fifty", "1250", AuralisText.number(1250))
    ok(AuralisText.year(2026) == "twenty twenty six" && AuralisText.year(1905) == "nineteen oh five" && AuralisText.year(2005) == "two thousand five", "years")
    ok(AuralisText.ordinal(22) == "twenty second" && AuralisText.ordinal(40) == "fortieth" && AuralisText.ordinal(3) == "third", "ordinals")
    val n = AuralisText.normalise("Parallel fixed 25 of 30 at 3:40, 92% passed; v3.0.00 on the 4B model, 2.5 GB, 1,024 cases, 21st try, port 8080.")
    ok(n == "Parallel fixed twenty five of thirty at three forty , ninety two percent passed; v three point zero point zero zero on the four B model, two point five gigabytes, one thousand twenty four cases, twenty first try, port eight thousand eighty .", "numbers, times, percent, versions, decimals, ordinals", n)
    val lexPath = args.getOrNull(0)
    if (lexPath != null && File(lexPath).exists()) {
        val own = File.createTempFile("aurora", ".txt").apply { writeText("alen ˈ ɑ l ɛ n\nalen's ˈ ɑ l ɛ n z\naurora ɔ ɹ ˈ ɔ ɹ ə\ntermux t ˈ ɜ m ʌ k s\n") }
        val lex = AuralisLexicon.load(File(lexPath), own)
        ok(lex.size > 170000 && lex.has("device") && !lex.has("devices"), "the word list: ${lex.size} words (device yes, devices no)")
        /* what she will say: in the list, or a form made from a word in it (added to her own list before she speaks) */
        val words = object { operator fun contains(w: String) = lex.has(w) || lex.base(w) != null }
        val known = { w: String -> w in words }
        ok(lex.base("devices") == ("device" to "s") && lex.base("stopped") == ("stop" to "ed") && lex.base("making") == ("make" to "ing") && lex.base("boxes") == ("box" to "s"), "forms find their base word")
        ok(AuralisLexicon.inflect("d ə v ˈ I s", "s") == "d ə v ˈ I s ɪ z" && AuralisLexicon.inflect("d ˈ ɔ ɡ", "s") == "d ˈ ɔ ɡ z" && AuralisLexicon.inflect("s t ˈ ɑ p", "ed") == "s t ˈ ɑ p t", "and are said from its sounds (devices ɪz, dogs z, stopped t)")
        val sounds = AuralisLexicon.sounds(listOf(File(lexPath)), setOf("device", "degree"))
        ok(sounds["device"] == "d ə v ˈ I s", "a base word's sounds are read from the list", sounds)
        ok(AuralisLexicon.ipaTokens("/ˈɑːlɛn/", setOf("ˈ", "ɑ", "ː", "l", "ɛ", "n")) == "ˈ ɑ ː l ɛ n", "taught IPA becomes the voice's sounds")
        val lines = listOf(
            "Good morning Alen. Parallel finished 25 fixes overnight, 92% passed.",
            "NullCloud's radar saw 3 devices at 14:05; Termux is up.",
            "The C++ case 1,250 failed: OOM on the 4B model (llama.cpp).",
            "Open ParallelDiag, set size to 5k and start the 2nd run.",
            "It's 21°C, battery at 64%, RAM 7.2 GB of 11.6 GB.")
        for (l in lines) {
            val s = AuralisText.sayable(l, known)
            val missing = Regex("[A-Za-z][A-Za-z']*").findAll(s).map { it.value.lowercase().trimEnd('\'') }.filter { !(it in words) }.toList()
            ok(missing.isEmpty(), "every word sayable: $s", missing)
        }
        ok(AuralisText.split("termuxapp", known).size <= 3, "joined words split into known ones", AuralisText.split("termuxapp", known))
        ok(AuralisText.split("qzx", known) == listOf("q", "z", "x"), "what cannot be split is spelled", AuralisText.split("qzx", known))
    } else println("(word list not given: the sayable checks were skipped)")
    println(if (fails == 0) "all passed" else "$fails failed"); if (fails > 0) kotlin.system.exitProcess(1)
}

/* prints what Core would give sherpa: the sayable text and the forms to add (for the sherpa check in run.sh) */
object Emit { @JvmStatic fun main(a: Array<String>) {
    val lex = AuralisLexicon.load(File(a[0]), File(a[1]))
    val text = AuralisText.sayable(a[2]) { lex.sayable(it) }
    val forms = lex.missingForms(text); val snd = AuralisLexicon.sounds(listOf(File(a[0]), File(a[1])), forms.values.map { it.first }.toSet())
    println(text); forms.forEach { (w, b) -> snd[b.first]?.let { println("+" + w + " " + AuralisLexicon.inflect(it, b.second)) } }
} }
