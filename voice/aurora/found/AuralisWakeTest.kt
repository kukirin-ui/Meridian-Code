// found: clean-meridian@5cc46d7 tests/auralis/AuralisWakeTest.kt, whole file (lines 1-21)
/* Auralis D: which sentences are said to Aurora (AuralisWake.addressed), on what the recognizer really wrote for Kokoro
   speech (tests: the sherpa desk run; the false wake is the one the spotter made in 4.3 minutes of other speech). */
import com.meridian.core.auralis.AuralisAddress as AuralisWake

object AuralisWakeTest { @JvmStatic fun main(a: Array<String>) {
    var fails = 0
    fun ok(c: Boolean, n: String) { println((if (c) "ok   " else "FAIL ") + n); if (!c) fails++ }
    val said = listOf("AURORA OPENED GAMING", "AURORA WHAT TIME IS IT", "O K AURORA READ THE BRIEFS", "AURORA STAR", "AURORAS", "HE AURORA HOW HOT IS THE PHONE")
    for (t in said) ok(AuralisWake.addressed(-1, 1000, 3000, -1, t, false), "begins with her name: $t")
    ok(AuralisWake.addressed(2000, 1000, 3000, -1, "OPEN GAMING AURORA", false), "her name at the end, heard by the spotter")
    ok(!AuralisWake.addressed(-1, 1000, 3000, -1, "OPEN GAMING AURORA", false), "at the end without the spotter: not taken (it might be about her)")
    val notSaid = listOf("THE AURORE OF THE ROOM WAS CALM", "WE FLEW TO EUROPE IN THE MORNING", "SHE WAS A ROWER ON THE RIVER", "I'LL CALL HER OR A FRIEND TO MORROW", "OUR AURAL EXAM IS ON MONDAY", "OPEN THE GAMING AP AND START THE LAST LEVEL")
    for (t in notSaid) ok(!AuralisWake.addressed(-1, 1000, 3000, -1, t, false), "not to her: $t")
    ok(!AuralisWake.addressed(168500, 165000, 171000, -1, "AND DORA WENT TO THESE STORE FOR BREAD AND MILK LAURA AND DORA WENT TO THE STORE FOR BREAD AND MILK", false), "the spotter's false wake is not acted on")
    ok(AuralisWake.alone("HEY AURORA") && AuralisWake.alone("AURORA") && !AuralisWake.alone("AURORA OPEN GAMING"), "her name alone")
    ok(AuralisWake.addressed(-1, 10000, 12000, 6000, "OPEN GAMING", false), "the sentence after her name alone (within 8 s)")
    ok(!AuralisWake.addressed(-1, 20000, 22000, 6000, "OPEN GAMING", false), "but not later")
    ok(AuralisWake.addressed(-1, 1000, 3000, -1, "OPEN GAMING", true), "push to talk")
    println(if (fails == 0) "all passed" else "$fails failed"); if (fails > 0) kotlin.system.exitProcess(1)
} }
