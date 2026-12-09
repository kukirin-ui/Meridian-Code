// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisService.kt, whole file (lines 1-210)
package com.meridian.core.auralis

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import kotlin.math.log10
import kotlin.math.max

/*
 * Auralis (3.0.00): Aurora's ears, in Core. A foreground service of the microphone type: Android lets an app hear in the
 * background only this way, and shows its microphone dot all the time it hears (no app may hide it). It runs only while
 * you have turned it on; Stop in its notification, or in Core, ends it and frees the microphone at once.
 *
 * Two lanes, as the design asks: the capture lane reads 20 ms frames and measures them (cheap, no allocation per sample,
 * no disk); turns are handed to the analysis lane (a single thread) for the quality gate, learning and saving.
 * The microphone uses Android's voice-communication source with its echo canceller and noise suppressor where the phone
 * has them, so Aurora's own voice from the speaker is not taken for yours (step C).
 * The sound of a turn is kept in memory only until the turn is handed on (to recognition, step B); it is never written.
 */
class AuralisService : Service() {
    companion object {
        const val RATE = 16000
        const val FRAME = 320
        private const val NOTE = 7311
        @Volatile var self: AuralisService? = null; private set
        fun running() = self != null
        /** turns go to these (recognition, step B): the measured turn and its sound, 16 kHz mono */
        val turnListeners = java.util.concurrent.CopyOnWriteArrayList<(SpeechGate.Turn, FloatArray) -> Unit>()
        /** every frame, for the wake word (step D) and for interrupting her (step C) */
        val frameListeners = java.util.concurrent.CopyOnWriteArrayList<(FloatArray, Frame, Boolean) -> Unit>()
        /** step C sets this while Aurora speaks: turns heard then are marked (echo) and not learned from */
        @Volatile var speaking = false
    }

    @Volatile private var on = false
    private var thread: Thread? = null
    private val work = java.util.concurrent.Executors.newSingleThreadExecutor()
    val learner = Learner()
    /** step B: speech to text, when its models are on the phone */
    var ears: AuralisEars? = null; private set
    /** step D: the wake word */
    var wake: AuralisWake? = null; private set
    @Volatile var learning = true
    @Volatile var level = -90f; private set
    @Volatile var floorDb = -90f; private set
    @Volatile var inTurn = false; private set
    @Volatile var lastTurn: TurnSummary? = null; private set
    @Volatile var aec = false; private set
    @Volatile var ptt = false
    private var lastPub = 0L
    var gate = SpeechGate(); private set
    private var startedAt = 0L

    override fun onBind(i: Intent?): IBinder? = null

    override fun onCreate() { super.onCreate(); self = this; AuralisStore.load(this, learner); applyLearned(); learning = prefs().getBoolean("learning", true); ears = AuralisEars(this).also { it.attach() }; wake = AuralisWake(this).also { it.attach() } }

    private fun prefs() = getSharedPreferences("auralis", Context.MODE_PRIVATE)

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        if (i?.getStringExtra("op") == "stop") { stopAll(); return START_NOT_STICKY }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { Log.w("Auralis", "no microphone permission"); stopSelf(); return START_NOT_STICKY }
        try {
            startForeground(NOTE, note("Aurora is listening"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } catch (t: Throwable) { Log.w("Auralis", "foreground refused: $t"); stopSelf(); return START_NOT_STICKY }
        if (!on) begin()
        /* 3.0.15: listening is what you want until you tap Stop (AuralisKeep brings it back after an update or a restart);
           models downloaded while she was listening are taken now (load() does nothing when they are already loaded) */
        AuralisKeep.setWanted(this, true)
        ears?.load(); wake?.load()
        return START_NOT_STICKY
    }

    override fun onDestroy() { on = false; thread?.join(500); ears?.detach(); ears = null; wake?.detach(); wake = null; finishSession(); work.shutdown(); self = null; publish(true); super.onDestroy() }

    private fun note(text: String): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("auralis", "Aurora's ears", NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getService(this, 1, Intent(this, AuralisService::class.java).putExtra("op", "stop"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return Notification.Builder(this, "auralis").setSmallIcon(app.meridian.core.R.drawable.ic_stat_meridian).setContentTitle("Aurora").setContentText(text)
            .setOngoing(true).setOnlyAlertOnce(true).addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "Stop listening", stop).build()).build()
    }

    /** the learned settings you approved, used by the speech gate */
    fun applyLearned() {
        learner.profile.applied["endSilenceMs"]?.let { gate.endSilenceMs = it }
        learner.profile.applied["riseDb"]?.let { gate.riseDb = it.toFloat() }
    }

    private fun begin() {
        on = true; startedAt = System.currentTimeMillis()
        thread = Thread({ capture() }, "auralis-capture").apply { priority = Thread.MAX_PRIORITY; start() }
    }

    private fun capture() {
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO)
        val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try { AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, max(min, FRAME * 2 * 16)) }
            catch (t: SecurityException) { Log.w("Auralis", "microphone refused: $t"); on = false; return }
        if (rec.state != AudioRecord.STATE_INITIALIZED) { Log.w("Auralis", "microphone did not start"); rec.release(); on = false; stopSelf(); return }
        var ec: AcousticEchoCanceler? = null; var ns: NoiseSuppressor? = null
        try { if (AcousticEchoCanceler.isAvailable()) ec = AcousticEchoCanceler.create(rec.audioSessionId)?.apply { enabled = true } } catch (t: Throwable) { }
        try { if (NoiseSuppressor.isAvailable()) ns = NoiseSuppressor.create(rec.audioSessionId)?.apply { enabled = true } } catch (t: Throwable) { }
        /* 3.0.10: Android's own gain control where the phone has it, and Core's (InputGain) after it */
        var agc: android.media.audiofx.AutomaticGainControl? = null
        try { if (android.media.audiofx.AutomaticGainControl.isAvailable()) agc = android.media.audiofx.AutomaticGainControl.create(rec.audioSessionId)?.apply { enabled = true } } catch (t: Throwable) { }
        val inGain = InputGain()
        aec = ec?.enabled == true
        val analyzer = Analyzer(RATE, FRAME)
        val raw = ShortArray(FRAME); val x = FloatArray(FRAME)
        val turnPcm = FloatArray(RATE * 30); var pcmLen = 0   // the sound of the turn being spoken: at most 30 s, in memory only
        val pre = FloatArray(FRAME * 4); var preLen = 0          // the frames just before speech started (its first sound)
        rec.startRecording()
        val t0 = SystemClock.elapsedRealtime()
        try {
            while (on) {
                var n = 0
                while (n < FRAME && on) { val k = rec.read(raw, n, FRAME - n); if (k <= 0) { SystemClock.sleep(5); break }; n += k }
                if (n < FRAME) continue
                for (i in 0 until FRAME) x[i] = raw[i] / 32768f
                val rawRms = inGain.apply(x)   /* what the microphone gave, then brought to a speaking level */
                val at = SystemClock.elapsedRealtime() - t0
                micDb = 20f * log10(max(rawRms, 1e-6f)); gainDb = 20f * log10(inGain.gain)
                if (micDb > peakDb || at - peakAt > 3000) { peakDb = micDb; peakAt = at }
                val f = analyzer.analyze(x, at)
                level = 20f * log10(max(f.rms, 1e-6f)); floorDb = 20f * log10(max(gate.floor, 1e-6f))
                val wasIn = gate.speaking
                var ev = gate.feed(f)
                if (flushReq) { flushReq = false; if (ev == null) ev = gate.flush(at) }   /* push to talk let go: the turn ends now (here, on the capture lane) */
                if (gate.speaking || ev is SpeechGate.Event.End) {
                    if (!wasIn) { System.arraycopy(pre, 0, turnPcm, 0, preLen); pcmLen = preLen }
                    if (pcmLen + FRAME <= turnPcm.size) { System.arraycopy(x, 0, turnPcm, pcmLen, FRAME); pcmLen += FRAME }
                } else {
                    if (preLen + FRAME > pre.size) { System.arraycopy(pre, FRAME, pre, 0, pre.size - FRAME); preLen -= FRAME }
                    System.arraycopy(x, 0, pre, preLen, FRAME); preLen += FRAME
                }
                inTurn = gate.speaking
                for (l in frameListeners) try { l(x, f, gate.speaking) } catch (t: Throwable) { }
                if (ev is SpeechGate.Event.End) { val pcm = turnPcm.copyOf(pcmLen); pcmLen = 0; handOn(ev.turn, pcm) }
                publish(false)
            }
        } finally {
            try { rec.stop() } catch (t: Throwable) { }
            rec.release(); try { ec?.release() } catch (t: Throwable) { }; try { ns?.release() } catch (t: Throwable) { }; try { agc?.release() } catch (t: Throwable) { }
        }
    }

    @Volatile private var flushReq = false
    /* the microphone itself, before the gain: its level now, the loudest of the last 3 s, and the gain used (dB) */
    @Volatile private var micDb = -120f; @Volatile private var peakDb = -120f
    /** the gain Core adds to the microphone now (dB): barge-in measures without it */
    @Volatile var gainDb = 0f; private set
    private var peakAt = 0L
    /** push to talk let go: the capture lane ends the turn at its next frame (the gate is only touched on that lane) */
    fun releasePtt() { ptt = false; flushReq = true }

    private fun handOn(t: SpeechGate.Turn, pcm: FloatArray) {
        val echo = speaking; val floor = gate.floor
        work.execute {
            val s = TurnMeasure.summarise(t, floor, echo = echo)
            lastTurn = s
            if (learning) synchronized(learner) { learner.observe(s); if (learner.ledger.size % 10 == 0) AuralisStore.save(this, learner) }
            for (l in turnListeners) try { l(t, pcm) } catch (e: Throwable) { }
            publish(true)
        }
    }

    fun finishSession() {
        work.execute { synchronized(learner) { if (learning && learner.pendingTurns > 0) learner.finishSession(System.currentTimeMillis()); AuralisStore.save(this, learner) }; applyLearned(); publish(true) }
    }

    /** your Stop (Core, the Voice studio, the notification): the ears stay off until you start them again */
    fun stopAll() { AuralisKeep.setWanted(this, false); on = false; finishSession(); try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (t: Throwable) { }; stopSelf() }

    fun turnLearning(v: Boolean) { learning = v; prefs().edit().putBoolean("learning", v).apply(); publish(true) }

    /** what the pages show, kept in Core's shared data (auralis/state), at most four times a second */
    fun publish(force: Boolean) {
        val now = System.currentTimeMillis(); if (!force && now - lastPub < 250) return; lastPub = now
        Auralis.put(this, "state", Auralis.state(this).toString())
    }

    fun stateJson(): JSONObject {
        val t = lastTurn
        return JSONObject().put("on", on).put("wanted", AuralisKeep.wanted(this)).put("hearing", inTurn).put("level", level.toDouble()).put("floor", floorDb.toDouble()).put("learning", learning)
            .put("echoCanceller", aec).put("mic", micDb.toDouble()).put("micPeak3s", peakDb.toDouble()).put("gainDb", gainDb.toDouble()).put("endSilenceMs", gate.endSilenceMs).put("riseDb", gate.riseDb.toDouble()).put("pending", learner.pendingTurns)
            .put("revision", learner.profile.revision).put("since", startedAt)
            .put("ears", ears?.stateJson() ?: JSONObject.NULL)
            .put("wake", JSONObject().put("status", wake?.status ?: "off").put("on", AuralisWake.on(this)).put("high", AuralisWake.high(this)))
            .put("lastTurn", if (t == null) JSONObject.NULL else JSONObject().put("at", t.atMs).put("ms", t.ms).put("decision", t.decision.name).put("reasons", org.json.JSONArray(t.reasons))
                .put("pitchSt", t.pitchSt?.toDouble() ?: JSONObject.NULL).put("snrDb", t.snrDb.toDouble()).put("voiced", t.voicedRatio.toDouble()))
    }
}
