package meridian.voice.aurora;

/**
 * Auralis: Meridian's ears, in Core. The perception layer: what one short frame of sound measures (pure Java, no Android:
 * it runs in the capture lane on the phone and in the tests). Measurements only; nothing here is a claim about who speaks,
 * how they feel or what they mean. The old Core Dsp.kt.
 */
public final class Dsp {
    private Dsp() { }

    /** one frame's measurements (20 ms at 16 kHz). pitchHz is null where the frame is not voiced */
    public static final class Frame {
        public final long atMs; public final float rms, peak, clipped, zcr, pitchConf; public final Float pitchHz, centroidHz, flatness;
        public Frame(long atMs, float rms, float peak, float clipped, float zcr, Float pitchHz, float pitchConf, Float centroidHz, Float flatness) {
            this.atMs = atMs; this.rms = rms; this.peak = peak; this.clipped = clipped; this.zcr = zcr; this.pitchHz = pitchHz; this.pitchConf = pitchConf; this.centroidHz = centroidHz; this.flatness = flatness;
        }
    }

    /** a pitch estimate: hz null when not periodic */
    public static final class Pitch { public final Float hz; public final float conf; Pitch(Float hz, float conf) { this.hz = hz; this.conf = conf; } }

    /** YIN (de Cheveigné and Kawahara, 2002), for speech: 65 to 450 Hz. Allocates once per estimator, not per frame */
    public static final class Yin {
        private final int rate, window, tauMin, tauMax; private final float fmin, fmax, threshold;
        private final double[] d, cm;
        public Yin(int rate, int window) { this(rate, window, 65f, 450f, 0.15f); }
        public Yin(int rate, int window, float fmin, float fmax, float threshold) {
            this.rate = rate; this.window = window; this.fmin = fmin; this.fmax = fmax; this.threshold = threshold;
            tauMin = Math.max(2, (int) (rate / fmax)); tauMax = (int) (rate / fmin);
            d = new double[tauMax + 2]; cm = new double[tauMax + 2];
        }
        public int needs() { return window + tauMax; }

        /** x holds at least window + tauMax samples from 'from' */
        public Pitch estimate(float[] x, int from) {
            if (x.length - from < window + tauMax) return new Pitch(null, 0f);
            for (int tau = 1; tau <= tauMax; tau++) {
                double s = 0;
                for (int i = 0; i < window; i++) { double v = x[from + i] - x[from + i + tau]; s += v * v; }
                d[tau] = s;
            }
            cm[0] = 1.0;
            double run = 0;
            for (int tau = 1; tau <= tauMax; tau++) { run += d[tau]; cm[tau] = run > 1e-12 ? d[tau] * tau / run : 1.0; }
            int tau = tauMin;
            while (tau <= tauMax && cm[tau] >= threshold) tau++;
            if (tau > tauMax) {
                /* no dip below the threshold: the deepest one, if it is still clearly periodic (YIN's own fallback) */
                tau = tauMin;
                for (int t2 = tauMin; t2 <= tauMax; t2++) if (cm[t2] < cm[tau]) tau = t2;
                if (cm[tau] >= 0.35) return new Pitch(null, 0f);
            } else while (tau + 1 <= tauMax && cm[tau + 1] < cm[tau]) tau++;
            double t = tau;
            if (tau >= 2 && tau < tauMax) {
                double a = cm[tau - 1], b = cm[tau], c = cm[tau + 1], den = a - 2 * b + c;
                if (Math.abs(den) > 1e-9) t = tau + 0.5 * (a - c) / den;
            }
            float hz = (float) (rate / t);
            return hz >= fmin && hz <= fmax ? new Pitch(hz, Math.max(0f, Math.min(1f, 1f - (float) cm[tau]))) : new Pitch(null, 0f);
        }
    }

    /** radix-2 FFT magnitudes with a Hann window; one instance per size, reused */
    public static final class Spectrum {
        private final int n; private final double[] re, im, hann; public final double[] mags;
        public Spectrum(int n) {
            if (n <= 0 || (n & (n - 1)) != 0) throw new IllegalArgumentException("n must be a power of two");
            this.n = n; re = new double[n]; im = new double[n]; hann = new double[n]; mags = new double[n / 2];
            for (int i = 0; i < n; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
        }
        public Spectrum analyze(float[] x, int from) { return analyze(x, from, true); }
        /** windowed: false when the caller already windowed the samples (Auralis's log-mel) */
        public Spectrum analyze(float[] x, int from, boolean windowed) {
            for (int i = 0; i < n; i++) { re[i] = (from + i < x.length ? x[from + i] : 0f) * (windowed ? hann[i] : 1.0); im[i] = 0; }
            int j = 0;
            for (int i = 1; i < n; i++) {
                int bit = n >> 1; while ((j & bit) != 0) { j ^= bit; bit >>= 1; } j ^= bit;
                if (i < j) { double t = re[i]; re[i] = re[j]; re[j] = t; }
            }
            for (int len = 2; len <= n; len <<= 1) {
                double ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
                for (int i = 0; i < n; i += len) {
                    double cr = 1, ci = 0;
                    for (int k = 0; k < len / 2; k++) {
                        double ur = re[i + k], ui = im[i + k];
                        double vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
                        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
                        double nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
                    }
                }
            }
            for (int k = 0; k < n / 2; k++) mags[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
            return this;
        }
        public Float centroid(int rate) {
            double tot = 0, w = 0;
            for (int k = 1; k < n / 2; k++) { tot += mags[k]; w += mags[k] * k * (double) rate / n; }
            return tot > 1e-9 ? (float) (w / tot) : null;
        }
        /** spectral flatness (geometric over arithmetic mean): near 1 for noise, near 0 for a voice's harmonics */
        public Float flatness() {
            double lg = 0, ar = 0; int c = 0;
            for (int k = 1; k < n / 2; k++) { double p = mags[k] * mags[k] + 1e-12; lg += Math.log(p); ar += p; c++; }
            if (c == 0 || ar <= 0) return null;
            return Math.max(0f, Math.min(1f, (float) (Math.exp(lg / c) / (ar / c))));
        }
    }

    /** The analyzer: cheap measurements on every frame, the pitch every second frame, the spectrum every fourth. */
    public static final class Analyzer {
        public final int rate, frame;
        private final Yin yin; private final Spectrum spec = new Spectrum(512); private final float[] hist;
        private int filled; private long n;
        private Float lastPitch, lastCentroid, lastFlat; private float lastConf;
        public Analyzer() { this(16000, 320); }
        public Analyzer(int rate, int frame) { this.rate = rate; this.frame = frame; yin = new Yin(rate, 480); hist = new float[Math.max(yin.needs(), 512) + frame]; }

        public Frame analyze(float[] x, long atMs) {
            double sum = 0; float peak = 0; int cross = 0, clip = 0;
            for (int i = 0; i < x.length; i++) {
                float v = x[i], a = Math.abs(v);
                sum += v * v; if (a > peak) peak = a; if (a >= 0.985f) clip++;
                if (i > 0 && (x[i - 1] >= 0f) != (v >= 0f)) cross++;
            }
            float rms = (float) Math.sqrt(sum / x.length);
            System.arraycopy(hist, x.length, hist, 0, hist.length - x.length);
            System.arraycopy(x, 0, hist, hist.length - x.length, x.length);
            filled = Math.min(hist.length, filled + x.length);
            if (n % 2 == 0) {
                Pitch r = filled >= yin.needs() && rms > 0.004f ? yin.estimate(hist, hist.length - yin.needs()) : new Pitch(null, 0f);
                lastPitch = r.hz; lastConf = r.conf;
            }
            if (n % 4 == 0 && filled >= 512) { spec.analyze(hist, hist.length - 512); lastCentroid = spec.centroid(rate); lastFlat = spec.flatness(); }
            n++;
            return new Frame(atMs, rms, peak, (float) clip / x.length, x.length > 1 ? (float) cross / (x.length - 1) : 0f, lastPitch, lastConf, lastCentroid, lastFlat);
        }
    }

    /** semitones relative to 100 Hz: pitch compared on the scale the ear uses, not in raw Hz */
    public static float semitones(float hz) { return (float) (12.0 * Math.log(hz / 100.0) / Math.log(2.0)); }

    /**
     * The microphone brought to a speaking level: Android's call-quality capture can hand Core speech at -50 dB and quieter.
     * The gain follows the loudest recent sound: down at once when something is loud, back up slowly (about 1 dB a second)
     * while it is quiet, never more than maxGain (+20 dB) and never below 1.
     */
    public static final class InputGain {
        private final float target, maxGain; private float gain = 1f, peak = 0.02f;
        public InputGain() { this(0.08f, 10f); }
        public InputGain(float target, float maxGain) { this.target = target; this.maxGain = maxGain; }
        public float gain() { return gain; }
        /** multiplies the frame in place; returns the frame's rms before the gain */
        public float apply(float[] x) {
            double e = 0; for (float v : x) e += (double) v * v;
            float rms = (float) Math.sqrt(e / x.length);
            peak = rms > peak ? rms : Math.max(peak * 0.9985f, 0.0005f);
            float want = Math.min(maxGain, Math.max(1f, target / peak));
            gain = want < gain ? want : gain + (want - gain) * 0.006f;
            for (int i = 0; i < x.length; i++) x[i] = Math.max(-1f, Math.min(1f, x[i] * gain));
            return rms;
        }
    }
}
