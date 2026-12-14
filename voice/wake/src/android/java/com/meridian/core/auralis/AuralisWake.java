package com.meridian.core.auralis;

import android.content.Context;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;

import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.KeywordSpotter;
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig;
import com.k2fsa.sherpa.onnx.OnlineModelConfig;
import com.k2fsa.sherpa.onnx.OnlineStream;
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The wake word, "Aurora" (sherpa-onnx's keyword spotter, on the phone). It only marks which of your sentences are said to
 * her (voice/aurora's AuralisAddress decides). Measured off the phone on Kokoro speech: 6 of 8 wake words found, none of 8 look-alikes; in
 * 4.3 minutes of other speech it woke once by mistake, which is not acted on: the recognizer's text must hold a word close to
 * "aurora" too. She answers her name with a short tone and a buzz (a muted phone is silent). The old AuralisWake.kt; what it
 * needs from Aurora (her model pack, whether she is speaking, where a wake is recorded) she hands in as a Host.
 */
public final class AuralisWake {
    private final Context ctx;
    private final ExecutorService lane = Executors.newSingleThreadExecutor(r -> new Thread(r, "auralis-wake"));
    private volatile KeywordSpotter kws;
    private OnlineStream stream;
    volatile String status = "off";
    /** capture-lane time (ms) of the last wake word heard; -1 none */
    public volatile long lastAt = -1L;
    private ToneGenerator tone;
    private final Host host;

    /** What the wake word needs from Aurora (voice/aurora hands it in; this station does not reach up into her). */
    public interface Host {
        /** the wake model pack is on the phone */
        boolean ready();
        /** the path of one file of the wake model pack */
        String file(String name);
        /** Aurora is speaking now: her own voice saying her name is not a wake */
        boolean speaking();
        /** the wake word was heard (wall-clock ms) */
        void woke(long wallMs);
    }

    public AuralisWake(Context ctx, Host host) { this.ctx = ctx; this.host = host; }

    /** one capture frame (16 kHz floats) and its capture-lane time; Aurora's capture loop calls this for every frame */
    public void feed(float[] x, long atMs) {
        if (kws != null && on(ctx)) { final float[] c = x.clone(); lane.execute(() -> frame(c, atMs)); }
    }

    static android.content.SharedPreferences prefs(Context c) { return c.getSharedPreferences("auralis", Context.MODE_PRIVATE); }
    public static boolean on(Context c) { return prefs(c).getBoolean("wake", true); }
    public static boolean high(Context c) { return prefs(c).getBoolean("wakeHigh", false); }
    public static void set(Context c, Boolean on, Boolean high) {
        android.content.SharedPreferences.Editor e = prefs(c).edit();
        if (on != null) e.putBoolean("wake", on); if (high != null) e.putBoolean("wakeHigh", high);
        e.apply();
    }
    /** after set(): the spotter loads again with the new sensitivity */
    public void reload() { unload(); load(); }

    public void attach() { load(); }
    public void detach() { unload(); lane.shutdown(); try { if (tone != null) tone.release(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }

    public void load() {
        lane.execute(() -> {
            if (kws != null) return;
            if (!host.ready()) { status = "missing"; return; }
            try {
                String sfx = "-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
                File kw = new File(new File(ctx.getFilesDir(), "auralis"), "keywords.txt");
                Files.write(kw.toPath(), "▁A UR OR A @aurora\n".getBytes(StandardCharsets.UTF_8));
                boolean high = high(ctx);
                OnlineModelConfig m = new OnlineModelConfig();
                m.transducer = new OnlineTransducerModelConfig();
                m.transducer.encoder = host.file("encoder" + sfx); m.transducer.decoder = host.file("decoder" + sfx); m.transducer.joiner = host.file("joiner" + sfx);
                m.tokens = host.file("tokens.txt"); m.numThreads = 1;
                KeywordSpotterConfig c = new KeywordSpotterConfig();
                c.featConfig = new FeatureConfig(); c.featConfig.sampleRate = 16000; c.featConfig.featureDim = 80;
                c.modelConfig = m; c.keywordsFile = kw.getPath(); c.keywordsScore = high ? 4.0f : 3.0f; c.keywordsThreshold = high ? 0.05f : 0.08f; c.numTrailingBlanks = 1;
                kws = new KeywordSpotter(null, c);
                stream = kws.createStream();
                status = "ready";
            } catch (Throwable t) { status = "failed"; Log.w("Auralis", "wake: " + t); unloadNow(); }
        });
    }

    public void unload() { lane.execute(() -> { unloadNow(); status = "off"; }); }
    private void unloadNow() {
        try { if (stream != null) stream.release(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } stream = null;
        try { if (kws != null) kws.release(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } kws = null;
    }

    private void frame(float[] x, long at) {
        KeywordSpotter k = kws; OnlineStream s = stream;
        if (k == null || s == null || host.speaking()) return;   /* her own voice saying her name is not a wake */
        s.acceptWaveform(x, 16000);
        while (k.isReady(s)) {
            k.decode(s);
            if (!k.getResult(s).keyword.isEmpty()) {
                k.reset(s); lastAt = at;
                host.woke(System.currentTimeMillis());
                try { if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 35); tone.startTone(ToneGenerator.TONE_PROP_ACK, 120); } catch (Throwable ignored) { android.util.Log.w("voice.wake", "the tone did not start", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                try {
                    Vibrator v = Build.VERSION.SDK_INT >= 31 ? ctx.getSystemService(VibratorManager.class).getDefaultVibrator() : (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                    if (v != null) v.vibrate(VibrationEffect.createOneShot(60, 180));
                } catch (Throwable ignored) { android.util.Log.w("voice.wake", "the vibration did not start", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            }
        }
    }
}
