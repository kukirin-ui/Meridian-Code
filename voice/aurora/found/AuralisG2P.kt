// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisG2P.kt, whole file (lines 1-86)
package com.meridian.core.auralis

/*
 * Auralis: how a word could be said, in Kokoro's sounds, by the spelling rules of the languages a name or word on this
 * phone most likely comes from (Croatian, English, German, Italian, Spanish, French, Dutch). Meridian's own small rule
 * sets (no espeak: its licence would bind Core). Each way is a candidate; Aurora says them all, and the one closest to
 * your recording wins (AuralisVoice.learn). Then the stress: every syllable once, chosen by ear in the Voice studio.
 * Pure logic: tests/auralis.
 */
object AuralisG2P {
    class Way(val tokens: List<String>, val how: String) { val text get() = tokens.joinToString(" ") }

    private val VOWELS = setOf("a", "e", "i", "o", "u", "ɑ", "ɐ", "æ", "ɔ", "ə", "ɛ", "ɜ", "ɪ", "ʊ", "ʌ", "y", "ø", "œ", "A", "I", "O", "W", "Y", "ɚ", "ɒ")

    /** rules: the longest spelling first; "+e" means "only before e/i/y" (soft c and g), "+v" "only before a vowel" */
    private fun apply(word: String, rules: List<Pair<String, String>>, double: Boolean = true): List<String> {
        val w = word.lowercase().filter { it.isLetter() }
        val out = ArrayList<String>(); var i = 0
        val key = { k: String -> if (k.endsWith("+e") || k.endsWith("+v")) k.dropLast(2) else k }
        val sorted = rules.sortedByDescending { key(it.first).length }
        while (i < w.length) {
            if (double && i > 0 && w[i] == w[i - 1] && w[i] !in "aeiou") { i++; continue }   // a doubled consonant is one sound
            var hit = false
            for ((k, v) in sorted) {
                val kk = key(k); if (!w.startsWith(kk, i)) continue
                val next = if (i + kk.length < w.length) w[i + kk.length] else ' '
                if (k.endsWith("+e") && next !in "eiyéè") continue
                if (k.endsWith("+v") && next !in "aeiouàèéìòù") continue
                if (v.isNotEmpty()) v.split(" ").forEach { out.add(it) }
                i += kk.length; hit = true; break
            }
            if (!hit) { val c = w[i]; if (c in "abcdefhijklmnopqrstuvwxyz") out.add(c.toString()) else if (c == 'g') out.add("ɡ"); i++ }
        }
        return out
    }

    private val HR = listOf("dž" to "ʤ", "lj" to "ʎ", "nj" to "ɲ", "č" to "ʧ", "ć" to "ʨ", "đ" to "ʥ", "š" to "ʃ", "ž" to "ʒ", "c" to "ʦ", "h" to "x", "g" to "ɡ", "r" to "r", "e" to "e", "o" to "o", "j" to "j", "q" to "k", "w" to "v", "x" to "k s", "y" to "i")
    private val IT = listOf("gli" to "ʎ i", "gn" to "ɲ", "sch" to "s k", "sc+e" to "ʃ", "ch" to "k", "gh" to "ɡ", "c+e" to "ʧ", "g+e" to "ʤ", "ci+v" to "ʧ", "gi+v" to "ʤ", "c" to "k", "g" to "ɡ", "qu" to "k w", "z" to "ʦ", "h" to "", "j" to "j", "e" to "e", "o" to "o", "r" to "r", "x" to "k s", "y" to "i", "w" to "v")
    private val ES = listOf("ll" to "ʝ", "ñ" to "ɲ", "ch" to "ʧ", "qu" to "k", "gue" to "ɡ e", "gui" to "ɡ i", "rr" to "r", "j" to "x", "g+e" to "x", "c+e" to "s", "c" to "k", "g" to "ɡ", "z" to "s", "h" to "", "v" to "b", "r" to "ɾ", "e" to "e", "o" to "o", "y" to "ʝ", "x" to "k s", "w" to "w")
    private val DE = listOf("tsch" to "ʧ", "sch" to "ʃ", "ch" to "x", "ck" to "k", "ph" to "f", "th" to "t", "ei" to "I", "ai" to "I", "ie" to "i ː", "eu" to "Y", "äu" to "Y", "au" to "W", "ä" to "ɛ", "ö" to "ø", "ü" to "y", "ß" to "s", "w" to "v", "v" to "f", "z" to "ʦ", "j" to "j", "qu" to "k v", "e" to "ɛ", "o" to "o", "r" to "ʁ", "g" to "ɡ", "h" to "h", "y" to "y", "x" to "k s")
    private val FR = listOf("eaux" to "O", "eau" to "O", "aux" to "O", "au" to "O", "oi" to "w a", "ou" to "u", "ch" to "ʃ", "gn" to "ɲ", "qu" to "k", "ph" to "f", "ain" to "ɛ ̃", "ein" to "ɛ ̃", "in" to "ɛ ̃", "an" to "ɑ ̃", "en" to "ɑ ̃", "on" to "ɔ ̃", "un" to "œ ̃",
        "é" to "e", "è" to "ɛ", "ê" to "ɛ", "ç" to "s", "c+e" to "s", "g+e" to "ʒ", "c" to "k", "g" to "ɡ", "j" to "ʒ", "h" to "", "u" to "y", "r" to "ʁ", "e" to "ə", "o" to "ɔ", "y" to "i", "w" to "v", "x" to "k s")
    private val NL = listOf("sch" to "s x", "ij" to "ɛ i", "ei" to "ɛ i", "ui" to "œ y", "oe" to "u", "ou" to "W", "au" to "W", "aa" to "a ː", "ee" to "e ː", "oo" to "o ː", "uu" to "y", "ie" to "i", "ch" to "x", "g" to "x", "j" to "j", "w" to "ʋ", "v" to "v", "u" to "ʊ", "e" to "ə", "o" to "ɔ", "r" to "r", "z" to "z", "c" to "k", "y" to "i", "x" to "k s")
    private val EN = listOf("tion" to "ʃ ə n", "sh" to "ʃ", "ch" to "ʧ", "th" to "θ", "ph" to "f", "ck" to "k", "ng" to "ŋ", "qu" to "k w", "ee" to "i", "ea" to "i", "oo" to "u", "ou" to "W", "ow" to "O", "ai" to "A", "ay" to "A", "oa" to "O", "igh" to "I", "au" to "ɔ", "or" to "ɔ ɹ",
        "c+e" to "s", "g+e" to "ʤ", "c" to "k", "g" to "ɡ", "a" to "æ", "e" to "ɛ", "i" to "ɪ", "o" to "ɑ", "u" to "ʌ", "y" to "i", "j" to "ʤ", "r" to "ɹ", "x" to "k s", "w" to "w")

    /** French and English final letters that are not said */
    private fun frEnd(t: MutableList<String>, word: String) {
        val w = word.lowercase()
        if (t.size > 2 && (w.endsWith("s") || w.endsWith("t") || w.endsWith("d") || w.endsWith("x") || w.endsWith("z")) && t.last() in setOf("s", "t", "d", "z")) t.removeAt(t.size - 1)
        if (t.size > 2 && w.endsWith("e") && t.last() == "ə") t.removeAt(t.size - 1)
    }
    private fun enEnd(t: MutableList<String>, word: String) { if (t.size > 2 && word.lowercase().endsWith("e") && t.last() == "ɛ") t.removeAt(t.size - 1) }

    /** the vowel positions (a syllable each); a long mark or nasal mark belongs to its vowel */
    fun syllables(t: List<String>): List<Int> = t.indices.filter { t[it] in VOWELS && (it == 0 || t[it - 1] !in VOWELS || t[it - 1] == "ː") }

    /** with the stress on syllable s (0-based) */
    fun stressed(t: List<String>, s: Int): List<String> {
        val bare = t.filter { it != "ˈ" && it != "ˌ" }; val v = syllables(bare)
        if (v.isEmpty()) return bare
        val at = v[s.coerceIn(0, v.size - 1)]
        return bare.subList(0, at) + "ˈ" + bare.subList(at, bare.size)
    }

    /** every language's way of saying it, each with that language's usual stress */
    fun ways(word: String): List<Way> {
        val out = ArrayList<Way>()
        fun add(t: List<String>, how: String, stress: (Int) -> Int) { if (t.isEmpty()) return; val n = syllables(t).size; out.add(Way(stressed(t, if (n == 0) 0 else stress(n)), how)) }
        add(apply(word, HR), "hr") { 0 }
        add(apply(word, IT), "it") { n -> maxOf(0, n - 2) }
        add(apply(word, ES), "es") { n -> if (word.lowercase().last() in "aeiouns") maxOf(0, n - 2) else n - 1 }
        add(apply(word, DE), "de") { 0 }
        add(apply(word, FR).toMutableList().also { frEnd(it, word) }, "fr") { n -> n - 1 }
        add(apply(word, NL), "nl") { 0 }
        add(apply(word, EN).toMutableList().also { enEnd(it, word) }, "en") { 0 }
        return out.distinctBy { it.text }
    }

    /** the same sounds with the stress on each syllable (at most four), for choosing by ear */
    fun stresses(t: List<String>): List<List<String>> {
        val bare = t.filter { it != "ˈ" && it != "ˌ" }
        return syllables(bare).indices.take(4).map { stressed(bare, it) }.distinctBy { it.joinToString(" ") }
    }
}
