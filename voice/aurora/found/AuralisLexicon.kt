// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisLexicon.kt, whole file (lines 1-70)
package com.meridian.core.auralis

import java.io.File

/*
 * Auralis C: the words the voice in Core can say. sherpa's English word list has "device" but not "devices", "degree" but
 * not "degrees", and drops any word it lacks. So Aurora keeps her own list beside it (aurora-lexicon.txt, read last, so it
 * wins): the words you taught her (with the possessive), and the forms of known words she met (plural, -ed, -ing),
 * each made from its base word's sounds, so she says them right instead of spelling them. Pure logic, no Android.
 */
class AuralisLexicon(private val words: Array<String>) {
    companion object {
        /** the words of a sherpa lexicon file (word, then its sounds), sorted for lookup */
        fun load(vararg files: File): AuralisLexicon {
            val out = ArrayList<String>(200000)
            for (f in files) if (f.exists()) f.forEachLine(Charsets.UTF_8) { l -> val i = l.indexOf(' '); if (i > 0) out.add(l.substring(0, i)) }
            out.sort(); return AuralisLexicon(out.distinct().toTypedArray())
        }
        /** the sounds of some words in a lexicon file, read when needed (one pass over the file) */
        fun sounds(files: List<File>, want: Set<String>): Map<String, String> {
            val out = HashMap<String, String>(); if (want.isEmpty()) return out
            /* as sherpa reads them: a later file wins (her own list is last) */
            for (f in files) if (f.exists()) f.forEachLine(Charsets.UTF_8) { l -> val i = l.indexOf(' '); if (i > 0) { val w = l.substring(0, i); if (w in want) out[w] = l.substring(i + 1).trim() } }
            return out
        }
        private val SIBILANT = setOf("s", "z", "ʃ", "ʒ", "ʧ", "ʤ")
        private val VOICELESS = setOf("p", "t", "k", "f", "θ", "s", "ʃ", "ʧ")
        /** the sounds of base + suffix: cats (s), dogs (z), boxes (ɪz); stopped (t), played (d), wanted (ɪd); going (ɪŋ) */
        fun inflect(base: String, suffix: String): String {
            val last = base.trim().split(" ").lastOrNull { it != "ˈ" && it != "ˌ" } ?: ""
            return base.trim() + " " + when (suffix) {
                "s" -> if (last in SIBILANT) "ɪ z" else if (last in VOICELESS) "s" else "z"
                "ed" -> if (last == "t" || last == "d") "ɪ d" else if (last in VOICELESS) "t" else "d"
                "ing" -> "ɪ ŋ"
                else -> ""
            }
        }
        /** IPA as she was taught it (from the Voice studio: /ˈɑːlɛn/) to the voice's sounds, one token each */
        fun ipaTokens(ipa: String, vocab: Set<String>): String =
            ipa.trim().trim('/', '[', ']').filter { !it.isWhitespace() }.map { it.toString() }.filter { it in vocab }.joinToString(" ")
    }

    fun has(w: String): Boolean = words.binarySearch(w) >= 0
    /** known as it is, or a form of a known word */
    fun sayable(w: String): Boolean = has(w) || base(w) != null

    /** the forms in a (sayable) text she has not got yet, each with its base and suffix: what to add before speaking */
    fun missingForms(text: String): Map<String, Pair<String, String>> {
        val out = LinkedHashMap<String, Pair<String, String>>()
        Regex("\\p{L}[\\p{L}']*").findAll(text).forEach { m -> val w = m.value.lowercase().trimEnd('\''); if (!has(w)) base(w)?.let { out[w] = it } }
        return out
    }
    val size get() = words.size

    /** the base a form comes from, and how: devices -> (device, s), stopped -> (stop, ed), making -> (make, ing) */
    fun base(w: String): Pair<String, String>? {
        fun ok(b: String) = b.length >= 2 && has(b)
        val c = ArrayList<Pair<String, String>>()
        if (w.endsWith("'s")) c.add(w.dropLast(2) to "s")
        if (w.endsWith("s'")) c.add(w.dropLast(1) to "s")
        if (w.endsWith("ies")) c.add(w.dropLast(3) + "y" to "s")
        if (w.endsWith("es")) c.add(w.dropLast(2) to "s")
        if (w.endsWith("s") && !w.endsWith("ss")) c.add(w.dropLast(1) to "s")
        if (w.endsWith("ied")) c.add(w.dropLast(3) + "y" to "ed")
        if (w.endsWith("ed")) { c.add(w.dropLast(1) to "ed"); c.add(w.dropLast(2) to "ed"); if (w.length > 4 && w[w.length - 3] == w[w.length - 4]) c.add(w.dropLast(3) to "ed") }
        if (w.endsWith("ing")) { c.add(w.dropLast(3) to "ing"); c.add(w.dropLast(3) + "e" to "ing"); if (w.length > 5 && w[w.length - 4] == w[w.length - 5]) c.add(w.dropLast(4) to "ing") }
        return c.firstOrNull { ok(it.first) }
    }
}
