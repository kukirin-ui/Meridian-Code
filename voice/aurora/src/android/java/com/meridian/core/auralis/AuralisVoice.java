package com.meridian.core.auralis;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.util.Log;

import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import meridian.voice.aurora.AuralisG2P;
import meridian.voice.aurora.AuralisLexicon;
import meridian.voice.aurora.AuralisMatch;
import meridian.voice.aurora.AuralisText;

/**
 * Aurora speaks from Core itself (Kokoro v1.0 through sherpa-onnx), without Termux, once its model is on the phone. Her mix
 * (the Voice studio's, or Aoede 60 % + Isabella 40 %) is made into the last of Kokoro's 54 voice slots; the words you taught
 * her are in her own word list, read after Kokoro's, so they win. Text is made sayable first (AuralisText), sentence by
 * sentence: the next sentence is made while the one before plays. Stop (hush) ends it at once. While she speaks, Auralis
 * marks what it hears as her; with the phone's echo canceller on, speaking over her stops her (barge-in). The model (about
 * 300 MB in memory) is let go after 3 idle minutes. Learning a word from your voice is here too. The old AuralisVoice.kt.
 */
public final class AuralisVoice {
    private AuralisVoice() { }

    /** Kokoro v1.0's voices, in voices.bin's order */
    public static final List<String> NAMES = Arrays.asList("af_alloy", "af_aoede", "af_bella", "af_heart", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
        "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa", "bf_alice", "bf_emma", "bf_isabella", "bf_lily",
        "bm_daniel", "bm_fable", "bm_george", "bm_lewis", "ef_dora", "em_alex", "ff_siwis", "hf_alpha", "hf_beta", "hm_omega", "hm_psi", "if_sara", "im_nicola",
        "jf_alpha", "jf_gongitsune", "jf_nezumi", "jf_tebukuro", "jm_kumo", "pf_dora", "pm_alex", "pm_santa", "zf_xiaobei", "zf_xiaoni", "zf_xiaoxiao", "zf_xiaoyi",
        "zm_yunjian", "zm_yunxi", "zm_yunxia", "zm_yunyang", "em_santa");
    static final int SLOT = 53, PREVIEW = 52, STYLE = 510 * 256;
    public static final Map<String, Float> AURORA = new LinkedHashMap<>();
    /** the words her Termux engine knows by itself, the same here */
    static final Map<String, String> BUILTIN = new LinkedHashMap<>();
    static {
        AURORA.put("af_aoede", 0.6f); AURORA.put("bf_isabella", 0.4f);
        BUILTIN.put("alen", "/ˈɑːlɛn/"); BUILTIN.put("aurora", "/ɔːɹˈɔːɹə/"); BUILTIN.put("termux", "/tˈɜːmʌks/"); BUILTIN.put("nullcloud", "/nˈʌlklaʊd/");
    }
    /** the voices each learning candidate is said in: Aurora, and three others, so your voice is near one */
    static final int[] LEARN_VOICES = { SLOT, 16, 26, 21 };

    private static Context app;
    private static final ExecutorService lane = Executors.newSingleThreadExecutor(r -> new Thread(r, "auralis-voice"));
    private static final ScheduledExecutorService idle = Executors.newSingleThreadScheduledExecutor(r -> new Thread(r, "auralis-voice-idle"));
    private static ScheduledFuture<?> idleTask;
    private static volatile OfflineTts tts;
    private static volatile long voiceLeaseId = 0L;
    private static AuralisLexicon lex;
    private static Set<String> own = new HashSet<>(), vocab = Collections.emptySet();
    private static String loadedKey = "";
    /** made-up words for a moment (learning: each candidate a word "zqc3"), added to her list until the next load */
    private static List<String> extra = Collections.emptyList();
    /** the Voice studio's preview: a mix not saved yet, in slot 52 */
    private static Map<String, Float> previewBlend;
    private static final AtomicInteger turn = new AtomicInteger();   /* each say() is a turn; hush() moves on */
    private static final LinkedBlockingQueue<Object[]> audio = new LinkedBlockingQueue<>();   /* {turn, samples} */
    private static volatile Thread player;
    static volatile boolean playing;
    static volatile String why;
    private static int loud;
    private static final Map<String, float[]> heardCache = new HashMap<>();
    static volatile String learning;
    private static AuralisService.TurnListener learnListener;

    public static synchronized void init(Context c) {
        if (app != null) return;
        app = c.getApplicationContext() != null ? c.getApplicationContext() : c;   /* null inside Application.attachBaseContext: then c is the Application */
        /* barge-in: you speak over her, clearly louder than the room, for a fifth of a second: she stops. Measured as the
           microphone gives it, before Core's gain: with the gain her own voice coming back was loud enough to stop her */
        AuralisService.frameListeners.add((x, f, speaking) -> {
            AuralisService s = AuralisService.self;
            if (!playing || s == null || !s.aec || !interrupts()) { loud = 0; return; }
            float db = 20f * (float) Math.log10(Math.max(f.rms, 1e-6f)) - s.gainDb();
            float floor = Math.max(s.floorDb - s.gainDb(), -62f);
            loud = db > floor + 22f && f.pitchHz != null ? loud + 1 : 0;
            if (loud >= 10) { loud = 0; hush(); Auralis.put(app, "interrupted", Long.toString(System.currentTimeMillis())); }
        });
    }

    static String pref(String k) { return FamilyDataProvider.read(app, "auralis", k); }
    public static boolean interrupts() { return app.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("bargeIn", true); }
    public static void setInterrupts(Context c, boolean on) { c.getSharedPreferences("auralis", Context.MODE_PRIVATE).edit().putBoolean("bargeIn", on).apply(); }
    public static boolean ready(Context c) { return AuralisModels.ready(c, AuralisModels.VOICE); }

    public static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try { o.put("ready", ready(c)).put("loaded", tts != null).put("speaking", playing).put("bargeIn", c.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("bargeIn", true)).put("why", why == null ? JSONObject.NULL : why); }
        catch (Exception ignored) { }
        return o;
    }

    /** speak it (stopping what she was saying); the answer is at once: null, or why not */
    public static String say(Context c, final String text) {
        init(c);
        if (!ready(c)) return "her voice is not on the phone yet (Core › Voice studio › Ears › Aurora's voice)";
        final int t = turn.incrementAndGet(); audio.clear();
        lane.execute(() -> { try { speak(t, text); } catch (Throwable e) { why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(); Log.w("Auralis", "voice: " + e); } });
        return null;
    }

    public static void hush() { turn.incrementAndGet(); audio.clear(); Thread p = player; if (p != null) p.interrupt(); }

    /** the voice or her words changed: the next sentence loads them again */
    public static void changed() { if (app != null) lane.execute(() -> loadedKey = ""); }
    public static void release() { hush(); if (app != null) lane.execute(AuralisVoice::free); }
    private static void free() { try { if (tts != null) tts.release(); } catch (Throwable ignored) { } tts = null; lex = null; own = new HashSet<>(); loadedKey = ""; long vl = voiceLeaseId; voiceLeaseId = 0L; if (vl > 0L && app != null) com.meridian.core.mem.CoreGovernor.release(app, vl); }

    static Map<String, Float> blend() {
        Map<String, Float> m = new LinkedHashMap<>();
        try {
            JSONObject o = new JSONObject(pref("voice") == null ? "{}" : pref("voice"));
            JSONObject b = o.optJSONObject("blend");
            if (b != null) for (Iterator<String> it = b.keys(); it.hasNext(); ) { String k = it.next(); float w = (float) b.optDouble(k, 0.0); if (NAMES.contains(k) && w > 0.02f) m.put(k, w); }
        } catch (Exception ignored) { }
        return m.isEmpty() ? AURORA : m;
    }
    static float speed() {
        try { return Math.max(0.5f, Math.min(2f, (float) new JSONObject(pref("voice") == null ? "{}" : pref("voice")).optDouble("speed", 1.0))); } catch (Exception e) { return 1f; }
    }

    /** her words: what the Voice studio taught (auralis/words: word -> IPA), and the built-in ones */
    static Map<String, String> taught() {
        Map<String, String> out = new LinkedHashMap<>(BUILTIN);
        try { JSONObject o = new JSONObject(pref("words") == null ? "{}" : pref("words")); for (Iterator<String> it = o.keys(); it.hasNext(); ) { String k = it.next(); out.put(k.toLowerCase(Locale.ROOT), o.optString(k)); } }
        catch (Exception ignored) { }
        return out;
    }

    static File dir() { File d = new File(app.getFilesDir(), "auralis"); d.mkdirs(); return d; }
    static File vf(String n) { return AuralisModels.file(app, AuralisModels.VOICE, n); }

    private static void mixInto(FloatBuffer fl, Map<String, Float> blend, int slot) {
        float[] mix = new float[STYLE]; float total = 0; for (float w : blend.values()) total += w;
        for (Map.Entry<String, Float> e : blend.entrySet()) { int i = NAMES.indexOf(e.getKey()); if (i < 0) continue; for (int j = 0; j < STYLE; j++) mix[j] += fl.get(i * STYLE + j) * (e.getValue() / total); }
        for (int j = 0; j < STYLE; j++) fl.put(slot * STYLE + j, mix[j]);
    }

    private static void load() throws Exception {
        Map<String, Float> blend = blend(); Map<String, String> words = taught();
        String key = blend + "|" + words.hashCode() + "|" + new File(dir(), "forms.txt").length() + "|" + extra.hashCode() + "|" + previewBlend;
        if (tts != null && key.equals(loadedKey)) return;
        free();
        Set<String> v = new HashSet<>();
        for (String l : Files.readAllLines(vf("tokens.txt").toPath(), StandardCharsets.UTF_8)) { int i = l.lastIndexOf(' '); if (i > 0) v.add(l.substring(0, i)); }
        vocab = v;
        /* her mix, in the last slot (and a preview mix in the one before) */
        File voices = new File(dir(), "voices-aurora.bin");
        ByteBuffer bb = ByteBuffer.wrap(Files.readAllBytes(vf("voices.bin").toPath())).order(ByteOrder.LITTLE_ENDIAN);
        FloatBuffer fl = bb.asFloatBuffer();
        mixInto(fl, blend, SLOT);
        if (previewBlend != null) mixInto(fl, previewBlend, PREVIEW);
        try (FileOutputStream o = new FileOutputStream(voices)) { o.write(bb.array()); }
        /* her own word list: taught words (and their possessive), then the forms she met. Only sounds (IPA, /like this/) */
        StringBuilder sb = new StringBuilder(); own = new HashSet<>();
        for (Map.Entry<String, String> e : words.entrySet()) {
            String w = e.getKey(), ipa = e.getValue();
            if (!ipa.trim().startsWith("/")) continue;
            String s = AuralisLexicon.ipaTokens(ipa, vocab);
            if (s.isEmpty() || !w.matches("[\\p{L}']+")) continue;
            sb.append(w).append(' ').append(s).append('\n'); own.add(w);
            if (!w.endsWith("s")) { sb.append(w).append("'s ").append(AuralisLexicon.inflect(s, "s")).append('\n'); own.add(w + "'s"); }
        }
        File forms = new File(dir(), "forms.txt");
        if (forms.exists()) for (String l : Files.readAllLines(forms.toPath(), StandardCharsets.UTF_8)) { int i = l.indexOf(' '); if (i > 0) { sb.append(l).append('\n'); own.add(l.substring(0, i)); } }
        for (String l : extra) { sb.append(l).append('\n'); int i = l.indexOf(' '); own.add(i < 0 ? l : l.substring(0, i)); }
        File ownFile = new File(dir(), "aurora-lexicon.txt");
        Files.write(ownFile.toPath(), sb.toString().getBytes(StandardCharsets.UTF_8));
        lex = AuralisLexicon.load(vf("lexicon-us-en.txt"));
        OfflineTtsKokoroModelConfig k = new OfflineTtsKokoroModelConfig();
        k.model = vf("model.onnx").getPath(); k.voices = voices.getPath(); k.tokens = vf("tokens.txt").getPath();
        k.lexicon = vf("lexicon-us-en.txt").getPath() + "," + ownFile.getPath(); k.lang = "en-us";
        OfflineTtsModelConfig m = new OfflineTtsModelConfig(); m.kokoro = k; m.numThreads = 4;   /* 4 of the phone's 8 cores keep her quick */
        OfflineTtsConfig c = new OfflineTtsConfig(); c.model = m;
        String[] govWhy = new String[1];
        long vl = com.meridian.core.mem.CoreGovernor.acquire(app, "aurora-voice",
            meridian.hardware.memoryguard.Governor.Rank.AURORA,
            meridian.hardware.memoryguard.Governor.Need.of(350, 1), true, 0L, govWhy);
        if (vl == 0L) throw new IllegalStateException("Governor held back Aurora's voice: " + govWhy[0]);
        voiceLeaseId = vl;
        try {
            tts = new OfflineTts(null, c);
        } catch (Throwable t) {
            voiceLeaseId = 0L;
            com.meridian.core.mem.CoreGovernor.release(app, vl);
            throw t;
        }
        loadedKey = key; why = null;
    }

    static boolean knows(String w) { return own.contains(w) || (lex != null && lex.sayable(w)); }

    static List<String> sentences(String sayable) {
        List<String> out = new ArrayList<>();
        for (String s : sayable.split("(?<=[.!?;:])\\s+")) { String t = s.trim(); if (t.codePoints().anyMatch(Character::isLetter)) out.add(t); }
        return out;
    }

    /* ---- learning a word from your voice (one engine: this one) ---- */

    /** the next sentence you say (Auralis listening) is the word; null, or why not */
    public static String learnArm(Context c, String word) {
        init(c);
        if (!ready(c)) return "her voice is not on the phone yet";
        if (AuralisService.self == null) return "listening is off: start listening first";
        final String w = word.trim().toLowerCase(Locale.ROOT);
        if (!w.matches("[\\p{L}'-]{1,40}")) return "one word, please";
        learning = w; learned(obj("word", w, "state", "listening"));
        if (learnListener != null) AuralisService.turnListeners.remove(learnListener);
        learnListener = (t, pcm) -> {
            String w0 = learning;
            if (w0 != null && pcm.length > 0) { learning = null; if (learnListener != null) AuralisService.turnListeners.remove(learnListener); lane.execute(() -> learnNow(w0, pcm)); }
        };
        AuralisService.turnListeners.add(learnListener);
        return null;
    }

    /** Stop on the Words page, or the page gave up waiting: no word is waited for any more */
    public static void learnStop() {
        String w = learning; if (w == null) return;
        learning = null; if (learnListener != null) AuralisService.turnListeners.remove(learnListener); learnListener = null;
        learned(obj("word", w, "state", "stopped"));
    }

    static JSONObject obj(Object... kv) { JSONObject o = new JSONObject(); try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (Exception ignored) { } return o; }
    static void learned(JSONObject o) { try { Auralis.put(app, "learned", o.put("at", System.currentTimeMillis()).toString()); } catch (Exception ignored) { } }

    static float[] render(String text, int sid) { OfflineTts t = tts; return t == null ? new float[0] : t.generate(text, sid, 1f).samples; }
    static float[][] feats(float[] x) { return AuralisMatch.logmel(AuralisMatch.trim(AuralisMatch.to16k(x, 24000))); }
    static String bare(List<String> t) { List<String> b = new ArrayList<>(); for (String x : t) if (!x.equals("ˈ") && !x.equals("ˌ")) b.add(x); return String.join(" ", b); }

    private static void learnNow(String word, float[] pcm) {
        String w0 = AuralisMatch.quality(pcm);
        if (w0 != null) { learned(obj("word", word, "state", "refused", "why", w0)); return; }
        learned(obj("word", word, "state", "working"));
        try {
            float[][] you = AuralisMatch.logmel(AuralisMatch.trim(pcm));
            List<List<String>> ways = new ArrayList<>(); List<String> hows = new ArrayList<>();
            for (AuralisG2P.Way w : AuralisG2P.ways(word)) { ways.add(w.tokens); hows.add(w.how); }
            load();
            String listed = AuralisLexicon.sounds(Collections.singletonList(vf("lexicon-us-en.txt")), Collections.singleton(word)).get(word);
            if (listed != null) { ways.add(0, Arrays.asList(listed.split(" "))); hows.add(0, "en-list"); }
            /* first pass: every way, in four voices; the closest voice counts */
            List<String> ex = new ArrayList<>(); for (int i = 0; i < ways.size(); i++) ex.add("zqc" + i + " " + String.join(" ", ways.get(i)));
            extra = ex; load();
            List<float[]> score = new ArrayList<>();   /* {index, score} */
            for (int i = 0; i < ways.size(); i++) { float best = Float.MAX_VALUE; for (int v : LEARN_VOICES) best = Math.min(best, AuralisMatch.dtw(you, feats(render("zqc" + i, v)))); score.add(new float[] { i, best }); }
            score.sort((a, b) -> Float.compare(a[1], b[1]));
            List<Integer> top = new ArrayList<>(); Set<String> seen = new HashSet<>();
            for (float[] s : score) { int i = (int) s[0]; if (seen.add(bare(ways.get(i)))) top.add(i); if (top.size() == 3) break; }
            /* second pass: each of the three with the stress on each syllable, in her voice, to choose by ear */
            List<List<List<String>>> variants = new ArrayList<>();
            for (int i : top) variants.add(AuralisG2P.stresses(ways.get(i)));
            ex = new ArrayList<>();
            for (int i = 0; i < variants.size(); i++) for (int j = 0; j < variants.get(i).size(); j++) ex.add("zqs" + i + "x" + j + " " + String.join(" ", variants.get(i).get(j)));
            extra = ex; load();
            heardCache.clear();
            JSONArray opts = new JSONArray();
            for (int i = 0; i < top.size(); i++) {
                List<String> t = ways.get(top.get(i));
                JSONArray st = new JSONArray();
                for (int j = 0; j < variants.get(i).size(); j++) { String id = "s" + i + "x" + j; heardCache.put(id, render("zqs" + i + "x" + j, SLOT)); st.put(obj("id", id, "ipa", String.join("", variants.get(i).get(j)))); }
                String mine = String.join("", t); int pick = 0;
                for (int j = 0; j < variants.get(i).size(); j++) if (String.join("", variants.get(i).get(j)).equals(mine)) { pick = j; break; }
                float[] h = heardCache.get("s" + i + "x" + pick); heardCache.put("o" + i, h == null ? new float[0] : h);
                opts.put(obj("id", "o" + i, "ipa", mine, "how", hows.get(top.get(i)), "stress", st, "pick", pick));
            }
            learned(obj("word", word, "state", "done", "options", opts));
            float[] first = heardCache.get("o0"); if (first != null) play(first);
        } catch (Throwable e) { learned(obj("word", word, "state", "failed", "why", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage())); }
        finally { extra = Collections.emptyList(); }
    }

    /** play one of learning's sounds (an option, or a stress) */
    public static boolean playHeard(String id) { float[] x = heardCache.get(id); if (x == null) return false; play(x); return true; }

    /** keep how she says a word: sounds (Kokoro's, as the options give them) into her words, in Core; null, or why not */
    public static String keep(Context c, String word, String ipa) {
        init(c);
        String w = word.trim().toLowerCase(Locale.ROOT);
        if (w.isEmpty() || ipa.trim().isEmpty()) return "nothing to keep";
        try {
            JSONObject o = new JSONObject(pref("words") == null ? "{}" : pref("words"));
            String s = ipa.trim(); while (s.startsWith("/")) s = s.substring(1); while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
            o.put(w, "/" + s + "/");
            Auralis.put(c, "words", o.toString());
        } catch (Exception e) { return "not kept: " + e.getMessage(); }
        changed(); return null;
    }

    /** written how it sounds ("Ah-len"): the sounds of the words it is made of, from her word list; null when unknown */
    public static String soundsOf(Context c, String how) {
        init(c); if (!ready(c)) return null;
        List<String> parts = new ArrayList<>();
        for (String p : how.toLowerCase(Locale.ROOT).split("[^a-z']+")) if (!p.isEmpty()) parts.add(p);
        final Map<String, String> snd = AuralisLexicon.sounds(Collections.singletonList(vf("lexicon-us-en.txt")), new HashSet<>(parts));
        StringBuilder out = new StringBuilder();
        for (String w : parts) {
            if (snd.containsKey(w)) out.append(snd.get(w));
            else for (String x : AuralisText.split(w, snd::containsKey)) out.append(snd.getOrDefault(x, x));
        }
        String s = out.toString().replace(" ", "");
        return s.isEmpty() ? null : s;
    }

    /** the Voice studio: say this with a mix that is not saved yet (or her own when blend is null) */
    public static String preview(Context c, final String text, final Map<String, Float> blend, final float speed) {
        init(c); if (!ready(c)) return "her voice is not on the phone yet";
        final int t = turn.incrementAndGet(); audio.clear();
        lane.execute(() -> {
            try {
                Map<String, Float> b = null;
                if (blend != null) { b = new LinkedHashMap<>(); for (Map.Entry<String, Float> e : blend.entrySet()) if (NAMES.contains(e.getKey())) b.put(e.getKey(), e.getValue()); if (b.isEmpty()) b = null; }
                previewBlend = b;
                load(); OfflineTts engine = tts; if (engine == null) return;
                String sayable = AuralisText.sayable(text, AuralisVoice::knows);
                startPlayer();
                for (String s : sentences(sayable)) { if (turn.get() != t) return; audio.put(new Object[] { t, engine.generate(s, previewBlend != null ? PREVIEW : SLOT, speed).samples }); }
            } catch (Throwable e) { why = e.getMessage(); }
        });
        return null;
    }

    private static void play(float[] x) { int t = turn.incrementAndGet(); audio.clear(); startPlayer(); audio.add(new Object[] { t, x }); }

    private static void speak(int t, String text) throws Exception {
        if (idleTask != null) idleTask.cancel(false);
        load();
        AuralisLexicon L = lex; if (L == null) return;
        String sayable = AuralisText.sayable(text, AuralisVoice::knows);
        /* forms she has not met (devices, degrees): made from their base word, kept, and the voice loaded with them */
        Map<String, AuralisLexicon.Form> forms = new LinkedHashMap<>();
        for (Map.Entry<String, AuralisLexicon.Form> e : L.missingForms(sayable).entrySet()) if (!own.contains(e.getKey())) forms.put(e.getKey(), e.getValue());
        if (!forms.isEmpty()) {
            Set<String> bases = new HashSet<>(); for (AuralisLexicon.Form f : forms.values()) bases.add(f.base);
            Map<String, String> snd = AuralisLexicon.sounds(Arrays.asList(vf("lexicon-us-en.txt"), new File(dir(), "aurora-lexicon.txt")), bases);
            StringBuilder add = new StringBuilder();
            for (Map.Entry<String, AuralisLexicon.Form> e : forms.entrySet()) { String s = snd.get(e.getValue().base); if (s != null) add.append(e.getKey()).append(' ').append(AuralisLexicon.inflect(s, e.getValue().suffix)).append('\n'); }
            if (add.length() > 0) { Files.write(new File(dir(), "forms.txt").toPath(), add.toString().getBytes(StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); load(); }
        }
        OfflineTts engine = tts; if (engine == null) return;
        float speed = speed();
        startPlayer();
        for (String s : sentences(sayable)) {
            if (turn.get() != t) return;
            float[] a = engine.generate(s, SLOT, speed).samples;
            if (turn.get() != t) return;
            audio.put(new Object[] { t, a });
        }
        idleTask = idle.schedule(() -> lane.execute(() -> { if (!playing) free(); }), 3, TimeUnit.MINUTES);
    }

    private static synchronized void startPlayer() {
        Thread p = player;
        if (p != null && p.isAlive()) return;
        player = new Thread(() -> {
            AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(24000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(24000 * 4 / 2).build();
            try {
                track.play();
                while (true) {
                    Object[] item;
                    try { item = audio.poll(20, TimeUnit.SECONDS); if (item == null) break; }
                    catch (InterruptedException e) { track.pause(); track.flush(); playing = false; AuralisService.speaking = false; Thread.interrupted(); track.play(); continue; }
                    int t = (Integer) item[0]; float[] x = (float[]) item[1];
                    if (t != turn.get()) continue;
                    playing = true; AuralisService.speaking = true;
                    int i = 0;
                    while (i < x.length && t == turn.get()) { int n = track.write(x, i, Math.min(2400, x.length - i), AudioTrack.WRITE_BLOCKING); if (n <= 0) break; i += n; }
                    if (t != turn.get()) { track.pause(); track.flush(); track.play(); }
                    if (audio.isEmpty()) {
                        try { Thread.sleep(250); } catch (InterruptedException e) { Thread.interrupted(); }
                        if (audio.isEmpty()) { playing = false; AuralisService.speaking = false; AuralisService s = AuralisService.self; if (s != null && s.ears != null) s.ears.reopen(); }
                    }
                }
            } finally { playing = false; AuralisService.speaking = false; try { track.stop(); } catch (Throwable ignored) { } track.release(); }
        }, "auralis-voice-play");
        player.start();
    }
}
