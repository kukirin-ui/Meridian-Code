package meridian.kernel.bandit;

import java.util.Random;

/** Beta(alpha, beta) belief that an action succeeds. lambda in (0,1]: older outcomes weigh less (1 = never forget). */
public final class Arm {
    public double alpha, beta;
    public final double lambda;
    public long n;

    public Arm(double lambda) { this(1, 1, lambda); }
    public Arm(double alpha, double beta, double lambda) {
        if (!(lambda > 0 && lambda <= 1)) throw new IllegalArgumentException("lambda must be in (0,1]");
        this.alpha = alpha; this.beta = beta; this.lambda = lambda;
    }

    /** reward in [0,1]: 1 verified success, 0 verified failure, in between for a partial result. */
    public void update(double reward) {
        double r = Math.max(0, Math.min(1, reward));
        alpha = lambda * alpha + r;
        beta = lambda * beta + (1 - r);
        /* the prior Beta(1,1) is the floor: forgetting never makes the belief more certain than knowing nothing */
        if (alpha < 1e-3) alpha = 1e-3;
        if (beta < 1e-3) beta = 1e-3;
        n++;
    }

    public double mean() { return alpha / (alpha + beta); }

    public double sample(Random rnd) {
        double x = gamma(alpha, rnd), y = gamma(beta, rnd);
        return x + y == 0 ? 0.5 : x / (x + y);
    }

    /** Marsaglia-Tsang gamma sampler; shape below 1 uses the boost x * U^(1/shape). */
    static double gamma(double shape, Random rnd) {
        if (shape < 1) return gamma(shape + 1, rnd) * Math.pow(rnd.nextDouble(), 1 / shape);
        double d = shape - 1.0 / 3, c = 1 / Math.sqrt(9 * d);
        while (true) {
            double x, v;
            do { x = rnd.nextGaussian(); v = 1 + c * x; } while (v <= 0);
            v = v * v * v;
            double u = rnd.nextDouble();
            if (u < 1 - 0.0331 * x * x * x * x) return d * v;
            if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
        }
    }
}
