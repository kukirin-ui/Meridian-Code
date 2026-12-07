package meridian.kernel.detector;

/**
 * Has a metric moved? EWMA keeps the baseline (mean and variance); CUSUM adds up standardised deviations beyond a slack k
 * and says "up" or "down" once the sum passes h. Ignores single spikes, catches a sustained shift (throttling onset,
 * a slower boot after an update). warmup: samples before it may speak.
 */
public final class Detector {
    private final double alpha, k, h; private final int warmup;
    private double mean, var, up, down; private int n;

    public Detector(double alpha, double k, double h, int warmup) { this.alpha = alpha; this.k = k; this.h = h; this.warmup = warmup; }
    public Detector() { this(0.05, 0.5, 5, 20); }

    /** +1 the metric shifted up, -1 down, 0 no change. After a signal the sums restart, so one shift signals once. */
    public int add(double x) {
        n++;
        if (n == 1) { mean = x; var = 0; return 0; }
        double sd = Math.sqrt(var), z = sd > 1e-9 ? (x - mean) / sd : 0;
        int signal = 0;
        if (n > warmup) {
            up = Math.max(0, up + z - k);
            down = Math.max(0, down - z - k);
            if (up > h) { signal = 1; up = 0; down = 0; }
            else if (down > h) { signal = -1; up = 0; down = 0; }
        }
        double d = x - mean;
        mean += alpha * d;
        var = (1 - alpha) * (var + alpha * d * d);
        return signal;
    }

    public double mean() { return mean; }
    public double sd() { return Math.sqrt(var); }
    public int count() { return n; }
}
