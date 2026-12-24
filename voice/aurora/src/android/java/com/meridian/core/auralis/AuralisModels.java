package com.meridian.core.auralis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.util.Log;

import com.meridian.core.settings.SettingsApi;

import com.meridian.nullcloud.NcNet;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.LongConsumer;

/**
 * The models Aurora uses. Core fetches them by itself while she is on (update/setup MeridianSetup.aurora): first from the copy
 * Termux keeps (Vault), else from the internet, on Wi-Fi or mobile data (not while roaming), and only while Core's
 * internet is on. They live in Core's files (auralis/models): an update keeps them, removing Core or clearing its data does not.
 * Every file is pinned: size and SHA-256; a file that does not match is thrown away.
 *   ears   sherpa-onnx streaming Zipformer, English (2023-06-26, int8, Apache-2.0) + Silero VAD (MIT)   about 72 MB
 *   voice  Kokoro v1.0 full (Apache-2.0) with its voices, tokens and English word list                  about 360 MB
 *   wake   sherpa-onnx keyword spotter, English (GigaSpeech 3.3M, int8, Apache-2.0)                      about 5 MB
 * Where from: the files one by one from Hugging Face; if that fails, the same files out of k2-fsa's GitHub release archive.
 * The old AuralisModels.kt.
 */
public final class AuralisModels {
    private AuralisModels() { }

    public static final class F { public final String name, sha; public final long size; F(String name, long size, String sha) { this.name = name; this.size = size; this.sha = sha; } }
    public static final class Pack {
        public final String id, title, dir, hf, archive, archiveDir; public final List<F> files; public final Map<String, String> direct;
        Pack(String id, String title, String dir, List<F> files, String hf, String archive, String archiveDir, Map<String, String> direct) {
            this.id = id; this.title = title; this.dir = dir; this.files = files; this.hf = hf; this.archive = archive; this.archiveDir = archiveDir; this.direct = direct;
        }
        public long bytes() { long s = 0; for (F f : files) s += f.size; return s; }
    }

    static final String ASR = "sherpa-onnx-streaming-zipformer-en-2023-06-26", SFX = "-epoch-99-avg-1-chunk-16-left-128.int8.onnx";
    public static final Pack EARS = new Pack("ears", "Aurora's ears (speech to text, English)", "ears", Arrays.asList(
            new F("tokens.txt", 5048, "49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb"),
            new F("encoder" + SFX, 70108816, "5022b2eca5b19d1bc104fcf33e26bc32604b7df553cd2e1f62e31dc7b05e9c87"),
            new F("decoder" + SFX, 540688, "780c63ee94c7cfa314211172e5d09b406c0da2beab5c40ea2f54cc95670b76a5"),
            new F("joiner" + SFX, 259416, "abd5e30f3f16fc510605c6029dba33f10e4386bd75c5bdc30cf94076864db10d"),
            new F("silero_vad.onnx", 643854, "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6")),
        "https://huggingface.co/csukuangfj/" + ASR + "/resolve/main/", "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" + ASR + ".tar.bz2", ASR + "/",
        Collections.singletonMap("silero_vad.onnx", "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx"));
    static final String KOKORO = "kokoro-multi-lang-v1_0";
    /** Aurora's voice in Core: Kokoro v1.0, the full model (fp32; the int8 one sounds metallic), the same voices as her Termux engine */
    public static final Pack VOICE = new Pack("voice", "Aurora's voice (Kokoro, in Core)", "voice", Arrays.asList(
            new F("model.onnx", 325560556, "b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11"),
            new F("voices.bin", 28200960, "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29"),
            new F("tokens.txt", 687, "6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425"),
            new F("lexicon-us-en.txt", 5956885, "7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14")),
        "https://huggingface.co/csukuangfj/" + KOKORO + "/resolve/main/", "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/" + KOKORO + ".tar.bz2", KOKORO + "/",
        Collections.emptyMap());
    static final String KWS = "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01", KSFX = "-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
    /** the wake word ("Aurora"): sherpa-onnx's small English keyword spotter */
    public static final Pack WAKE = new Pack("wake", "The wake word (Aurora)", "wake", Arrays.asList(
            new F("tokens.txt", 5006, "fd2ded4050a55d2b1578870ba8697d02371980217806b7558bd0a5cc60f3ba53"),
            new F("encoder" + KSFX, 4807159, "1e721676515bcd42a186979733981213c66c80db680e1cc582dfedf3be76e678"),
            new F("decoder" + KSFX, 277985, "e40ff43297abe815e8898494c17e71bba2152d9d40fa3eb803f75d0f7533329a"),
            new F("joiner" + KSFX, 163380, "eae9da0c7e1e6c6a3f4cc42d167899c388f6c6701b94cb96320e4f55df79624c")),
        "https://huggingface.co/csukuangfj/" + KWS + "/resolve/main/", "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/" + KWS + ".tar.bz2", KWS + "/",
        Collections.emptyMap());
    public static final List<Pack> PACKS = Arrays.asList(EARS, VOICE, WAKE);

    public static File dir(Context c, Pack p) { return new File(new File(c.getFilesDir(), "auralis/models"), p.dir); }
    public static File file(Context c, Pack p, String name) { return new File(dir(c, p), name); }
    /** all there, at the right size (the checksum was checked when they came) */
    public static boolean ready(Context c, Pack p) { for (F f : p.files) if (file(c, p, f.name).length() != f.size) return false; return true; }
    public static Pack byId(String id) { for (Pack p : PACKS) if (p.id.equals(id)) return p; return null; }

    private static volatile String busy, last;
    private static volatile float progress;
    /** the pack being downloaded now (null: none) and how far it is (0..1): for the Board's look */
    static String busyId() { return busy; }
    public static boolean busy() { return busy != null; }
    static float busyProgress() { return progress; }
    private static long lastTick;

    public static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try {
            for (Pack p : PACKS) o.put(p.id, new JSONObject().put("title", p.title).put("ready", ready(c, p)).put("mb", p.bytes() / 1_000_000)
                .put("busy", p.id.equals(busy)).put("progress", p.id.equals(busy) ? (Object) (double) progress : JSONObject.NULL));
            o.put("last", last == null ? JSONObject.NULL : last);
        } catch (Exception ignored) { }
        return o;
    }

    private static final int NOTE = 7452;
    /** a download is never silent, whichever app is on the screen: what comes, how much of it, and how it ended */
    private static void note(Context c, Pack p, String ended) {
        NotificationManager nm = c.getSystemService(NotificationManager.class); if (nm == null) return;
        long all = p.bytes() / 1_000_000;
        try {
            nm.createNotificationChannel(new NotificationChannel("downloads", "Downloads", NotificationManager.IMPORTANCE_LOW));
            Notification.Builder b = new Notification.Builder(c, "downloads").setOnlyAlertOnce(true).setContentTitle(ended == null ? "Downloading: " + p.title : "Meridian Core");
            if (ended == null) b.setSmallIcon(android.R.drawable.stat_sys_download).setOngoing(true).setProgress(100, Math.round(progress * 100), false)
                .setContentText(Math.round(progress * all) + " of " + all + " MB");
            else b.setSmallIcon(android.R.drawable.stat_sys_download_done).setAutoCancel(true).setContentText(ended);
            android.content.Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            if (open != null) b.setContentIntent(android.app.PendingIntent.getActivity(c, NOTE, open, android.app.PendingIntent.FLAG_IMMUTABLE));
            nm.notify(NOTE, b.build());
        } catch (RuntimeException e) { Log.w("Auralis", "the download's notice was not shown", e); }
    }

    static void publish(Context c) { Auralis.put(c, "models", state(c).toString()); }

    /** starts the download on its own thread; the answer is at once (follow it in auralis/models); null = started */
    public static String download(final Context c, String id) {
        final Pack p = byId(id);
        if (p == null) return "no such model";
        if (busy != null) return "a download is already running";
        if (!SettingsApi.netAllowed(c, p.hf)) return "the internet is off for Core: Core › Health switches it on, or ask Aurora";
        String[] why = new String[1];
        final long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "aurora-model:" + p.id,
            meridian.hardware.memoryguard.Governor.Rank.DOWNLOAD,
            meridian.hardware.memoryguard.Governor.Need.of(64, 0).net(true), true, 0L, why);
        if (lease == 0L) return "Governor held back download: " + why[0];
        busy = p.id; progress = 0f; last = null; publish(c); note(c, p, null);
        try {
            new Thread(() -> {
                try { com.meridian.core.mem.CoreGovernor.works(lease); fetch(c, p); last = p.title + ": ready"; }
                catch (Throwable t) { last = p.title + ": not downloaded (" + (t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage()) + ")"; }
                finally {
                    com.meridian.core.mem.CoreGovernor.release(c, lease);
                    busy = null; note(c, p, last); arrived(c);
                }
            }, "auralis-models").start();
        } catch (Throwable t) {
            busy = null;
            com.meridian.core.mem.CoreGovernor.release(c, lease);
            throw t;
        }
        return null;
    }

    public static boolean delete(Context c, String id) {
        Pack p = byId(id);
        if (p == null || id.equals(busy)) return false;
        AuralisService s = AuralisService.self;
        if (p == EARS) { if (s != null && s.ears != null) s.ears.unload(); }
        else if (p == WAKE) { if (s != null && s.wake != null) s.wake.unload(); }
        else AuralisVoice.release();
        rm(dir(c, p)); publish(c); return true;
    }
    /** one file of a pack that came back from Termux's copy: checked like a download, and only then put in its place */
    public static void take(Context c, Pack p, String name, InputStream in) throws Exception {
        for (F f : p.files) if (f.name.equals(name)) { File d = dir(c, p); d.mkdirs(); save(in, f, d, n -> { }); return; }
        throw new Exception("no such file: " + name);
    }
    /** a pack is there now: her ears, her wake word and her voice look again */
    public static void arrived(Context c) {
        publish(c);
        AuralisService s = AuralisService.self;
        if (s != null) { if (s.ears != null) s.ears.load(); if (s.wake != null) s.wake.load(); }
        AuralisVoice.changed();
    }
    static void rm(File f) { File[] k = f.listFiles(); if (k != null) for (File x : k) rm(x); f.delete(); }

    interface Body { void read(InputStream in) throws Exception; }

    static void fetch(Context c, Pack p) throws Exception {
        File d = dir(c, p); d.mkdirs();
        List<F> need = new ArrayList<>();
        for (F f : p.files) if (file(c, p, f.name).length() != f.size) need.add(f);
        long t = 0; for (F f : need) t += f.size;
        final float total = t;
        final long[] done = { 0 };
        List<F> left = new ArrayList<>();
        for (F f : need) {
            String url = p.direct.containsKey(f.name) ? p.direct.get(f.name) : p.hf + f.name;
            try { NcNet.downloadResumable(url, d, f.name, f.size, f.sha, u -> SettingsApi.netAllowed(c, u), n -> { progress = (done[0] + n) / total; tick(c); }); done[0] += f.size; }
            catch (Throwable e) { if (p.direct.containsKey(f.name)) throw e; left.add(f); }
        }
        if (left.isEmpty()) return;
        /* the second way: the release archive, read as it comes, keeping only the files still missing */
        get(c, p.archive, in -> {
            try (TarArchiveInputStream tar = new TarArchiveInputStream(new BZip2CompressorInputStream(new BufferedInputStream(in, 1 << 16)))) {
                TarArchiveEntry e;
                while ((e = tar.getNextTarEntry()) != null) {
                    F f = null; for (F x : left) if (e.getName().equals(p.archiveDir + x.name)) { f = x; break; }
                    if (f == null) continue;
                    save(tar, f, d, n -> { progress = (done[0] + n) / total; tick(c); });
                    done[0] += f.size; left.remove(f);
                    if (left.isEmpty()) break;
                }
            }
        });
        if (!left.isEmpty()) { List<String> n = new ArrayList<>(); for (F f : left) n.add(f.name); throw new Exception("the archive did not have " + String.join(", ", n)); }
    }

    static void tick(Context c) { long now = System.currentTimeMillis(); if (now - lastTick > 700) { lastTick = now; publish(c); Pack p = byId(busy); if (p != null) note(c, p, null); } }

    static void get(Context c, String url, Body body) throws Exception {
        String u = url;
        for (int i = 0; i < 6; i++) {
            if (!SettingsApi.netAllowed(c, u)) throw new Exception("the internet is off for Core");
            HttpURLConnection k = (HttpURLConnection) new URL(u).openConnection();
            k.setInstanceFollowRedirects(false); k.setConnectTimeout(20000); k.setReadTimeout(60000);
            k.setRequestProperty("User-Agent", "MeridianCore");
            int code = k.getResponseCode();
            if (code >= 300 && code <= 399) {
                String to = k.getHeaderField("Location"); k.disconnect();
                if (to == null) throw new Exception("bad redirect");
                u = new URL(new URL(u), to).toString();
                if (!u.startsWith("https://")) throw new Exception("bad redirect");
                continue;
            }
            if (code != 200) { k.disconnect(); throw new Exception("HTTP " + code); }
            try (InputStream in = k.getInputStream()) { body.read(in); } finally { k.disconnect(); }
            return;
        }
        throw new Exception("too many redirects");
    }

    /** writes one file next to its place, checks size and SHA-256, and only then puts it there */
    static void save(InputStream input, F f, File d, LongConsumer at) throws Exception {
        File tmp = new File(d, f.name + ".part");
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        long n = 0;
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                byte[] buf = new byte[1 << 16];
                while (n < f.size) {
                    int r = input.read(buf, 0, (int) Math.min(buf.length, f.size - n)); if (r <= 0) break;
                    md.update(buf, 0, r); out.write(buf, 0, r); n += r; at.accept(n);
                    com.meridian.core.mem.CoreGovernor.goOn();
                }
            }
            StringBuilder hex = new StringBuilder(); for (byte b : md.digest()) hex.append(String.format("%02x", b));
            if (n != f.size || !hex.toString().equals(f.sha)) throw new Exception(f.name + " did not match its checksum, so it was not used");
            if (!tmp.renameTo(new File(d, f.name))) throw new Exception("could not keep " + f.name);
        } finally { tmp.delete(); }
    }

}
