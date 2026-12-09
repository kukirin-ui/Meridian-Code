package com.meridian.core.auralis;

import android.content.Context;
import android.util.Log;

import com.k2fsa.sherpa.onnx.EndpointConfig;
import com.k2fsa.sherpa.onnx.EndpointRule;
import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.OnlineModelConfig;
import com.k2fsa.sherpa.onnx.OnlineRecognizer;
import com.k2fsa.sherpa.onnx.OnlineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OnlineStream;
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig;
import com.k2fsa.sherpa.onnx.SileroVadModelConfig;
import com.k2fsa.sherpa.onnx.Vad;
import com.k2fsa.sherpa.onnx.VadModelConfig;

import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import meridian.voice.aurora.AuralisAddress;
import meridian.voice.aurora.SpeechGate;

/**
 * What you say, as text, on the phone (sherpa-onnx; nothing leaves it). Auralis's speech gate decides where a turn starts
 * and ends; while you speak, the turn's sound goes to the streaming recognizer; when the turn ends, Silero VAD checks it held
 * speech at all. Only a sentence said to her (her name, the sentence after her name, push to talk: AuralisAddress) is handed
 * on: Core keeps it in auralis/heard (shown live while you say it), and the app in front runs it as Aurora's command.
 * Anything else is dropped, text and all. While Aurora speaks nothing is recognised. All of it runs on one thread of its own.
 * The old AuralisEars.kt.
 */
public final class AuralisEars {
    private final Context ctx;
    private final ExecutorService lane = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "auralis-ears"); t.setPriority(Thread.NORM_PRIORITY + 1); return t; });
    private volatile OnlineRecognizer rec;
    private volatile Vad vad;
    private OnlineStream stream;
    private final ArrayDeque<float[]> ring = new ArrayDeque<>();   /* the last frames before speech started: its first sound */
    private String lastPartial = "";
    private long lastPub, seq, turnStart = -1L, aloneEnd = -1L;
    private boolean pttTurn;
    /* a conversation: after a sentence said to her, and again after she answered, the next sentence within 8 s is for her too */
    private volatile long lastAt, lastForHer;
    volatile String status = "off", why;

    private final AuralisService.FrameListener onFrame = (x, f, speaking) -> {
        lastAt = f.atMs; final float[] c = x.clone(); AuralisService s = AuralisService.self; final boolean p = s != null && s.ptt; final long at = f.atMs;
        lane.execute(() -> frame(c, speaking, p, at));
    };
    private final AuralisService.TurnListener onTurn = (t, pcm) -> { final boolean echo = AuralisService.speaking; lane.execute(() -> end(t, pcm, echo)); };

    public AuralisEars(Context ctx) { this.ctx = ctx; }

    /** she has finished speaking: if she was in a conversation, the next 8 s are for her again */
    public void reopen() { lane.execute(() -> { if (System.currentTimeMillis() - lastForHer < 30_000) aloneEnd = lastAt; }); }

    public void attach() { AuralisService.frameListeners.add(onFrame); AuralisService.turnListeners.add(onTurn); load(); }
    public void detach() { AuralisService.frameListeners.remove(onFrame); AuralisService.turnListeners.remove(onTurn); unload(); lane.shutdown(); }

    public void load() {
        lane.execute(() -> {
            if (rec != null) return;
            AuralisModels.Pack p = AuralisModels.EARS;
            if (!AuralisModels.ready(ctx, p)) { status = "missing"; return; }
            status = "loading";
            try {
                String sfx = "-epoch-99-avg-1-chunk-16-left-128.int8.onnx";
                OnlineModelConfig m = new OnlineModelConfig();
                m.transducer = new OnlineTransducerModelConfig(); m.transducer.encoder = f(p, "encoder" + sfx); m.transducer.decoder = f(p, "decoder" + sfx); m.transducer.joiner = f(p, "joiner" + sfx);
                m.tokens = f(p, "tokens.txt"); m.numThreads = 2;
                OnlineRecognizerConfig c = new OnlineRecognizerConfig();
                c.featConfig = new FeatureConfig(); c.featConfig.sampleRate = 16000; c.featConfig.featureDim = 80;
                c.modelConfig = m;
                /* the turn's end is Auralis's (the learned pause), not the recognizer's own */
                c.endpointConfig = new EndpointConfig(new EndpointRule(false, 30f, 0f), new EndpointRule(true, 30f, 0f), new EndpointRule(false, 0f, 60f));
                c.enableEndpoint = false; c.decodingMethod = "greedy_search";
                rec = new OnlineRecognizer(null, c);
                SileroVadModelConfig sv = new SileroVadModelConfig();
                sv.model = f(p, "silero_vad.onnx"); sv.threshold = 0.5f; sv.minSilenceDuration = 0.25f; sv.minSpeechDuration = 0.2f; sv.windowSize = 512; sv.maxSpeechDuration = 30f;
                VadModelConfig vc = new VadModelConfig(); vc.sileroVadModelConfig = sv; vc.sampleRate = 16000; vc.numThreads = 1;
                vad = new Vad(null, vc);
                status = "ready"; why = null;
            } catch (Throwable t) { status = "failed"; why = t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage(); Log.w("Auralis", "ears: " + t); unloadNow(); }
        });
    }
    private String f(AuralisModels.Pack p, String n) { return AuralisModels.file(ctx, p, n).getAbsolutePath(); }

    public void unload() { lane.execute(() -> { unloadNow(); status = "off"; }); }
    private void unloadNow() {
        try { if (stream != null) stream.release(); } catch (Throwable ignored) { } stream = null;
        try { if (rec != null) rec.release(); } catch (Throwable ignored) { } rec = null;
        try { if (vad != null) vad.release(); } catch (Throwable ignored) { } vad = null;
    }

    private void frame(float[] x, boolean speaking, boolean ptt, long at) {
        OnlineRecognizer r = rec; if (r == null) return;
        if (!speaking || AuralisService.speaking) {
            if (stream == null) { ring.addLast(x); while (ring.size() > 10) ring.removeFirst(); }
            return;
        }
        if (ptt) pttTurn = true;
        OnlineStream s = stream;
        if (s == null) {
            s = r.createStream(); stream = s; turnStart = at - ring.size() * 20L;
            for (float[] y : ring) s.acceptWaveform(y, 16000);
            ring.clear(); lastPartial = "";
        }
        s.acceptWaveform(x, 16000);
        while (r.isReady(s)) r.decode(s);
        long now = System.currentTimeMillis();
        if (now - lastPub > 300) {
            String t = r.getResult(s).text.trim();
            /* shown live only when it looks said to her: everyone else's words in the room are not put on the screen */
            AuralisService sv = AuralisService.self; long wakeAt = sv != null && sv.wake != null ? sv.wake.lastAt : -1L;
            boolean forHer = pttTurn || AuralisAddress.begins(t) || (wakeAt >= 0 && at - wakeAt >= 0 && at - wakeAt <= 8000) || (aloneEnd >= 0 && turnStart - aloneEnd >= 0 && turnStart - aloneEnd <= 8000);
            if (forHer && !t.isEmpty() && !t.equals(lastPartial)) { lastPartial = t; lastPub = now; heard(t, false, seq + 1, 0, true); }
        }
    }

    private void end(SpeechGate.Turn t, float[] pcm, boolean echo) {
        OnlineRecognizer r = rec; OnlineStream s = stream; stream = null; ring.clear();
        boolean ptt = pttTurn; pttTurn = false;
        if (r == null || s == null) return;
        try {
            s.inputFinished(); while (r.isReady(s)) r.decode(s);
            String text = r.getResult(s).text.trim();
            /* every final has its own id (the one its partials had), so a page never mistakes the next one for it */
            if (echo || text.isEmpty()) { if (!lastPartial.isEmpty()) heard("", true, ++seq, t.ms(), false); return; }
            if (pcm.length > 0 && speechSeconds(pcm) < 0.2f) { heard("", true, ++seq, t.ms(), false); return; }   /* noise that sounded like speech */
            AuralisService sv = AuralisService.self; long wakeAt = sv != null && sv.wake != null ? sv.wake.lastAt : -1L;
            boolean forHer = AuralisAddress.addressed(wakeAt, t.startMs, t.endMs, aloneEnd, text, ptt);
            if (forHer) { aloneEnd = t.endMs; lastForHer = System.currentTimeMillis(); }   /* the conversation stays open */
            /* a sentence not said to her is not kept as text at all: only that something was said */
            heard(forHer ? text : "", true, ++seq, t.ms(), forHer);
        } finally { try { s.release(); } catch (Throwable ignored) { } }
    }

    /** how much speech Silero finds in the turn (fed in its own 512-sample windows) */
    private float speechSeconds(float[] pcm) {
        Vad v = vad; if (v == null) return 1f;
        long n = 0;
        for (int i = 0; i + 512 <= pcm.length; i += 512) { v.acceptWaveform(Arrays.copyOfRange(pcm, i, i + 512)); while (!v.empty()) { n += v.front().samples.length; v.pop(); } }
        v.flush(); while (!v.empty()) { n += v.front().samples.length; v.pop(); }
        v.reset();
        return n / 16000f;
    }

    /** auralis/heard: what you said (final) or what it has so far; final with no text means "that was nothing" */
    private void heard(String text, boolean fin, long id, int ms, boolean addressed) {
        try {
            JSONObject o = new JSONObject().put("id", id).put("text", text.toLowerCase(Locale.ROOT)).put("final", fin).put("at", System.currentTimeMillis()).put("ms", ms).put("addressed", addressed);
            Auralis.put(ctx, "heard", o.toString());
        } catch (Exception ignored) { }
    }

    public JSONObject stateJson() { JSONObject o = new JSONObject(); try { o.put("status", status).put("why", why == null ? JSONObject.NULL : why); } catch (Exception ignored) { } return o; }
}
