package meridian.voice.aurora;

import java.util.Arrays;

/**
 * How close one recording sounds to another (your word against Aurora saying a candidate): log-mel frames (25 ms, every
 * 10 ms, 40 bands), each recording normalised on its own (so loudness and the microphone do not count), compared along the
 * best time alignment (DTW), per step. Plus the gate a recording of a word must pass first. Pure Java. The old AuralisMatch.kt.
 */
public final class AuralisMatch {
    private AuralisMatch() { }

    public static String NORM = "cmvn", DELTA = "0", DIST = "euc";

    /** 24 kHz (Kokoro) to 16 kHz: a short windowed-sinc low-pass, then resampled */
    public static float[] to16k(float[] x, int rate) {
        if (rate == 16000) return x;
        double ratio = 16000.0 / rate; int n = (int) (x.length * ratio), half = 8; double fc = Math.min(1.0, ratio) * 0.9;
        float[] out = new float[n];
        for (int i = 0; i < n; i++) {
            double t = i / ratio, s = 0, ws = 0; int c = (int) t;
            for (int k = c - half; k <= c + half; k++) {
                if (k < 0 || k >= x.length) continue;
                double d = t - k, sinc = d == 0.0 ? fc : Math.sin(Math.PI * fc * d) / (Math.PI * d), w = 0.5 + 0.5 * Math.cos(Math.PI * d / (half + 1));
                s += x[k] * sinc * w; ws += sinc * w;
            }
            out[i] = ws != 0.0 ? (float) (s / ws) : 0f;
        }
        return out;
    }

    static float[] frameRms(float[] x, int f) {
        float[] e = new float[Math.max(0, (x.length - f) / f)];
        for (int i = 0; i < e.length; i++) { double s = 0; for (int j = i * f; j < i * f + f; j++) s += x[j] * x[j]; e[i] = (float) Math.sqrt(s / f); }
        return e;
    }

    public static float[] trim(float[] x) { return trim(x, 16000); }
    /** the word alone: the frames above a fifth of the loudest, with a little air around */
    public static float[] trim(float[] x, int rate) {
        int f = rate / 50; if (x.length < f * 3) return x;
        float[] e = frameRms(x, f); if (e.length == 0) return x;
        float top = e[0]; for (float v : e) top = Math.max(top, v);
        int first = -1, last = -1; float lim = Math.max(top * 0.2f, 1e-4f);
        for (int i = 0; i < e.length; i++) if (e[i] > lim) { if (first < 0) first = i; last = i; }
        if (first < 0) return x;
        return Arrays.copyOfRange(x, Math.max(0, first - 2) * f, Math.min(x.length, (last + 3) * f));
    }

    public static String quality(float[] x) { return quality(x, 16000); }
    /** null when the recording of a word is good enough to learn from, else why not (plain words) */
    public static String quality(float[] x, int rate) {
        int f = rate / 50;
        if (x.length < f * 5) return "nothing was recorded: say the word";
        int clip = 0; for (float v : x) if (Math.abs(v) > 0.985f) clip++;
        if (clip > x.length * 0.005) return "too loud, it distorted: hold the phone a little further away and say it again";
        float[] e = frameRms(x, f); Arrays.sort(e);
        float floor = Math.max(e[e.length / 10], 1e-5f), top = e[e.length - 1];
        if (top < floor * 4) return "too quiet against the room: say it closer to the phone, or a little louder";
        int c = 0; float lim = Math.max(floor * 4, top * 0.2f); for (float v : e) if (v > lim) c++;
        double speech = c * 0.02;
        if (speech < 0.2) return "too short: say the word once, clearly";
        if (speech > 3.0) return "too long: say only the word";
        return null;
    }

    static final int N = 512;
    static final float[] WINDOW = new float[400];
    static float[][] bank;
    static { for (int i = 0; i < 400; i++) WINDOW[i] = (float) (0.54 - 0.46 * Math.cos(2 * Math.PI * i / 399)); }
    static double mel(double h) { return 2595 * Math.log10(1 + h / 700); }
    static double hz(double m) { return 700 * (Math.pow(10.0, m / 2595) - 1); }
    static synchronized float[][] bank() {
        if (bank != null) return bank;
        int[] pts = new int[42];
        for (int i = 0; i < 42; i++) pts[i] = Math.min(N / 2 - 1, (int) (hz(mel(60.0) + i * (mel(7600.0) - mel(60.0)) / 41) / 8000 * (N / 2)));
        float[][] b = new float[40][N / 2];
        for (int m = 0; m < 40; m++) { int l = pts[m], c = pts[m + 1], r = pts[m + 2];
            for (int k = 0; k < N / 2; k++) b[m][k] = k >= l && k < c && c > l ? (float) (k - l) / (c - l) : k >= c && k <= r && r > c ? (float) (r - k) / (r - c) : 0f; }
        return bank = b;
    }

    /** log-mel frames of 16 kHz audio, each band normalised over the recording */
    public static float[][] logmel(float[] x) {
        int frames = Math.max(0, (x.length - 400) / 160 + 1);
        Dsp.Spectrum sp = new Dsp.Spectrum(N); float[] buf = new float[N]; float[][] bk = bank();
        float[][] out = new float[frames][40];
        for (int t = 0; t < frames; t++) {
            Arrays.fill(buf, 0f); for (int j = 0; j < 400; j++) buf[j] = x[t * 160 + j] * WINDOW[j];
            double[] p = sp.analyze(buf, 0, false).mags;
            for (int b = 0; b < 40; b++) { double s = 0; float[] w = bk[b]; for (int k = 0; k < w.length; k++) if (w[k] > 0f) s += w[k] * p[k] * p[k]; out[t][b] = (float) Math.log(s + 1e-10); }
        }
        String mode = System.getProperty("auralis.norm", NORM);
        for (int b = 0; b < 40; b++) {
            double m = 0; for (int t = 0; t < frames; t++) m += out[t][b]; m /= Math.max(1, frames);
            double v = 0; for (int t = 0; t < frames; t++) v += (out[t][b] - m) * (out[t][b] - m);
            double sd = "cmvn".equals(mode) ? Math.sqrt(v / Math.max(1, frames)) + 1e-5 : 1.0;
            for (int t = 0; t < frames; t++) out[t][b] = (float) ((out[t][b] - m) / sd);
        }
        return "1".equals(System.getProperty("auralis.delta", DELTA)) ? withDeltas(out) : out;
    }

    /** each frame with how it changes (sounds are moves, not only states) */
    static float[][] withDeltas(float[][] x) {
        float[][] o = new float[x.length][80];
        for (int t = 0; t < x.length; t++) { float[] a = x[Math.max(0, t - 1)], c = x[Math.min(x.length - 1, t + 1)];
            for (int k = 0; k < 80; k++) o[t][k] = k < 40 ? x[t][k] : (c[k - 40] - a[k - 40]) / 2f; }
        return o;
    }

    /** the cost of the best alignment, per step (lower is closer) */
    public static float dtw(float[][] a, float[][] b) {
        if (a.length == 0 || b.length == 0) return Float.MAX_VALUE;
        boolean cosine = "cos".equals(System.getProperty("auralis.dist", DIST));
        float inf = Float.MAX_VALUE / 4;
        float[] prev = new float[b.length + 1]; Arrays.fill(prev, inf); prev[0] = 0f;
        int[] ps = new int[b.length + 1], cs = new int[b.length + 1];
        for (int i = 1; i <= a.length; i++) {
            float[] cur = new float[b.length + 1]; Arrays.fill(cur, inf);
            for (int j = 1; j <= b.length; j++) {
                float d = 0f; float[] x = a[i - 1], y = b[j - 1];
                if (cosine) { float xy = 0, xx = 0, yy = 0; for (int k = 0; k < x.length; k++) { xy += x[k] * y[k]; xx += x[k] * x[k]; yy += y[k] * y[k]; } d = 1f - xy / ((float) Math.sqrt(xx * yy) + 1e-6f); }
                else { for (int k = 0; k < x.length; k++) { float e = x[k] - y[k]; d += e * e; } d = (float) Math.sqrt(d); }
                float best = prev[j - 1]; int s = ps[j - 1];
                if (prev[j] < best) { best = prev[j]; s = ps[j]; }
                if (cur[j - 1] < best) { best = cur[j - 1]; s = cs[j - 1]; }
                cur[j] = best + d; cs[j] = s + 1;
            }
            prev = cur; int[] t = ps; ps = cs; cs = t;
        }
        return prev[b.length] / Math.max(1, ps[b.length]);
    }
}
