// found: clean-meridian@5cc46d7 tests/auralis/AuralisLogicTest.kt, whole file (lines 1-90)
/* Auralis's pure logic (apps/core/.../auralis: Dsp.kt, SpeechGate.kt, Learning.kt) on real speech, off the phone.
   Run: sh tests/auralis/run.sh   (kotlinc; the recordings are made by tests/auralis/make_audio.py with Kokoro)
   Pitch on known tones; silence and noise are no speech; turns found where they are, a pause inside a sentence does not
   end the turn; clipped recordings are rejected with the reason; one sitting never changes identity; sessions that agree
   do; what is proposed follows your pauses; another voice is noted as drift and changes nothing; rollback and reset. */
import com.meridian.core.auralis.*
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

var fails = 0
fun ok(c: Boolean, n: String, x: Any? = null) { println((if (c) "ok   " else "FAIL ") + n + (if (!c && x != null) "  | $x" else "")); if (!c) fails++ }

fun wav(path: String): FloatArray {
    val b = File(path).readBytes(); var i = 12; var data = 0; var len = 0
    while (i < b.size - 8) { val id = String(b, i, 4); val sz = ByteBuffer.wrap(b, i + 4, 4).order(ByteOrder.LITTLE_ENDIAN).int; if (id == "data") { data = i + 8; len = sz; break }; i += 8 + sz }
    val bb = ByteBuffer.wrap(b, data, len).order(ByteOrder.LITTLE_ENDIAN)
    return FloatArray(len / 2) { bb.short / 32768f }
}

/* the capture lane, as on the phone: 20 ms frames through the analyzer and the speech gate */
fun turns(x: FloatArray, gate: SpeechGate = SpeechGate()): Pair<List<SpeechGate.Turn>, SpeechGate> {
    val a = Analyzer(); val out = ArrayList<SpeechGate.Turn>()
    var i = 0; var t = 0L
    while (i + 320 <= x.size) { val e = gate.feed(a.analyze(x.copyOfRange(i, i + 320), t)); if (e is SpeechGate.Event.End) out.add(e.turn); i += 320; t += 20 }
    gate.flush(t)?.let { if (it is SpeechGate.Event.End) out.add(it.turn) }
    return out to gate
}

fun main(args: Array<String>) {
    val dir = args.getOrElse(0) { "/tmp/aurtest" }

    /* pitch on known tones */
    for (f in listOf(90, 120, 220)) {
        val x = wav("$dir/sine$f.wav"); val a = Analyzer(); var last: Frame? = null
        var i = 0; while (i + 320 <= 16000) { last = a.analyze(x.copyOfRange(i, i + 320), i / 16L); i += 320 }
        val hz = last!!.pitchHz ?: 0f
        ok(abs(hz - f) / f < 0.02f, "pitch of a $f Hz tone within 2 %", hz)
    }
    ok(turns(FloatArray(16000 * 3)).first.isEmpty(), "silence is no speech")
    ok(turns(wav("$dir/noise.wav")).first.isEmpty(), "steady noise is no speech")

    /* turns of real speech: 6 per recording, each with a short pause inside */
    val (t0, g0) = turns(wav("$dir/adam0.wav"))
    ok(t0.size == 6, "six turns found in six turns of speech", t0.map { it.ms })
    ok(t0.all { it.pausesMs.isNotEmpty() }, "the pause inside each sentence is measured, not taken as the end", t0.map { it.pausesMs })
    val sum0 = t0.map { TurnMeasure.summarise(it, g0.floor) }
    ok(sum0.all { it.decision == Decision.ACCEPT }, "clean speech is accepted", sum0.map { it.decision.name + it.reasons })
    ok(sum0.all { it.pitchSt != null && it.pitchSt!! in -4f..12f }, "a male voice's pitch, in semitones from 100 Hz", sum0.map { it.pitchSt })

    val (tc, gc) = turns(wav("$dir/clipped.wav"))
    val sc = tc.map { TurnMeasure.summarise(it, gc.floor) }
    ok(sc.isNotEmpty() && sc.all { it.decision == Decision.REJECT && "CLIPPED" in it.reasons }, "clipped speech is rejected, with the reason", sc.map { it.reasons })

    /* learning: one sitting changes nothing; sessions that agree are promoted */
    val L = Learner(minVoicedMin = 0.1f); var at = 1000L   // the test sittings are 39 s; on the phone a sitting needs 1.5 voiced minutes
    fun sit(name: String): SessionSummary? { val (ts, g) = turns(wav("$dir/$name.wav")); ts.forEach { L.observe(TurnMeasure.summarise(it, g.floor)) }; at += 86_400_000; return L.finishSession(at) }
    sit("adam0")
    ok(L.profile.identity.isEmpty() && L.profile.revision == 0, "after one sitting nothing is learned as identity")
    sit("clipped")
    ok(L.profile.sessions.size == 1 && L.ledger.any { it.type == "SAMPLE_REJECTED" && "CLIPPED" in it.detail }, "a sitting of rejected turns is no session; each rejection is in the ledger")
    sit("adam1"); sit("adam2")
    ok(L.profile.revision == 1 && L.profile.identity.containsKey(Feature.PITCH_ST) && L.profile.identity.containsKey(Feature.PAUSE_P85_MS), "three sittings that agree: promoted to identity, revision 1", L.ledger.takeLast(3))
    val pr = L.proposals()
    val p85 = L.profile.identity[Feature.PAUSE_P85_MS]!!.median
    ok(pr.any { it.key == "endSilenceMs" && it.value in 450..1400 && abs(it.value - (p85 + 250)) <= 10 }, "a proposal: wait a little longer than your own pauses (${p85.toInt()} ms + 250)", pr)
    ok(L.profile.applied.isEmpty(), "nothing applied until approved")
    L.approve("endSilenceMs", pr.first { it.key == "endSilenceMs" }.value, at)
    ok(L.profile.applied["endSilenceMs"] != null && L.ledger.last().type == "PARAMETER_APPLIED", "approved: applied and written in the ledger")

    /* another voice: noted as drift, identity untouched */
    val before = L.profile.identity[Feature.PITCH_ST]!!.median
    sit("bella")
    ok(L.ledger.any { it.type == "DRIFT_DETECTED" && "pitch" in it.detail }, "another voice is noted as drift", L.ledger.filter { it.type == "DRIFT_DETECTED" })
    ok(abs(L.profile.identity[Feature.PITCH_ST]!!.median - before) < 1.5f, "and does not rewrite what was learned")

    /* back and reset */
    val rev = L.profile.revision
    ok(L.rollback(1, at) && L.profile.applied.isEmpty() && L.profile.revision == rev + 1, "rollback to revision 1: the approved setting is gone again, as a new revision")
    L.reset(at); ok(L.profile.identity.isEmpty() && L.ledger.last().type == "RESET", "reset removes everything learned")

    /* the learned wait is used by the gate */
    val (t3, _) = turns(wav("$dir/adam3.wav"), SpeechGate(endSilenceMs = 200))
    ok(t3.size > 6, "with too short a wait, sentences are cut at their pauses (why the wait is learned)", t3.size)

    println(if (fails == 0) "all passed" else "$fails failed")
    if (fails > 0) kotlin.system.exitProcess(1)
}
