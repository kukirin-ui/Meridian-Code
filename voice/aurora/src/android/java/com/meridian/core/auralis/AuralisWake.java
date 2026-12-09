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
 * her (AuralisAddress decides). Measured off the phone on Kokoro speech: 6 of 8 wake words found, none of 8 look-alikes; in
 * 4.3 minutes of other speech it woke once by mistake, which is not acted on: the recognizer's text must hold a word close to
 * "aurora" too. She answers her name with a short tone and a buzz (a muted phone is silent). The old AuralisWake.kt.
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
    private final AuralisService.FrameListener onFrame;

    public AuralisWake(Context ctx) {
        this.ctx = ctx;
        onFrame = (x, f, speaking) -> { if (kws != null && on(ctx)) { final float[] c = x.clone(); final long at = f.atMs; lane.execute(() -> frame(c, at)); } };
    }

    static android.content.SharedPreferences prefs(Context c) { return c.getSharedPreferences("auralis", Context.MODE_PRIVATE); }
    public static boolean on(Context c) { return prefs(c).getBoolean("wake", true); }
    public static boolean high(Context c) { return prefs(c).getBoolean("wakeHigh", false); }
    public static void set(Context c, Boolean on, Boolean high) {
        android.content.SharedPreferences.Editor e = prefs(c).edit();
        if (on != null) e.putBoolean("wake", on); if (high != null) e.putBoolean("wakeHigh", high);
        e.apply();
        AuralisService s = AuralisService.self;
        if (s != null && s.wake != null) { s.wake.unload(); s.wake.load(); }
    }

    public void attach() { AuralisService.frameListeners.add(onFrame); load(); }
    public void detach() { AuralisService.frameListeners.remove(onFrame); unload(); lane.shutdown(); try { if (tone != null) tone.release(); } catch (Throwable ignored) { } }

    public void load() {
        lane.execute(() -> {
            if (kws != null) return;
            AuralisModels.Pack p = AuralisModels.WAKE;
            if (!AuralisModels.ready(ctx, p)) { status = "missing"; return; }
            try {
                String sfx = "-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
                File kw = new File(new File(ctx.getFilesDir(), "auralis"), "keywords.txt");
                Files.write(kw.toPath(), "▁A UR OR A @aurora\n".getBytes(StandardCharsets.UTF_8));
                boolean high = high(ctx);
                OnlineModelConfig m = new OnlineModelConfig();
                m.transducer = new OnlineTransducerModelConfig();
                m.transducer.encoder = f(p, "encoder" + sfx); m.transducer.decoder = f(p, "decoder" + sfx); m.transducer.joiner = f(p, "joiner" + sfx);
                m.tokens = f(p, "tokens.txt"); m.numThreads = 1;
                KeywordSpotterConfig c = new KeywordSpotterConfig();
                c.featConfig = new FeatureConfig(); c.featConfig.sampleRate = 16000; c.featConfig.featureDim = 80;
                c.modelConfig = m; c.keywordsFile = kw.getPath(); c.keywordsScore = high ? 4.0f : 3.0f; c.keywordsThreshold = high ? 0.05f : 0.08f; c.numTrailingBlanks = 1;
                kws = new KeywordSpotter(null, c);
                stream = kws.createStream();
                status = "ready";
            } catch (Throwable t) { status = "failed"; Log.w("Auralis", "wake: " + t); unloadNow(); }
        });
    }
    private String f(AuralisModels.Pack p, String n) { return AuralisModels.file(ctx, p, n).getAbsolutePath(); }

    public void unload() { lane.execute(() -> { unloadNow(); status = "off"; }); }
    private void unloadNow() {
        try { if (stream != null) stream.release(); } catch (Throwable ignored) { } stream = null;
        try { if (kws != null) kws.release(); } catch (Throwable ignored) { } kws = null;
    }

    private void frame(float[] x, long at) {
        KeywordSpotter k = kws; OnlineStream s = stream;
        if (k == null || s == null || AuralisService.speaking) return;   /* her own voice saying her name is not a wake */
        s.acceptWaveform(x, 16000);
        while (k.isReady(s)) {
            k.decode(s);
            if (!k.getResult(s).keyword.isEmpty()) {
                k.reset(s); lastAt = at;
                Auralis.put(ctx, "wake", Long.toString(System.currentTimeMillis()));
                try { if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 35); tone.startTone(ToneGenerator.TONE_PROP_ACK, 120); } catch (Throwable ignored) { }
                try {
                    Vibrator v = Build.VERSION.SDK_INT >= 31 ? ctx.getSystemService(VibratorManager.class).getDefaultVibrator() : (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                    if (v != null) v.vibrate(VibrationEffect.createOneShot(60, 180));
                } catch (Throwable ignored) { }
            }
        }
    }
}
