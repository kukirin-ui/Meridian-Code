// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisText.kt, whole file (lines 1-109)
package com.meridian.core.auralis

/*
 * Auralis C: text made sayable for Kokoro in Core. sherpa-onnx's Kokoro reads English only through its word list
 * (lexicon) and silently drops every word it does not have: "25", "3:40", "92%", "NullCloud", "Alen's" would vanish.
 * So before a sentence is spoken: numbers, times, percentages and signs become words; words she was taught (Alen,
 * Aurora, ...) are kept; joined words are split into words she knows (NullCloud: null cloud); what is left is spelled.
 * Pure logic, no Android: tests/auralis runs it against the real word list.
 */
object AuralisText {
    private val ONES = arrayOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
        "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen")
    private val TENS = arrayOf("", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
    private val ORD = mapOf("one" to "first", "two" to "second", "three" to "third", "five" to "fifth", "eight" to "eighth", "nine" to "ninth", "twelve" to "twelfth")

    fun number(n: Long): String {
        if (n < 0) return "minus " + number(-n)
        if (n < 20) return ONES[n.toInt()]
        if (n < 100) return TENS[(n / 10).toInt()] + if (n % 10 != 0L) " " + ONES[(n % 10).toInt()] else ""
        if (n < 1000) return ONES[(n / 100).toInt()] + " hundred" + if (n % 100 != 0L) " " + number(n % 100) else ""
        for ((size, name) in listOf(1_000_000_000_000L to "trillion", 1_000_000_000L to "billion", 1_000_000L to "million", 1000L to "thousand"))
            if (n >= size) return number(n / size) + " " + name + if (n % size != 0L) " " + number(n % size) else ""
        return n.toString()
    }

    fun ordinal(n: Long): String {
        val w = number(n); val i = w.lastIndexOf(' '); val last = w.substring(i + 1)
        val o = ORD[last] ?: if (last.endsWith("y")) last.dropLast(1) + "ieth" else last + "th"
        return w.substring(0, i + 1) + o
    }

    /** 2026 as a year: twenty twenty six; 1905: nineteen oh five; 2000: two thousand */
    fun year(n: Int): String {
        if (n % 1000 == 0 || n in 2000..2009) return number(n.toLong())
        val hi = n / 100; val lo = n % 100
        return number(hi.toLong()) + " " + (if (lo == 0) "hundred" else if (lo < 10) "oh " + number(lo.toLong()) else number(lo.toLong()))
    }

    private fun digits(s: String) = s.map { if (it.isDigit()) ONES[it - '0'] else "" }.filter { it.isNotEmpty() }.joinToString(" ")

    /** numbers and signs to words; the words themselves are left for [words] */
    fun normalise(text: String): String {
        var t = " " + text.replace('’', '\'').replace('‘', '\'') + " "
        t = t.replace(Regex("(?i)\\bC\\+\\+"), " c plus plus ").replace(Regex("(?i)\\bllama\\.cpp\\b"), " llama c p p ")
        t = t.replace(Regex("(\\d)\\s*%"), "$1 percent ").replace("&", " and ").replace("@", " at ").replace("#", " number ")
        t = t.replace(Regex("(?<=\\s)\\+(\\d)"), "plus $1").replace(Regex("(\\d)\\s*°\\s*C\\b"), "$1 degrees").replace("°", " degrees ")
        /* times: 3:40, 14:05, 9:00 */
        t = Regex("\\b(\\d{1,2}):(\\d{2})\\b").replace(t) { m ->
            val h = m.groupValues[1].toInt(); val mm = m.groupValues[2].toInt()
            if (h > 24 || mm > 59) m.value else " " + number(h.toLong()) + " " + (if (mm == 0) "o'clock" else if (mm < 10) "oh " + number(mm.toLong()) else number(mm.toLong())) + " "
        }
        /* ordinals: 1st 22nd 3rd 4th */
        t = Regex("\\b(\\d{1,9})(st|nd|rd|th)\\b", RegexOption.IGNORE_CASE).replace(t) { m -> " " + ordinal(m.groupValues[1].toLong()) + " " }
        /* versions and long digit runs: 3.0.00 / 192.168.1.1 read digit groups */
        t = Regex("(?<![\\d.])\\d+(\\.\\d+){2,}\\b").replace(t) { m -> " " + m.value.split('.').joinToString(" point ") { if (it.length > 1 && it.startsWith("0")) digits(it) else number(it.toLong()) } + " " }
        /* decimals: 2.5 -> two point five */
        t = Regex("\\b(\\d+)\\.(\\d+)\\b").replace(t) { m -> " " + number(m.groupValues[1].toLong()) + " point " + digits(m.groupValues[2]) + " " }
        /* 1,250 -> 1250 */
        t = Regex("\\b(\\d{1,3})(,\\d{3})+\\b").replace(t) { m -> " " + number(m.value.replace(",", "").toLong()) + " " }   /* written with commas: never a year */
        /* 4B, 8080x, 2k: the number, then its letters */
        t = Regex("\\b(\\d+)([kK])\\b").replace(t) { m -> " " + number(m.groupValues[1].toLong()) + " thousand " }
        t = Regex("\\b(\\d+)([A-Za-z]+)\\b").replace(t) { m -> " " + m.groupValues[1] + " " + m.groupValues[2] + " " }
        t = Regex("\\b([A-Za-z]+)(\\d+)\\b").replace(t) { m -> " " + m.groupValues[1] + " " + m.groupValues[2] + " " }
        /* plain numbers: a four-digit one from 1100 to 2099 reads as a year; very long ones digit by digit */
        t = Regex("\\b\\d+\\b").replace(t) { m ->
            val s = m.value
            if (s.length > 12) " " + digits(s) + " "
            else if (s.length > 1 && s.startsWith("0")) " " + digits(s) + " "
            else { val n = s.toLong(); " " + (if (s.length == 4 && n in 1100..2099 && n % 100 != 0L) year(n.toInt()) else number(n)) + " " }
        }
        /* units after a number (now words): 2.5 GB, 300 ms */
        val units = mapOf("TB" to "terabytes", "GB" to "gigabytes", "MB" to "megabytes", "KB" to "kilobytes", "ms" to "milliseconds", "GHz" to "gigahertz", "MHz" to "megahertz", "fps" to "frames per second", "mAh" to "milliamp hours")
        t = Regex("\\b(TB|GB|MB|KB|ms|GHz|MHz|fps|mAh)\\b").replace(t) { m -> units[m.value] ?: m.value }
        t = t.replace(Regex("(?<=\\w)/(?=\\w)"), " slash ").replace(Regex("(?<=\\w)_(?=\\w)"), " ")
        return t.replace(Regex("[ \\t]+"), " ").trim()
    }

    /** one word she cannot say as it is: into words she knows, or spelled. Fewest pieces win; a piece is at least 2 letters. */
    fun split(w: String, known: (String) -> Boolean): List<String> {
        val s = w.lowercase(); val n = s.length
        val best = arrayOfNulls<List<String>>(n + 1); best[0] = emptyList()
        for (i in 0 until n) {
            val b = best[i] ?: continue
            for (j in minOf(n, i + 20) downTo i + 2) {
                val p = s.substring(i, j)
                if (known(p) && (best[j] == null || best[j]!!.size > b.size + 1)) best[j] = b + p
            }
        }
        return best[n] ?: s.filter { it.isLetter() }.map { it.toString() }
    }

    /** the whole sentence, every word one she can say: known words as they are, the rest split or spelled */
    fun sayable(text: String, known: (String) -> Boolean): String {
        val t = normalise(text)
        return Regex("\\p{L}[\\p{L}']*").replace(t) { m ->
            val w = m.value; val low = w.lowercase().trimEnd('\'')
            when {
                known(low) -> w
                /* NullCloud, ParallelDiag: the parts first */
                Regex("[a-z][A-Z]").containsMatchIn(w) -> w.replace(Regex("(?<=[a-z])(?=[A-Z])"), " ").split(" ").joinToString(" ") { part -> if (known(part.lowercase())) part else split(part, known).joinToString(" ") }
                /* an acronym she does not know (OOM, ANR): its letters */
                w.length in 2..5 && w.all { it.isUpperCase() } -> w.lowercase().toList().joinToString(" ")
                low.endsWith("'s") && known(low.dropLast(2)) -> low.dropLast(2) + " " + "s"
                else -> split(low, known).joinToString(" ")
            }
        }
    }
}
