// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/SpeechGate.kt, whole file (lines 1-79)
package com.meridian.core.auralis

import kotlin.math.max
import kotlin.math.min

/*
 * Auralis: where speech starts and where a turn ends. Pure Kotlin.
 * The noise floor follows the room (it moves only while nobody speaks); speech is a clear rise above it that also sounds
 * like a voice (pitch found, or a spectrum that is not flat noise), for at least ONSET frames. A turn ends after
 * endSilenceMs of quiet: the learned profile sets it from how long your own pauses inside a sentence are, so you are not
 * cut off mid-thought and do not wait for nothing. Pauses inside a turn are measured and handed to learning.
 */
class SpeechGate(
    var endSilenceMs: Int = 700,
    var riseDb: Float = 10f,
    private val frameMs: Int = 20,
    private val onsetFrames: Int = 3,
    private val minTurnMs: Int = 250
) {
    sealed class Event {
        data class Start(val atMs: Long) : Event()
        data class End(val turn: Turn) : Event()
        data class Dropped(val atMs: Long, val ms: Int) : Event()   // too short to be a turn (a cough, a knock)
    }

    /** one turn of speech: its frames, the pauses inside it */
    class Turn(val startMs: Long, val frames: List<Frame>, val pausesMs: List<Int>, val endMs: Long) {
        val ms: Int get() = (endMs - startMs).toInt()
    }

    var floor = 0.003f; private set
    var speaking = false; private set
    private var above = 0
    private var quietMs = 0
    private var startMs = 0L
    private val frames = ArrayList<Frame>(512)
    private val pending = ArrayList<Frame>(8)
    private val pauses = ArrayList<Int>()

    private fun factor(): Float = Math.pow(10.0, riseDb / 20.0).toFloat()
    private fun voiceLike(f: Frame): Boolean = f.pitchHz != null || (f.flatness != null && f.flatness < 0.35f)

    fun feed(f: Frame): Event? {
        val loud = f.rms > floor * factor() && f.rms > 0.006f
        if (!speaking) {
            /* the floor follows the room: down fast, up slowly, only while nobody speaks */
            floor = if (f.rms < floor) floor * 0.9f + f.rms * 0.1f else floor * 0.995f + f.rms * 0.005f
            floor = max(0.0008f, min(floor, 0.05f))
            if (loud && voiceLike(f)) { above++; pending.add(f) } else { above = 0; pending.clear() }
            if (above >= onsetFrames) {
                speaking = true; startMs = pending.first().atMs; frames.clear(); frames.addAll(pending); pending.clear(); pauses.clear(); quietMs = 0
                return Event.Start(startMs)
            }
            return null
        }
        frames.add(f)
        if (loud) {
            if (quietMs in 120 until endSilenceMs) pauses.add(quietMs)   // a pause inside the turn, not its end
            quietMs = 0
            return null
        }
        quietMs += frameMs
        if (quietMs < endSilenceMs) return null
        speaking = false; above = 0
        val endMs = f.atMs - quietMs + frameMs
        val kept = frames.filter { it.atMs <= endMs }
        val ms = (endMs - startMs).toInt()
        return if (ms < minTurnMs) Event.Dropped(startMs, ms) else Event.End(Turn(startMs, kept, ArrayList(pauses), endMs))
    }

    /** push to talk let go: the turn ends now, whatever the silence */
    fun flush(atMs: Long): Event? {
        if (!speaking) return null
        speaking = false; above = 0
        val ms = (atMs - startMs).toInt()
        return if (ms < minTurnMs) Event.Dropped(startMs, ms) else Event.End(Turn(startMs, ArrayList(frames), ArrayList(pauses), atMs))
    }
}
