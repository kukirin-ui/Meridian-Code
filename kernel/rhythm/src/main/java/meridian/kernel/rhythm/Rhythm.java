package meridian.kernel.rhythm;

/**
 * The phone's week, learned: 168 hourly bins (Monday 00:00 = bin 0) of how much the owner uses the phone and when it
 * charges. Each new day's observation is blended in with a weekly forgetting factor, so a changed routine takes over
 * within a few weeks. From it: the rest window (a stretch of hours that is usually quiet and charging, the organism's
 * sleep) and how sure the Rhythm is about it.
 */
public final class Rhythm {
    public final double[] use = new double[168], charge = new double[168];
    public int weeks;
    private final double keep;

    public Rhythm(double keep) { this.keep = keep; }
    public Rhythm() { this(0.8); }

    /** One hour observed: minutes of use (0..60) and whether the phone was charging most of that hour. */
    public void observe(int bin, double minutes, boolean charging) {
        int b = ((bin % 168) + 168) % 168;
        use[b] = keep * use[b] + (1 - keep) * Math.max(0, Math.min(60, minutes)) / 60.0;
        charge[b] = keep * charge[b] + (1 - keep) * (charging ? 1 : 0);
    }

    /** How quiet an hour is for upkeep: 1 = never used and always charging, 0 = always busy. */
    public double quiet(int bin) { int b = ((bin % 168) + 168) % 168; return (1 - use[b]) * (0.4 + 0.6 * charge[b]); }

    /**
     * The best rest window starting within the next 24 hours from bin `now`: {start bin, length in hours, mean quiet}.
     * Windows are 2 to 6 hours long; a longer window wins only when it stays quiet.
     */
    public double[] restWindow(int now) {
        double best = -1; int bs = now, bl = 2;
        for (int s = 0; s < 24; s++)
            for (int len = 2; len <= 6; len++) {
                double q = 0;
                for (int h = 0; h < len; h++) q += quiet(now + s + h);
                q /= len;
                double score = q * (1 + 0.04 * len);
                if (score > best) { best = score; bs = now + s; bl = len; }
            }
        double mean = 0;
        for (int h = 0; h < bl; h++) mean += quiet(bs + h);
        return new double[] { ((bs % 168) + 168) % 168, bl, mean / bl };
    }
}
