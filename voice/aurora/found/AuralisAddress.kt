// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisAddress.kt, whole file (lines 1-34)
package com.meridian.core.auralis

/* Auralis D: which sentences are said to Aurora (pure logic; AuralisWake uses it, tests/auralis tests it). */
object AuralisAddress {
    fun lev(a: String, b: String): Int {
        var d = IntArray(b.length + 1) { it }
        for (i in 1..a.length) { val n = IntArray(b.length + 1); n[0] = i; for (j in 1..b.length) n[j] = minOf(d[j] + 1, n[j - 1] + 1, d[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1); d = n }
        return d[b.length]
    }
    private fun words(t: String) = t.lowercase().replace("'", "").split(Regex("[^a-z]+")).filter { it.isNotEmpty() }
    /** how close the sentence comes to "aurora": the nearest word, or two words heard as one ("a rora") */
    fun near(text: String): Int {
        val w = words(text); val c = w + w.zipWithNext { a, b -> a + b }
        return c.filter { it.length >= 4 }.minOfOrNull { lev(it, "aurora") } ?: 9
    }
    /** the sentence begins with her name (after hey / ok, if said): "Aurora, open gaming" */
    fun begins(text: String): Boolean {
        var w = words(text); if (w.size >= 2 && w[0] == "o" && w[1] == "k") w = listOf("ok") + w.drop(2)
        if (w.isNotEmpty() && w[0] in setOf("hey", "he", "hi", "ok", "okay")) w = w.drop(1)   /* "hey" is often written "he" */
        return w.isNotEmpty() && w[0].length >= 4 && lev(w[0], "aurora") <= 1
    }
    /** only her name ("Aurora", "hey Aurora"): she answers, and the next sentence is for her */
    fun alone(text: String) = begins(text) && words(text).filter { it !in setOf("hey", "he", "hi", "ok", "okay", "o", "k") }.size == 1
    /**
     * Is a sentence (capture-lane times, ms) said to her? Push to talk; or it begins with her name; or the spotter heard
     * her name in it (or just before) and the recognizer heard a word close to it; or it starts within 8 s after her
     * name said alone. The recognizer's check is why a false wake (1 in 4.3 minutes of other speech, measured) is not
     * acted on: its sentence holds no word close to "aurora".
     */
    fun addressed(wakeAt: Long, startMs: Long, endMs: Long, aloneEnd: Long, text: String, ptt: Boolean): Boolean =
        ptt || begins(text) || (wakeAt >= 0 && wakeAt in (startMs - 1500)..endMs && near(text) <= 2) ||
            (aloneEnd >= 0 && startMs - aloneEnd in 0..8000)
}
