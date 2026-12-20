package com.meridian.core.auralis;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.os.IBinder;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import meridian.kernel.rust.RustCore;
import meridian.voice.aurora.Dsp;
import meridian.voice.aurora.SpeechGate;
import meridian.voice.aurora.TurnJson;

/**
 * Aurora's ears, in Core. A foreground service of the microphone type: Android lets an app hear in the background only this
 * way, and shows its microphone dot all the time it hears. It runs only while you have turned it on; Stop in its
 * notification, or in Core, ends it and frees the microphone at once.
 *
 * Two lanes: the capture lane reads 20 ms frames and measures them (cheap, no disk); turns are handed to the analysis lane
 * (a single thread) for the quality gate, learning and saving. The microphone uses Android's voice-communication source with
 * its echo canceller and noise suppressor where the phone has them, so Aurora's own voice from the speaker is not taken for
 * yours. The sound of a turn is kept in memory only until the turn is handed on; it is never written. The old AuralisService.kt.
 */
public class AuralisService extends Service {
    public static final int RATE = 16000, FRAME = 320;
    static final int NOTE = 7311;
    public static volatile AuralisService self;
    public static boolean running() { return self != null; }

    /** a turn: the measured turn and its sound, 16 kHz mono */
    public interface TurnListener { void turn(SpeechGate.Turn t, float[] pcm); }
    /** every frame: its samples, its measurements, whether someone speaks */
    public interface FrameListener { void frame(float[] x, Dsp.Frame f, boolean speaking); }
    public static final CopyOnWriteArrayList<TurnListener> turnListeners = new CopyOnWriteArrayList<>();
    public static final CopyOnWriteArrayList<FrameListener> frameListeners = new CopyOnWriteArrayList<>();
    /** set while Aurora speaks: turns heard then are marked (echo) and not learned from */
    public static volatile boolean speaking;
    /** the wake word's share of the capture frames (voice/wake: AuralisWake.feed) */
    private FrameListener wakeFrames;

    private volatile boolean on;
    private volatile long micLeaseId = 0L;
    private Thread thread;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    /** what Aurora learned of your voice (kernel/rust), from state.json; opened in onCreate, closed on the analysis lane when the service ends */
    public volatile RustCore.Learner learner;
    public AuralisEars ears;
    public AuralisWake wake;
    public volatile boolean learning = true, ptt;
    volatile float level = -90f, floorDb = -90f, micDb = -120f, peakDb = -120f, gainDb = 0f;
    volatile boolean inTurn, aec, flushReq;
    /** the last turn's measurements (the Learning Kernel's summary) */
    volatile JSONObject lastTurn;
    private long lastPub, startedAt, peakAt;
    SpeechGate gate = new SpeechGate();

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate(); learner = AuralisStore.open(this); self = this;
        applyLearned(); learning = prefs().getBoolean("learning", true);
        ears = new AuralisEars(this); ears.attach();
        final Context me = this;
        wake = new AuralisWake(this, new AuralisWake.Host() {
            @Override public boolean ready() { return AuralisModels.ready(me, AuralisModels.WAKE); }
            @Override public String file(String name) { return AuralisModels.file(me, AuralisModels.WAKE, name).getAbsolutePath(); }
            @Override public boolean speaking() { return speaking; }
            @Override public void woke(long wallMs) { Auralis.put(me, "wake", Long.toString(wallMs)); }
        });
        final AuralisWake w = wake;
        frameListeners.add(wakeFrames = (x, f, sp) -> w.feed(x, f.atMs));
        wake.attach();
    }

    android.content.SharedPreferences prefs() { return getSharedPreferences("auralis", Context.MODE_PRIVATE); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && "stop".equals(i.getStringExtra("op"))) { stopAll(); return START_NOT_STICKY; }
        if (!AuralisKeep.enabled(this)) { Log.i("Auralis", "Aurora is off (Core › Aurora): nothing starts"); stopSelf(); return START_NOT_STICKY; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { Log.w("Auralis", "no microphone permission"); stopSelf(); return START_NOT_STICKY; }
        try { startForeground(NOTE, note("Aurora is listening"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE); }
        catch (Throwable t) { Log.w("Auralis", "foreground refused: " + t); stopSelf(); return START_NOT_STICKY; }
        if (micLeaseId == 0L) {
            String[] why = new String[1];
            long lease = com.meridian.core.mem.CoreGovernor.acquire(this, "aurora-mic",
                meridian.hardware.memoryguard.Governor.Rank.AURORA,
                meridian.hardware.memoryguard.Governor.Need.of(128, 1).mic(), false, 0L, why);
            if (lease == 0L) {
                Log.w("Auralis", "Governor held back Aurora microphone: " + why[0]);
                try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) { }
                stopSelf();
                return START_NOT_STICKY;
            }
            micLeaseId = lease;
        }
        if (!on) begin();
        /* listening is what you want until you tap Stop (AuralisKeep brings it back after an update or a restart) */
        AuralisKeep.setWanted(this, true);
        if (ears != null) ears.load(); if (wake != null) wake.load();
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        on = false;
        try { if (thread != null) thread.join(500); } catch (InterruptedException ignored) { }
        if (ears != null) ears.detach(); ears = null; if (wakeFrames != null) frameListeners.remove(wakeFrames); wakeFrames = null; if (wake != null) wake.detach(); wake = null;
        finishSession();
        final RustCore.Learner l = learner;
        work.execute(() -> { synchronized (l) { learner = null; l.close(); } });
        long ml = micLeaseId; micLeaseId = 0L;
        if (ml > 0L) com.meridian.core.mem.CoreGovernor.release(this, ml);
        work.shutdown(); self = null; publish(true); super.onDestroy();
    }

    private Notification note(String text) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("auralis", "Aurora's ears", NotificationManager.IMPORTANCE_LOW));
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, AuralisService.class).putExtra("op", "stop"), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, "auralis").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("Aurora").setContentText(text)
            .setOngoing(true).setOnlyAlertOnce(true).addAction(new Notification.Action.Builder(null, "Stop listening", stop).build()).build();
    }

    /** the learned settings you approved, used by the speech gate */
    public void applyLearned() {
        JSONObject st = status(); if (st == null) return;
        JSONObject ap = st.optJSONObject("applied"); if (ap == null) return;
        if (ap.has("endSilenceMs")) gate.endSilenceMs = ap.optInt("endSilenceMs");
        if (ap.has("riseDb")) gate.riseDb = ap.optInt("riseDb");
    }

    /** the learner's revision, turns waiting, ledger size and applied settings; null once the service has ended */
    JSONObject status() {
        RustCore.Learner l = learner; if (l == null) return null;
        try { synchronized (l) { return learner == l ? new JSONObject(l.call("status", "")) : null; } }
        catch (Exception e) { Log.w("Auralis", "learner status", e); return null; }
    }

    private void begin() {
        on = true; startedAt = System.currentTimeMillis();
        thread = new Thread(this::capture, "auralis-capture"); thread.setPriority(Thread.MAX_PRIORITY); thread.start();
    }

    private static float db(float x) { return 20f * (float) Math.log10(Math.max(x, 1e-6f)); }

    private void capture() {
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO);
        int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec;
        try { rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, FRAME * 2 * 16)); }
        catch (SecurityException t) { Log.w("Auralis", "microphone refused: " + t); on = false; return; }
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) { Log.w("Auralis", "microphone did not start"); rec.release(); on = false; stopSelf(); return; }
        AcousticEchoCanceler ec = null; NoiseSuppressor ns = null; AutomaticGainControl agc = null;
        try { if (AcousticEchoCanceler.isAvailable()) { ec = AcousticEchoCanceler.create(rec.getAudioSessionId()); if (ec != null) ec.setEnabled(true); } } catch (Throwable ignored) { }
        try { if (NoiseSuppressor.isAvailable()) { ns = NoiseSuppressor.create(rec.getAudioSessionId()); if (ns != null) ns.setEnabled(true); } } catch (Throwable ignored) { }
        /* Android's own gain control where the phone has it, and Core's (InputGain) after it */
        try { if (AutomaticGainControl.isAvailable()) { agc = AutomaticGainControl.create(rec.getAudioSessionId()); if (agc != null) agc.setEnabled(true); } } catch (Throwable ignored) { }
        Dsp.InputGain inGain = new Dsp.InputGain();
        aec = ec != null && ec.getEnabled();
        Dsp.Analyzer analyzer = new Dsp.Analyzer(RATE, FRAME);
        short[] raw = new short[FRAME]; float[] x = new float[FRAME];
        float[] turnPcm = new float[RATE * 30]; int pcmLen = 0;   /* the sound of the turn being spoken: at most 30 s, in memory only */
        float[] pre = new float[FRAME * 4]; int preLen = 0;        /* the frames just before speech started (its first sound) */
        rec.startRecording();
        long t0 = SystemClock.elapsedRealtime();
        try {
            while (on) {
                int n = 0;
                while (n < FRAME && on) { int k = rec.read(raw, n, FRAME - n); if (k <= 0) { SystemClock.sleep(5); break; } n += k; }
                if (n < FRAME) continue;
                for (int i = 0; i < FRAME; i++) x[i] = raw[i] / 32768f;
                float rawRms = inGain.apply(x);   /* what the microphone gave, then brought to a speaking level */
                long at = SystemClock.elapsedRealtime() - t0;
                micDb = db(rawRms); gainDb = 20f * (float) Math.log10(inGain.gain());
                if (micDb > peakDb || at - peakAt > 3000) { peakDb = micDb; peakAt = at; }
                Dsp.Frame f = analyzer.analyze(x, at);
                level = db(f.rms); floorDb = db(gate.floor());
                boolean wasIn = gate.speaking();
                SpeechGate.Event ev = gate.feed(f);
                if (flushReq) { flushReq = false; if (ev == null) ev = gate.flush(at); }   /* push to talk let go: the turn ends now */
                boolean end = ev != null && ev.kind == SpeechGate.Event.Kind.END;
                if (gate.speaking() || end) {
                    if (!wasIn) { System.arraycopy(pre, 0, turnPcm, 0, preLen); pcmLen = preLen; }
                    if (pcmLen + FRAME <= turnPcm.length) { System.arraycopy(x, 0, turnPcm, pcmLen, FRAME); pcmLen += FRAME; }
                } else {
                    if (preLen + FRAME > pre.length) { System.arraycopy(pre, FRAME, pre, 0, pre.length - FRAME); preLen -= FRAME; }
                    System.arraycopy(x, 0, pre, preLen, FRAME); preLen += FRAME;
                }
                inTurn = gate.speaking();
                for (FrameListener l : frameListeners) try { l.frame(x, f, gate.speaking()); } catch (Throwable ignored) { }
                if (end) { float[] pcm = java.util.Arrays.copyOf(turnPcm, pcmLen); pcmLen = 0; handOn(ev.turn, pcm); }
                publish(false);
            }
        } finally {
            try { rec.stop(); } catch (Throwable ignored) { }
            rec.release();
            try { if (ec != null) ec.release(); } catch (Throwable ignored) { }
            try { if (ns != null) ns.release(); } catch (Throwable ignored) { }
            try { if (agc != null) agc.release(); } catch (Throwable ignored) { }
        }
    }

    /** the gain Core adds to the microphone now (dB): barge-in measures without it */
    public float gainDb() { return gainDb; }
    public float micDb() { return micDb; }
    /** push to talk let go: the capture lane ends the turn at its next frame (the gate is only touched on that lane) */
    public void releasePtt() { ptt = false; flushReq = true; }

    private void handOn(final SpeechGate.Turn t, final float[] pcm) {
        final boolean echo = speaking; final float floor = gate.floor();
        work.execute(() -> {
            String s = RustCore.call("summarise", TurnJson.summariseArgs(t, floor, echo, false));
            try { lastTurn = new JSONObject(s); } catch (org.json.JSONException e) { Log.w("Auralis", "turn summary", e); }
            final RustCore.Learner rl = learner;
            if (learning && rl != null) synchronized (rl) {
                rl.call("observe", "{\"turn\":" + s + "}");
                try { if (new JSONObject(rl.call("status", "")).getInt("ledger") % 10 == 0) AuralisStore.save(this, rl); } catch (org.json.JSONException e) { Log.w("Auralis", "learner status", e); }
            }
            for (TurnListener l : turnListeners) try { l.turn(t, pcm); } catch (Throwable ignored) { }
            publish(true);
        });
    }

    public void finishSession() {
        try {
            work.execute(() -> {
                final RustCore.Learner l = learner; if (l == null) return;
                synchronized (l) {
                    try { if (learning && new JSONObject(l.call("status", "")).getInt("pending") > 0) l.call("finishSession", "{\"atMs\":" + System.currentTimeMillis() + "}"); }
                    catch (org.json.JSONException e) { Log.w("Auralis", "learner status", e); }
                    AuralisStore.save(this, l);
                }
                applyLearned(); publish(true);
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }

    /** your Stop (Core, the Voice studio, the notification): the ears stay off until you start them again */
    public void stopAll() { AuralisKeep.setWanted(this, false); on = false; long ml = micLeaseId; micLeaseId = 0L; if (ml > 0L) com.meridian.core.mem.CoreGovernor.release(this, ml); finishSession(); try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) { } stopSelf(); }

    public void turnLearning(boolean v) { learning = v; prefs().edit().putBoolean("learning", v).apply(); publish(true); }

    /** what the pages show, kept in Core's shared data (auralis/state), at most four times a second */
    public void publish(boolean force) {
        long now = System.currentTimeMillis(); if (!force && now - lastPub < 250) return; lastPub = now;
        Auralis.put(this, "state", Auralis.state(this).toString());
    }

    public JSONObject stateJson() {
        JSONObject o = new JSONObject();
        try {
            JSONObject t = lastTurn, st = status();
            o.put("on", on).put("wanted", AuralisKeep.wanted(this)).put("hearing", inTurn).put("level", (double) level).put("floor", (double) floorDb).put("learning", learning)
                .put("echoCanceller", aec).put("mic", (double) micDb).put("micPeak3s", (double) peakDb).put("gainDb", (double) gainDb).put("endSilenceMs", gate.endSilenceMs).put("riseDb", (double) gate.riseDb)
                .put("pending", st == null ? 0 : st.optInt("pending")).put("revision", st == null ? 0 : st.optInt("revision")).put("since", startedAt)
                .put("ears", ears == null ? JSONObject.NULL : ears.stateJson())
                .put("wake", new JSONObject().put("status", wake == null ? "off" : wake.status).put("on", AuralisWake.on(this)).put("high", AuralisWake.high(this)));
            o.put("lastTurn", t == null ? JSONObject.NULL : new JSONObject().put("at", t.getLong("atMs")).put("ms", t.getInt("ms")).put("decision", t.getString("decision")).put("reasons", t.getJSONArray("reasons"))
                .put("pitchSt", t.opt("pitchSt")).put("snrDb", t.opt("snrDb")).put("voiced", t.opt("voicedRatio")));
        } catch (Exception ignored) { }
        return o;
    }
}
